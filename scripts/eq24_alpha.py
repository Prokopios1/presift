#!/usr/bin/env python3
"""eq24_alpha.py — psychometrics for the 24-item Greek IPIP-EI pilot.

Reads a folder of JSON files exported by pilot/eq24.html and reports, per facet:
Cronbach alpha, corrected item-total correlations, ceiling/floor flags, mean and SD,
plus completion time and missing-item count.

Usage:
    python3 scripts/eq24_alpha.py <folder-of-json>
    python3 scripts/eq24_alpha.py <folder> --min-alpha 0.70 --min-itemtotal 0.20
"""
import argparse
import glob
import json
import os
import statistics as st
import sys

FACETS = {
    "PROS": ("Προσοχή στα συναισθήματα", [1, 2, 3, 4]),
    "CARE": ("Ενδιαφέρον για τους άλλους", [5, 6, 7, 8]),
    "JOY": ("Χαρά των άλλων", [9, 10, 11]),
    "DIST": ("Αναστάτωση από τους άλλους", [12, 13, 14]),
    "POSEX": ("Θετική έκφραση", [15, 16, 17]),
    "NEGEX": ("Αρνητική έκφραση", [18, 19, 20]),
    "EBDM": ("Αποφάσεις με συναίσθημα", [21, 22, 23, 24]),
}
REVERSE = {4, 8, 11, 14, 17, 20, 23, 24}


def cronbach(columns):
    k = len(columns)
    if k < 2 or len(columns[0]) < 2:
        return None
    item_var = sum(st.variance(c) for c in columns)
    totals = [sum(vals) for vals in zip(*columns)]
    total_var = st.variance(totals)
    if total_var == 0:
        return None
    return (k / (k - 1)) * (1 - item_var / total_var)


def corr(x, y):
    if len(x) < 3:
        return None
    mx, my = st.mean(x), st.mean(y)
    num = sum((a - mx) * (b - my) for a, b in zip(x, y))
    den = (sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y)) ** 0.5
    return num / den if den else None


def load(folder):
    rows = []
    for path in sorted(glob.glob(os.path.join(folder, "*.json"))):
        try:
            d = json.load(open(path, encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            print(f"skip {os.path.basename(path)}: {exc}")
            continue
        raw = d.get("raw") or {}
        if len(raw) < 24:
            print(f"skip {os.path.basename(path)}: only {len(raw)} answers")
            continue
        rows.append(d)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--min-alpha", type=float, default=0.70)
    ap.add_argument("--min-itemtotal", type=float, default=0.20)
    args = ap.parse_args()

    data = load(args.folder)
    if not data:
        sys.exit("no usable responses found")

    n = len(data)
    secs = [d.get("seconds") for d in data if isinstance(d.get("seconds"), (int, float))]
    print(f"responses: {n}")
    if secs:
        print(f"completion time: median {st.median(secs):.0f}s  min {min(secs)}s  max {max(secs)}s")
    if n < 20:
        print("WARNING: fewer than 20 responses — alpha estimates are unstable")

    print()
    header = f"{'facet':32}{'items':>6}{'alpha':>8}{'mean':>7}{'sd':>6}{'verdict':>10}"
    print(header)
    print("-" * len(header))
    overall_ok = True
    for key, (label, items) in FACETS.items():
        cols = []
        for i in items:
            col = []
            for d in data:
                v = d["raw"][str(i)]
                col.append(6 - v if i in REVERSE else v)
            cols.append(col)
        a = cronbach(cols)
        means = [sum(vals) / len(vals) for vals in zip(*cols)]
        verdict = "PASS" if (a is not None and a >= args.min_alpha) else "FAIL"
        overall_ok &= verdict == "PASS"
        a_s = f"{a:.3f}" if a is not None else "n/a"
        print(f"{label:32}{len(items):>6}{a_s:>8}{st.mean(means):>7.2f}{st.pstdev(means):>6.2f}{verdict:>10}")

        totals = [sum(vals) for vals in zip(*cols)]
        for i, col in zip(items, cols):
            rest = [t - v for t, v in zip(totals, col)]
            r = corr(col, rest)
            freq = {v: col.count(v) for v in range(1, 6)}
            flag = ""
            if freq[1] + freq[2] + freq[3] + freq[4] + freq[5] == 0:
                flag = " empty"
            elif max(freq.values()) / len(col) > 0.90:
                flag = " ceiling/floor"
            r_s = f"{r:+.2f}" if r is not None else "  n/a"
            mark = "ok" if (r is not None and r >= args.min_itemtotal) else "LOW"
            print(f"    item {i:2}  r_it={r_s}  {mark}{flag}")

    print()
    print("OVERALL:", "PASS" if overall_ok else "FAIL", f"(threshold alpha >= {args.min_alpha})")
    print("Reminder: with fewer than 100 responses, item selection is unstable. Cross-validate.")


if __name__ == "__main__":
    main()
