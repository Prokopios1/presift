#!/usr/bin/env python3
"""smile4_fetch.py — pull pilot responses from Firestore and score them.

Downloads every document in `smile4_pilot` using the gcloud access token, writes one JSON
file per respondent into the output folder, then (unless --no-score) runs smile4_alpha.py
on that folder.

Usage:
    python3 scripts/smile4_fetch.py --out /tmp/smile4_pull
    python3 scripts/smile4_fetch.py --out /tmp/smile4_pull --csv docs/marketing/smile4_responses.csv
"""
import argparse
import json
import os
import subprocess
import sys
import urllib.request

PROJECT = "presift"
COLLECTION = "smile4_pilot"
FS = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/{COLLECTION}"


def token():
    out = subprocess.run(["gcloud", "auth", "print-access-token"], capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit("gcloud auth failed: " + out.stderr.strip())
    return out.stdout.strip()


def plain(value):
    """Convert one Firestore value dict to a plain Python value."""
    kind, raw = next(iter(value.items()))
    if kind == "integerValue":
        return int(raw)
    if kind == "doubleValue":
        return float(raw)
    if kind == "booleanValue":
        return bool(raw)
    if kind == "arrayValue":
        return [plain(v) for v in raw.get("values", [])]
    if kind == "mapValue":
        return {k: plain(v) for k, v in raw.get("fields", {}).items()}
    return raw


def fetch(tok):
    docs, page = [], None
    while True:
        url = FS + "?pageSize=100" + (f"&pageToken={page}" if page else "")
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + tok})
        data = json.load(urllib.request.urlopen(req))
        docs.extend(data.get("documents", []))
        page = data.get("nextPageToken")
        if not page:
            return docs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--csv", help="also write a flat CSV of per-clip answers")
    ap.add_argument("--no-score", action="store_true")
    args = ap.parse_args()

    docs = fetch(token())
    os.makedirs(args.out, exist_ok=True)
    for old in os.listdir(args.out):
        if old.endswith(".json"):
            os.remove(os.path.join(args.out, old))

    rows = []
    for d in docs:
        rec = {k: plain(v) for k, v in d["fields"].items()}
        rec["docId"] = d["name"].split("/")[-1]
        with open(os.path.join(args.out, rec["docId"] + ".json"), "w", encoding="utf-8") as fh:
            json.dump(rec, fh, ensure_ascii=False)
        for r in rec.get("responses", []):
            rows.append({"docId": rec["docId"], "seconds": rec.get("seconds"), **r})

    print(f"fetched {len(docs)} responses -> {args.out}")
    if args.csv and rows:
        import csv
        with open(args.csv, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
        print(f"per-clip rows: {len(rows)} -> {args.csv}")

    if not docs:
        print("nothing to score yet")
        return
    if not args.no_score:
        script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "smile4_alpha.py")
        subprocess.run([sys.executable, script, args.out])


if __name__ == "__main__":
    main()
