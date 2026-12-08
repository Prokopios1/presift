#!/usr/bin/env python3
"""Deterministic codebase change-tracking graph builder for b2b-assessment-engine.

Stdlib only (Python 3.11+), no network access. Generates:
  - .gemini/graphify/graph.json
  - .gemini/graphify/GRAPHIFY_REPORT.md
  - .gemini/graphify/CHANGELOG.jsonl
"""

from __future__ import annotations

import ast
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
from typing import Any

SKIP_DIRS = frozenset({"node_modules", "dist", ".git", ".gemini", ".herenow"})
SKIP_PREFIXES = ("functions/lib/",)
SKIP_EXTS = frozenset({".webm", ".png", ".mp4"})
ROOT_FILES = frozenset({"firestore.rules", "firebase.json", "firebase.pilot.json"})
TS_EXTS = frozenset({".ts", ".tsx"})
TS_RESOLVE_EXTS = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".json")

# Regex patterns compiled once for TS/JS parsing (run on comment-stripped text).
RE_IMPORT_FROM = re.compile(
    r"""(?:^|[;\n])\s*import\s+(?:type\s+)?[\s\S]*?\s+from\s+['"]([^'"]+)['"]""",
)
RE_IMPORT_SIDE_EFFECT = re.compile(
    r"""(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]""",
)
RE_EXPORT_FROM = re.compile(
    r"""(?:^|[;\n])\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]""",
)
RE_DYNAMIC_IMPORT = re.compile(r"""\bimport\(\s*['"]([^'"]+)['"]\s*\)""")

RE_EXPORT_DEFAULT = re.compile(r"""(?:^|[;\n])\s*export\s+default\b""")
RE_EXPORT_DECL = re.compile(
    r"""(?:^|[;\n])\s*export\s+(?:declare\s+)?(?:async\s+)?"""
    r"""(?:function\*?|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)""",
)
RE_EXPORT_BRACE = re.compile(
    r"""(?:^|[;\n])\s*export\s+(?:type\s+)?\{([^}]*)\}""",
)
RE_EXPORT_STAR = re.compile(
    r"""(?:^|[;\n])\s*export\s+\*(?:\s+as\s+([A-Za-z_$][\w$]*))?\s+from\s+['"][^'"]+['"]""",
)

# Firestore collection/doc call patterns.
RE_WEB_COLLECTION_OR_DOC = re.compile(
    r"""\b(collection|doc)\s*\(\s*([^)]*)\)""",
    re.DOTALL,
)
RE_ADMIN_COLLECTION = re.compile(
    r"""\.collection\s*\(\s*(['"])([A-Za-z0-9_-]+)\1\s*\)""",
)
RE_FIRESTORE_REST = re.compile(
    r"""/databases/[^/'"\s]+/documents/([A-Za-z0-9_${}-]+)""",
)
RE_RULES_MATCH = re.compile(r"""\bmatch\s+(/[^\s]+)""")
RE_PY_SIMPLE_CONST = re.compile(
    r"""^([A-Z_][A-Z0-9_]*)\s*=\s*(['"])([^'"\n]+)\2\s*(?:#.*)?$""",
    re.MULTILINE,
)


def is_included_path(rel_path: str) -> bool:
    """Return True when a repo-relative POSIX path belongs in the graph."""
    if rel_path in ROOT_FILES:
        return True
    parts = PurePosixPath(rel_path).parts
    if any(part in SKIP_DIRS for part in parts):
        return False
    if any(rel_path.startswith(prefix) or rel_path == prefix.rstrip("/") for prefix in SKIP_PREFIXES):
        return False
    suffix = PurePosixPath(rel_path).suffix.lower()
    if suffix in SKIP_EXTS:
        return False
    if rel_path.startswith(("src/", "functions/src/", "scripts/", "pilot/")):
        return True
    if rel_path.startswith("pilot_site/") and suffix == ".html":
        return True
    return False


def classify_node(rel_path: str) -> str:
    """Map a repo-relative file path to one of the 8 schema node types."""
    if rel_path == "firestore.rules":
        return "rules"
    if rel_path in {"firebase.json", "firebase.pilot.json"}:
        return "config"
    if rel_path.startswith(("pilot/", "pilot_site/")) and rel_path.endswith(".html"):
        return "page-html"
    if rel_path.startswith("scripts/"):
        return "script"
    parts = PurePosixPath(rel_path).parts
    suffix = PurePosixPath(rel_path).suffix.lower()
    if rel_path.startswith("functions/src/"):
        if suffix in TS_EXTS and "__tests__" not in parts:
            return "function"
        return "module"
    if rel_path.startswith("src/"):
        if rel_path == "src/App.tsx":
            return "component"
        if rel_path.startswith("src/pages/") and suffix == ".tsx" and "__tests__" not in parts:
            return "page"
        if rel_path.startswith("src/components/") and suffix == ".tsx" and "__tests__" not in parts:
            return "component"
        return "module"
    return "module"


def strip_ts_comments(source: str) -> str:
    """Remove // and /* */ comments while preserving string/template literals."""
    out: list[str] = []
    n = len(source)
    i = 0
    in_quote: str | None = None
    while i < n:
        ch = source[i]
        nxt = source[i + 1] if i + 1 < n else ""
        if in_quote is not None:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ("'", '"', "`"):
            in_quote = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and nxt == "/":
            i += 2
            while i < n and source[i] != "\n":
                i += 1
            continue
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (source[i] == "*" and source[i + 1] == "/"):
                if source[i] == "\n":
                    out.append("\n")
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def split_top_level_args(args_str: str) -> list[str]:
    """Split a call's argument list on top-level commas, respecting strings and nesting."""
    args: list[str] = []
    current: list[str] = []
    depth = 0
    in_quote: str | None = None
    i = 0
    n = len(args_str)
    while i < n:
        ch = args_str[i]
        if in_quote is not None:
            current.append(ch)
            if ch == "\\" and i + 1 < n:
                current.append(args_str[i + 1])
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ("'", '"', "`"):
            in_quote = ch
            current.append(ch)
        elif ch in "([{":
            depth += 1
            current.append(ch)
        elif ch in ")]}":
            depth = max(0, depth - 1)
            current.append(ch)
        elif ch == "," and depth == 0:
            args.append("".join(current).strip())
            current = []
        else:
            current.append(ch)
        i += 1
    tail = "".join(current).strip()
    if tail:
        args.append(tail)
    return args


def unquote_literal(expr: str) -> str | None:
    """Return string value if expr is a plain single- or double-quoted literal."""
    if len(expr) >= 2 and expr[0] in ("'", '"') and expr[-1] == expr[0]:
        inner = expr[1:-1]
        if expr[0] not in inner:
            return inner
    return None


def extract_ts_exports(clean_text: str) -> list[str]:
    """Extract sorted unique exported symbol names from comment-stripped TS/JS."""
    exports: set[str] = set()
    if RE_EXPORT_DEFAULT.search(clean_text):
        exports.add("default")
    for match in RE_EXPORT_DECL.finditer(clean_text):
        exports.add(match.group(1))
    for match in RE_EXPORT_BRACE.finditer(clean_text):
        body = match.group(1)
        for item in body.split(","):
            token = item.strip()
            if not token:
                continue
            if token.startswith("type "):
                token = token[5:].strip()
            if " as " in token:
                _, alias = token.split(" as ", 1)
                exports.add(alias.strip())
            else:
                exports.add(token)
    for match in RE_EXPORT_STAR.finditer(clean_text):
        alias = match.group(1)
        exports.add(alias if alias else "*")
    return sorted(exports)


def extract_ts_import_specifiers(clean_text: str) -> list[str]:
    """Extract module specifiers from ES imports, re-exports, and dynamic imports."""
    specs: set[str] = set()
    for regex in (RE_IMPORT_FROM, RE_IMPORT_SIDE_EFFECT, RE_EXPORT_FROM, RE_DYNAMIC_IMPORT):
        for match in regex.finditer(clean_text):
            specs.add(match.group(1))
    return sorted(specs)


def extract_firestore_collections(rel_path: str, text: str, clean_text: str) -> set[str]:
    """Extract Firestore collection names referenced by a file."""
    collections: set[str] = set()
    if rel_path == "firestore.rules":
        for match in RE_RULES_MATCH.finditer(clean_text):
            for seg in match.group(1).strip("/").split("/"):
                if not seg or seg.startswith("{") or seg in {"databases", "documents"}:
                    continue
                collections.add(seg)
        for match in RE_FIRESTORE_REST.finditer(clean_text):
            name = match.group(1)
            if not name.startswith("{") and "$" not in name:
                collections.add(name)
        return collections

    # Web SDK collection(db, 'name', ...) and doc(db, 'name', ...)
    for match in RE_WEB_COLLECTION_OR_DOC.finditer(clean_text):
        fn_name = match.group(1)
        args = split_top_level_args(match.group(2))
        # Collection segments sit at index 1, 3, 5, ... after db (or collectionRef).
        if len(args) >= 2:
            c1 = unquote_literal(args[1])
            if c1 and re.fullmatch(r"[A-Za-z0-9_-]+", c1):
                collections.add(c1)
        if fn_name == "collection" and len(args) >= 4:
            c2 = unquote_literal(args[3])
            if c2 and re.fullmatch(r"[A-Za-z0-9_-]+", c2):
                collections.add(c2)
        if fn_name == "doc" and len(args) >= 5:
            c2 = unquote_literal(args[3])
            if c2 and re.fullmatch(r"[A-Za-z0-9_-]+", c2):
                collections.add(c2)

    # Admin SDK .collection('name')
    for match in RE_ADMIN_COLLECTION.finditer(clean_text):
        collections.add(match.group(2))

    # Firestore REST paths (resolve simple Python constants for f-strings if present).
    resolved_text = text
    if rel_path.endswith(".py"):
        consts = {m.group(1): m.group(3) for m in RE_PY_SIMPLE_CONST.finditer(text)}
        for k, v in consts.items():
            resolved_text = resolved_text.replace("{" + k + "}", v)
    for match in RE_FIRESTORE_REST.finditer(resolved_text):
        name = match.group(1)
        if not name.startswith("{") and "$" not in name:
            collections.add(name)
    return collections


def load_ts_aliases(repo_root: Path) -> dict[str, str]:
    """Load path aliases from tsconfig.json / vite.config.ts (defaults to @/ -> src/)."""
    aliases: dict[str, str] = {"@/": "src/"}
    tsconfig_path = repo_root / "tsconfig.json"
    if tsconfig_path.is_file():
        try:
            data = json.loads(tsconfig_path.read_text(encoding="utf-8"))
            paths = data.get("compilerOptions", {}).get("paths", {})
            for key, targets in paths.items():
                if key.endswith("/*") and isinstance(targets, list) and targets:
                    prefix = key[:-1]
                    target = targets[0]
                    if target.startswith("./"):
                        target = target[2:]
                    if target.endswith("/*"):
                        target = target[:-1]
                    aliases[prefix] = target
        except (OSError, json.JSONDecodeError):
            pass
    return aliases


def resolve_ts_specifier(
    source_path: str,
    specifier: str,
    known_files: set[str],
    aliases: dict[str, str],
) -> str | None:
    """Resolve a TS/TSX import specifier to a repo-relative file path if internal."""
    candidate_base: PurePosixPath | None = None
    for prefix, replacement in aliases.items():
        if specifier.startswith(prefix):
            rel = replacement + specifier[len(prefix):]
            candidate_base = PurePosixPath(rel)
            break
    if candidate_base is None:
        if specifier.startswith("./") or specifier.startswith("../"):
            parent = PurePosixPath(source_path).parent
            parts: list[str] = []
            for part in (parent / specifier).parts:
                if part in ("", "."):
                    continue
                if part == "..":
                    if parts:
                        parts.pop()
                else:
                    parts.append(part)
            candidate_base = PurePosixPath(*parts) if parts else PurePosixPath(".")
        else:
            return None

    base_str = candidate_base.as_posix()
    candidates = [base_str]
    for ext in TS_RESOLVE_EXTS:
        candidates.append(base_str + ext)
    if base_str.endswith(".js"):
        stem = base_str[:-3]
        candidates.extend([stem + ".ts", stem + ".tsx"])
    for ext in (".ts", ".tsx", ".js", ".jsx"):
        candidates.append(f"{base_str}/index{ext}")

    for cand in candidates:
        if cand in known_files:
            return cand
    return None


def parse_python_script(
    rel_path: str,
    text: str,
) -> tuple[list[str], list[str], str | None]:
    """Parse a Python script via stdlib ast, returning (exports, import_targets, error)."""
    try:
        tree = ast.parse(text, filename=rel_path)
    except SyntaxError as exc:
        return [], [], f"{rel_path}: SyntaxError at line {exc.lineno}: {exc.msg}"

    exports: set[str] = set()
    imported_mods: set[str] = set()
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            exports.add(node.name)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported_mods.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported_mods.add(node.module)
    return sorted(exports), sorted(imported_mods), None


def parse_file_content(rel_path: str, raw_bytes: bytes) -> dict[str, Any]:
    """Parse one file into intermediate node metadata and raw edge descriptors."""
    parse_error: str | None = None
    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        parse_error = f"{rel_path}: UTF-8 decode error ({exc})"
        text = raw_bytes.decode("utf-8", errors="replace")

    loc = len(text.splitlines())
    node_type = classify_node(rel_path)
    suffix = PurePosixPath(rel_path).suffix.lower()

    exports: list[str] = []
    ts_specifiers: list[str] = []
    py_imports: list[str] = []
    serves_targets: list[str] = []
    collections: set[str] = set()

    if suffix in TS_EXTS:
        clean = strip_ts_comments(text)
        exports = extract_ts_exports(clean)
        ts_specifiers = extract_ts_import_specifiers(clean)
        collections = extract_firestore_collections(rel_path, text, clean)
    elif suffix == ".mjs":
        clean = strip_ts_comments(text)
        exports = extract_ts_exports(clean)
        collections = extract_firestore_collections(rel_path, text, clean)
    elif suffix == ".py":
        exports, py_imports, py_err = parse_python_script(rel_path, text)
        if py_err:
            parse_error = py_err
        collections = extract_firestore_collections(rel_path, text, text)
    elif suffix == ".html":
        collections = extract_firestore_collections(rel_path, text, text)
    elif rel_path == "firestore.rules":
        clean = strip_ts_comments(text)
        collections = extract_firestore_collections(rel_path, text, clean)
    elif rel_path in {"firebase.json", "firebase.pilot.json"}:
        try:
            cfg = json.loads(text)
            hosting = cfg.get("hosting")
            if isinstance(hosting, dict) and isinstance(hosting.get("public"), str):
                serves_targets.append(hosting["public"])
            elif isinstance(hosting, list):
                for entry in hosting:
                    if isinstance(entry, dict) and isinstance(entry.get("public"), str):
                        serves_targets.append(entry["public"])
        except json.JSONDecodeError as exc:
            parse_error = f"{rel_path}: JSON parse error ({exc})"

    return {
        "id": rel_path,
        "type": node_type,
        "loc": loc,
        "exports": exports,
        "ts_specifiers": ts_specifiers,
        "py_imports": py_imports,
        "serves_targets": sorted(set(serves_targets)),
        "collections": sorted(collections),
        "parse_error": parse_error,
    }


def assemble_graph(
    parsed_files: dict[str, dict[str, Any]],
    aliases: dict[str, str],
) -> tuple[list[dict[str, Any]], list[dict[str, str]], list[str]]:
    """Build deterministic sorted nodes, edges, and parse failure list."""
    known_files = set(parsed_files.keys())
    py_module_map = {
        PurePosixPath(p).stem: p
        for p in known_files
        if p.startswith("scripts/") and p.endswith(".py")
    }

    nodes_by_id: dict[str, dict[str, Any]] = {}
    edges_set: set[tuple[str, str, str]] = set()
    parse_failures: list[str] = []

    for rel_path in sorted(known_files):
        info = parsed_files[rel_path]
        if info["parse_error"]:
            parse_failures.append(info["parse_error"])
        nodes_by_id[rel_path] = {
            "id": info["id"],
            "type": info["type"],
            "loc": info["loc"],
            "exports": info["exports"],
        }

        for spec in info["ts_specifiers"]:
            target = resolve_ts_specifier(rel_path, spec, known_files, aliases)
            if target is not None:
                edges_set.add((rel_path, target, "imports"))

        for mod in info["py_imports"]:
            top_mod = mod.split(".", 1)[0]
            if top_mod in py_module_map and py_module_map[top_mod] != rel_path:
                edges_set.add((rel_path, py_module_map[top_mod], "imports-script"))

        for col_name in info["collections"]:
            col_id = f"collection:{col_name}"
            if col_id not in nodes_by_id:
                nodes_by_id[col_id] = {
                    "id": col_id,
                    "type": "collection",
                    "loc": 0,
                    "exports": [],
                }
            edges_set.add((rel_path, col_id, "references-collection"))

        for serve_target in info["serves_targets"]:
            if serve_target not in nodes_by_id:
                nodes_by_id[serve_target] = {
                    "id": serve_target,
                    "type": "target",
                    "loc": 0,
                    "exports": [],
                }
            edges_set.add((rel_path, serve_target, "serves"))

    nodes = [nodes_by_id[k] for k in sorted(nodes_by_id.keys())]
    edges = [
        {"source": src, "target": tgt, "kind": kind}
        for (src, tgt, kind) in sorted(edges_set)
    ]
    return nodes, edges, parse_failures


def collect_working_tree_files(repo_root: Path) -> dict[str, bytes]:
    """Scan the working tree for all included repo files."""
    files: dict[str, bytes] = {}
    for root_file in sorted(ROOT_FILES):
        fp = repo_root / root_file
        if fp.is_file():
            files[root_file] = fp.read_bytes()

    for top_dir in ("src", "functions/src", "scripts", "pilot", "pilot_site"):
        base = repo_root / top_dir
        if not base.is_dir():
            continue
        for fp in sorted(base.rglob("*")):
            if not fp.is_file():
                continue
            rel = fp.relative_to(repo_root).as_posix()
            if is_included_path(rel):
                files[rel] = fp.read_bytes()
    return files


class GitBlobReader:
    """Read git blobs efficiently using a single `git cat-file --batch` subprocess."""

    def __init__(self, repo_root: Path) -> None:
        self.proc = subprocess.Popen(
            ["git", "cat-file", "--batch"],
            cwd=repo_root,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

    def read_blob(self, blob_sha: str) -> bytes:
        assert self.proc.stdin is not None and self.proc.stdout is not None
        self.proc.stdin.write(f"{blob_sha}\n".encode("ascii"))
        self.proc.stdin.flush()
        header = self.proc.stdout.readline().decode("ascii").strip()
        parts = header.split()
        if len(parts) < 3 or parts[1] == "missing":
            raise RuntimeError(f"Missing git blob: {header}")
        size = int(parts[2])
        data = self.proc.stdout.read(size)
        self.proc.stdout.read(1)  # trailing newline
        return data

    def close(self) -> None:
        if self.proc.stdin:
            self.proc.stdin.close()
        self.proc.wait()


def run_git(repo_root: Path, *args: str) -> str:
    """Run a git command and return stdout."""
    res = subprocess.run(
        ["git", *args],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=True,
    )
    return res.stdout


def build_changelog(repo_root: Path, aliases: dict[str, str]) -> list[dict[str, Any]]:
    """Reconstruct per-commit graphs across git history to compute node/edge deltas."""
    log_out = run_git(
        repo_root,
        "log",
        "--reverse",
        "--pretty=format:%H|%ad|%s",
        "--date=iso",
    )
    commits: list[tuple[str, str, str]] = []
    for line in log_out.splitlines():
        if not line.strip():
            continue
        commit_hash, date_str, title = line.split("|", 2)
        commits.append((commit_hash, date_str, title))

    blob_cache: dict[tuple[str, str], dict[str, Any]] = {}
    reader = GitBlobReader(repo_root)
    prev_nodes: set[str] = set()
    prev_edges: set[tuple[str, str, str]] = set()
    entries: list[dict[str, Any]] = []

    try:
        for commit_hash, date_str, title in commits:
            changed_raw = run_git(
                repo_root,
                "show",
                "--name-only",
                "--pretty=format:",
                commit_hash,
            )
            changed_files = sorted({ln.strip() for ln in changed_raw.splitlines() if ln.strip()})

            tree_raw = run_git(repo_root, "ls-tree", "-r", commit_hash)
            parsed_files: dict[str, dict[str, Any]] = {}
            for row in tree_raw.splitlines():
                if not row:
                    continue
                meta_part, rel_path = row.split("\t", 1)
                if not is_included_path(rel_path):
                    continue
                blob_sha = meta_part.split()[2]
                cache_key = (blob_sha, rel_path)
                if cache_key not in blob_cache:
                    blob_bytes = reader.read_blob(blob_sha)
                    blob_cache[cache_key] = parse_file_content(rel_path, blob_bytes)
                parsed_files[rel_path] = blob_cache[cache_key]

            nodes, edges, _ = assemble_graph(parsed_files, aliases)
            cur_nodes = {n["id"] for n in nodes}
            cur_edges = {(e["source"], e["target"], e["kind"]) for e in edges}

            entries.append(
                {
                    "commit": commit_hash,
                    "date": date_str,
                    "title": title,
                    "files": changed_files,
                    "nodes_added": len(cur_nodes - prev_nodes),
                    "nodes_removed": len(prev_nodes - cur_nodes),
                    "edges_added": len(cur_edges - prev_edges),
                    "edges_removed": len(prev_edges - cur_edges),
                }
            )
            prev_nodes = cur_nodes
            prev_edges = cur_edges
    finally:
        reader.close()

    return entries


def build_report(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, str]],
    parse_failures: list[str],
    changelog_count: int,
) -> str:
    """Format the human-readable GRAPHIFY_REPORT.md summary."""
    node_counts = Counter(n["type"] for n in nodes)
    edge_counts = Counter(e["kind"] for e in edges)

    in_deg: Counter[str] = Counter()
    out_deg: Counter[str] = Counter()
    for e in edges:
        out_deg[e["source"]] += 1
        in_deg[e["target"]] += 1

    file_nodes = [n for n in nodes if n["type"] not in {"collection", "target"}]
    ranked = sorted(
        file_nodes,
        key=lambda n: (-(in_deg[n["id"]] + out_deg[n["id"]]), n["id"]),
    )
    orphans = sorted(
        n["id"] for n in file_nodes if (in_deg[n["id"]] + out_deg[n["id"]]) == 0
    )

    lines: list[str] = [
        "# Graphify Report — b2b-assessment-engine",
        "",
        f"- Total nodes: {len(nodes)} ({len(file_nodes)} file nodes, {len(nodes) - len(file_nodes)} virtual target/collection nodes)",
        f"- Total edges: {len(edges)}",
        f"- Commits indexed in CHANGELOG.jsonl: {changelog_count} (full per-commit graph reconstruction for all commits)",
        "",
        "## Node Counts by Type",
        "",
        "| Type | Count |",
        "|---|---:|",
    ]
    for ntype in sorted(node_counts.keys()):
        lines.append(f"| `{ntype}` | {node_counts[ntype]} |")

    lines.extend(
        [
            "",
            "## Edge Counts by Kind",
            "",
            "| Kind | Count |",
            "|---|---:|",
        ]
    )
    for kind in sorted(edge_counts.keys()):
        lines.append(f"| `{kind}` | {edge_counts[kind]} |")

    lines.extend(
        [
            "",
            "## 10 Most-Connected Files",
            "",
            "| Rank | File | Type | In | Out | Total |",
            "|---:|---|---|---:|---:|---:|",
        ]
    )
    for idx, node in enumerate(ranked[:10], start=1):
        nid = node["id"]
        ind = in_deg[nid]
        outd = out_deg[nid]
        lines.append(f"| {idx} | `{nid}` | `{node['type']}` | {ind} | {outd} | {ind + outd} |")

    lines.extend(
        [
            "",
            f"## Orphan Files ({len(orphans)})",
            "",
        ]
    )
    if orphans:
        for oid in orphans:
            lines.append(f"- `{oid}`")
    else:
        lines.append("- None")

    lines.extend(
        [
            "",
            f"## Parse Failures ({len(parse_failures)})",
            "",
        ]
    )
    if parse_failures:
        for err in parse_failures:
            lines.append(f"- {err}")
    else:
        lines.append("- None")

    lines.extend(
        [
            "",
            "## Design Choices",
            "",
            "- Virtual nodes: `collection:<name>` (`type: \"collection\"`) and hosting targets `pilot_site` / `dist` (`type: \"target\"`) are emitted in `nodes` with `loc: 0` and `exports: []` so every edge endpoint resolves to a node.",
            "- Changelog deltas: `nodes_added`, `nodes_removed`, `edges_added`, and `edges_removed` record exact integer counts per commit across all commits (oldest first), computed via cached `git cat-file --batch` blob parsing.",
            "- Firestore references: captures Web SDK `collection(db, ...)` / `doc(db, ...)`, Admin SDK `.collection(...)`, Firestore REST `/databases/.../documents/<name>` paths (including `COLLECTION` constant resolution in Python), and `match` declarations in `firestore.rules`.",
            "",
        ]
    )
    return "\n".join(lines)


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    out_dir = repo_root / ".gemini" / "graphify"
    out_dir.mkdir(parents=True, exist_ok=True)

    aliases = load_ts_aliases(repo_root)
    working_files = collect_working_tree_files(repo_root)
    parsed_files = {
        rel_path: parse_file_content(rel_path, raw_bytes)
        for rel_path, raw_bytes in sorted(working_files.items())
    }
    nodes, edges, parse_failures = assemble_graph(parsed_files, aliases)

    graph_payload = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "node_count": len(nodes),
            "edge_count": len(edges),
            "parse_failures": parse_failures,
        },
        "nodes": nodes,
        "edges": edges,
    }
    (out_dir / "graph.json").write_text(
        json.dumps(graph_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    changelog_entries = build_changelog(repo_root, aliases)
    changelog_text = "".join(
        json.dumps(entry, ensure_ascii=False) + "\n"
        for entry in changelog_entries
    )
    (out_dir / "CHANGELOG.jsonl").write_text(changelog_text, encoding="utf-8")

    report_text = build_report(nodes, edges, parse_failures, len(changelog_entries))
    (out_dir / "GRAPHIFY_REPORT.md").write_text(report_text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
