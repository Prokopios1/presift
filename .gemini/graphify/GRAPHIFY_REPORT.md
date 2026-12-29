# Graphify Report — b2b-assessment-engine

- Total nodes: 142 (132 file nodes, 10 virtual target/collection nodes)
- Total edges: 360
- Commits indexed in CHANGELOG.jsonl: 118 (full per-commit graph reconstruction for all commits)

## Node Counts by Type

| Type | Count |
|---|---:|
| `collection` | 8 |
| `component` | 20 |
| `config` | 2 |
| `function` | 10 |
| `module` | 69 |
| `page` | 15 |
| `page-html` | 4 |
| `rules` | 1 |
| `script` | 11 |
| `target` | 2 |

## Edge Counts by Kind

| Kind | Count |
|---|---:|
| `imports` | 316 |
| `references-collection` | 42 |
| `serves` | 2 |

## 10 Most-Connected Files

| Rank | File | Type | In | Out | Total |
|---:|---|---|---:|---:|---:|
| 1 | `src/contexts/I18nContext.tsx` | `module` | 36 | 1 | 37 |
| 2 | `src/pages/DashboardPage.tsx` | `page` | 5 | 21 | 26 |
| 3 | `src/pages/AdminClientPage.tsx` | `page` | 3 | 21 | 24 |
| 4 | `src/pages/AdminPage.tsx` | `page` | 5 | 19 | 24 |
| 5 | `functions/src/index.ts` | `function` | 10 | 13 | 23 |
| 6 | `src/App.tsx` | `component` | 2 | 21 | 23 |
| 7 | `src/components/ui/tooltip.tsx` | `component` | 22 | 1 | 23 |
| 8 | `src/components/ui/button.tsx` | `component` | 17 | 1 | 18 |
| 9 | `src/pages/PaymentPage.tsx` | `page` | 4 | 12 | 16 |
| 10 | `src/pages/ProfilePage.tsx` | `page` | 1 | 15 | 16 |

## Orphan Files (17)

- `functions/src/__tests__/firestore-rules.test.ts`
- `functions/src/data/presift_smile_onset.json`
- `functions/src/index.ts.bak`
- `pilot/eq24.html`
- `pilot_site/index.html`
- `scripts/agency-agents-import.sh`
- `scripts/eq24_alpha.py`
- `scripts/live_smoke_v2.py`
- `scripts/measure_presift_onset.py`
- `scripts/smile4_alpha.py`
- `scripts/smooth_gate.mjs`
- `src/App.css`
- `src/assets/react.svg`
- `src/assets/vite.svg`
- `src/lib/firebase.ts.bak`
- `src/lib/firebase.ts.bak-20260822-221945`
- `src/setupTests.ts`

## Parse Failures (0)

- None

## Design Choices

- Virtual nodes: `collection:<name>` (`type: "collection"`) and hosting targets `pilot_site` / `dist` (`type: "target"`) are emitted in `nodes` with `loc: 0` and `exports: []` so every edge endpoint resolves to a node.
- Changelog deltas: `nodes_added`, `nodes_removed`, `edges_added`, and `edges_removed` record exact integer counts per commit across all commits (oldest first), computed via cached `git cat-file --batch` blob parsing.
- Firestore references: captures Web SDK `collection(db, ...)` / `doc(db, ...)`, Admin SDK `.collection(...)`, Firestore REST `/databases/.../documents/<name>` paths (including `COLLECTION` constant resolution in Python), and `match` declarations in `firestore.rules`.
