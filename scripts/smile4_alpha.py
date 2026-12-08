#!/usr/bin/env python3
"""smile4_alpha.py — analysis for the 4-point smile pilot.

Reads JSON files exported by pilot/smile4.html, joins the truth labels from the preSift bank,
and reports per respondent: binary accuracy, AUC (graded discrimination), graded d-prime,
answer bias, median reaction time, plus split-half reliability of each score.

Usage:
    python3 scripts/smile4_alpha.py <folder-of-json> [--bank PATH]
"""
import argparse
import glob
import json
import os
import statistics as st

DEFAULT_BANK = os.path.join(os.path.dirname(__file__), "..",
                            "functions", "src", "data", "presift-bank.json")


def load_truth(bank_path):
    bank = json.load(open(bank_path, encoding="utf-8"))
    truth = {}
    for t in bank["smileTask"]["trials"]:
        truth[t["trialId"]] = (t["groundTruth"] == "genuine", bool(t.get("isPractice")))
    return truth


def load(folder, truth):
    rows = []
    for path in sorted(glob.glob(os.path.join(folder, "*.json"))):
        try:
            d = json.load(open(path, encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            print(f"skip {os.path.basename(path)}: {exc}")
            continue
        res = [r for r in d.get("responses", []) if r["trialId"] in truth and not truth[r["trialId"]][1]]
        if len(res) < 10:
            print(f"skip {os.path.basename(path)}: only {len(res)} scored responses")
            continue
        rows.append((os.path.basename(path), d, res))
    return rows


def auc(genuine_ratings, fake_ratings):
    """Mann-Whitney AUC: chance that a genuine clip is rated 'more genuine' than a fake one."""
    if not genuine_ratings or not fake_ratings:
        return None
    wins = 0.0
    for g in genuine_ratings:
        for f in fake_ratings:
            wins += 1.0 if g > f else (0.5 if g == f else 0.0)
    return wins / (len(genuine_ratings) * len(fake_ratings))


def split_half(values, parity):
    return sum(values[parity::2])


def corr(x, y):
    if len(x) < 3:
        return None
    mx, my = st.mean(x), st.mean(y)
    num = sum((a - mx) * (b - my) for a, b in zip(x, y))
    den = (sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y)) ** 0.5
    return num / den if den else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--bank", default=DEFAULT_BANK)
    args = ap.parse_args()

    truth = load_truth(args.bank)
    data = load(args.folder, truth)
    if not data:
        raise SystemExit("no usable responses")

    print(f"responses: {len(data)}")
    print(f"{'file':28}{'acc':>7}{'AUC':>7}{'dprime':>8}{'bias':>7}{'medRT':>8}{'secs':>7}")
    print("-" * 72)

    acc_list, auc_list, dp_list, bias_list = [], [], [], []
    per_item = {}
    for name, d, res in data:
        correct = 0
        g, f = [], []
        for r in res:
            is_genuine = truth[r["trialId"]][0]
            said_genuine = r["choice"] <= 2
            correct += int(said_genuine == is_genuine)
            rating = r["choice"]  # 1,2 = genuine side; 3,4 = fake side
            if is_genuine:
                g.append(rating)
            else:
                f.append(rating)
            per_item.setdefault(r["trialId"], []).append(rating)
        n = len(res)
        acc = correct / n
        a = auc([-x for x in g], [-x for x in f])  # lower value = more genuine
        pooled = ((st.pvariance(g) + st.pvariance(f)) / 2) ** 0.5 if len(g) > 1 and len(f) > 1 else 0
        dp = ((st.mean(f) - st.mean(g)) / pooled) if pooled else None
        bias = st.mean([r["choice"] for r in res])
        rt = st.median([r["rtMs"] for r in res])
        acc_list.append(acc); auc_list.append(a); dp_list.append(dp); bias_list.append(bias)
        dp_s = f"{dp:>8.2f}" if dp is not None else f"{'n/a':>8}"
        a_s = f"{(a or 0):>7.2f}"
        print(f"{name[:27]:28}{acc:>7.2f}{a_s}{dp_s}{bias:>7.2f}{rt:>8.0f}{d.get('seconds', 0):>7}")

    print()
    print(f"mean accuracy {st.mean(acc_list):.3f}   mean AUC {st.mean([x for x in auc_list if x]):.3f}   "
          f"mean bias {st.mean(bias_list):.2f} (2.5 = neutral)")

    # split-half reliability, STRATIFIED BY CLASS. The bank alternates genuine/fake,
    # so an odd/even split by position would put one class in each half and destroy the estimate.
    half_acc_a, half_acc_b, half_auc_a, half_auc_b = [], [], [], []
    for name, d, res in data:
        genuine = sorted([r for r in res if truth[r["trialId"]][0]], key=lambda r: r["trialId"])
        fake = sorted([r for r in res if not truth[r["trialId"]][0]], key=lambda r: r["trialId"])
        halves = {0: [], 1: []}
        for pool in (genuine, fake):
            for idx, r in enumerate(pool):
                halves[idx % 2].append(r)
        a_bits = [int((r["choice"] <= 2) == truth[r["trialId"]][0]) for r in halves[0]]
        b_bits = [int((r["choice"] <= 2) == truth[r["trialId"]][0]) for r in halves[1]]
        half_acc_a.append(sum(a_bits)); half_acc_b.append(sum(b_bits))

        def half_auc(parity):
            g = [-r["choice"] for r in halves[parity] if truth[r["trialId"]][0]]
            f = [-r["choice"] for r in halves[parity] if not truth[r["trialId"]][0]]
            return auc(g, f)
        half_auc_a.append(half_auc(0)); half_auc_b.append(half_auc(1))

    for label, a_vals, b_vals in (("accuracy", half_acc_a, half_acc_b), ("AUC", half_auc_a, half_auc_b)):
        if any(v is None for v in a_vals + b_vals):
            print(f"{label}: not computable")
            continue
        r = corr(a_vals, b_vals)
        sb = 2 * r / (1 + r) if r is not None and r > -1 else None
        print(f"{label:10} split-half r={r:+.3f}  full-form reliability={sb:+.3f}" if sb is not None else f"{label}: n/a")

    print()
    print("Reference: binary forced-choice at 20 items measured 0.56 in production data.")
    print("Adopt 4-point if reliability >= 0.75; keep binary if 0.70-0.75; fix items if below 0.70.")

    fast = [n for n, d, res in data if st.median([r["rtMs"] for r in res]) < 800]
    if fast:
        print(f"warning: {len(fast)} respondent(s) answered faster than 800 ms median — likely clicking through:")
        for n in fast:
            print("   ", n)


if __name__ == "__main__":
    main()
