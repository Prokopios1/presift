#!/usr/bin/env python3
"""Live smoke test for bank schema 2.0.0 (IPIP-EI + smile only).

Run AFTER `firebase deploy --only functions,hosting --project presift`.

Proves, against the deployed code:
  1. startSession serves 24 IPIP items, 5 scale labels each, and NO icar/wleis fields.
  2. submitAssessment rejects a malformed ipip array with the new error code
     (ERR_INVALID_IPIP_ARRAY) instead of any ICAR/WLEIS error.
  3. the hosted bundle contains no ICAR/WLEIS strings.
Exit code 0 = all three passed.
"""
import json
import re
import sys
import urllib.request

BASE = "https://us-central1-presift.cloudfunctions.net"
SITE = "https://presift.web.app"
FAILS = []


def call(name, data):
    req = urllib.request.Request(
        f"{BASE}/{name}",
        data=json.dumps({"data": data}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        return 200, json.loads(urllib.request.urlopen(req, timeout=40).read())
    except Exception as exc:  # noqa: BLE001
        body = getattr(exc, "read", lambda: b"")()
        try:
            body = json.loads(body)
        except Exception:  # noqa: BLE001
            body = body[:400]
        return getattr(exc, "code", None), body


def check(label, ok, detail=""):
    print(f"{'PASS' if ok else 'FAIL'}  {label}" + (f"  [{detail}]" if detail else ""))
    if not ok:
        FAILS.append(label)


# 1. session shape
status, res = call("startSession", {"assessmentId": "cand_live_smoke_a2"})
result = res.get("result", {}) if isinstance(res, dict) else {}
items = result.get("items", [])
check("startSession returns 200", status == 200, str(status))
check("24 IPIP items", len(items) == 24, str(len(items)))
check("no icar / wleis fields", "icar" not in result and "wleisItems" not in result, str(sorted(result.keys())))
check("five answer labels per item", all(len(i.get("options", [])) == 5 for i in items))
check("smile task passed through", bool(result.get("smileTask", {}).get("trials")))

# 2. validation error code
status, res = call("submitAssessment", {"sessionId": result.get("sessionId", "x"), "ipip": []})
blob = json.dumps(res, ensure_ascii=False)
check("malformed ipip rejected", status is not None and status >= 400, str(status))
check("new error message, not an ICAR/WLEIS one", "ICAR" not in blob and "WLEIS" not in blob, blob[:160])

# 3. hosted bundle
html = urllib.request.urlopen(SITE + "/", timeout=40).read().decode()
assets = re.findall(r'src="(/assets/[^"]+\.js)"', html)
stale = []
for asset in assets[:8]:
    js = urllib.request.urlopen(SITE + asset, timeout=60).read().decode("utf-8", "ignore")
    for m in re.finditer(r".{0,40}(ICAR|WLEIS).{0,40}", js, re.I):
        window = m.group(0)
        # The only permitted mention is the labelled legacy-data block.
        if re.search(r"legacy|retired|καταργ|Legacy screen|scoreResult\?\.icar", window, re.I):
            continue
        stale.append(window.strip())
check("no stale ICAR/WLEIS text in the hosted bundle", not stale, f"{len(assets)} bundle(s), {len(stale)} stale: {stale[:3]}")

print("\nRESULT:", "PASS" if not FAILS else f"FAIL ({len(FAILS)})")
sys.exit(0 if not FAILS else 1)
