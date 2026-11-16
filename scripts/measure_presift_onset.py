#!/usr/bin/env python3
"""Measure smile onset metrics for the 20 PreSift trials in smile-4-presift.mp4.

Method (same heuristic as Smile-test's measure_smile_onset.py, adapted to the
PreSift source geometry):
  1. Decode each trial segment at 10 fps, greyscale, native res, into a numpy array.
  2. Face box = central 60% x 80% of the frame (the source is a tight head shot).
  3. Mouth box = lower 45% of the face box.
  4. Baseline = median frame of the first 0.5 s of the segment.
  5. Per-frame score = mean |frame - baseline| inside the mouth box.
  6. motion_start = first frame whose score crosses 25 % of the maximum.
     smile_at      = frame of the maximum score (fully formed smile).
     settle_s      = last frame above 70 % of the maximum.

Heuristic: measures change in the mouth region, not lip geometry. Spot-check
against frames before trusting.
"""
import json, os, subprocess, sys
import numpy as np

W, H, FPS = 320, 180, 10
SRC = "/home/fupazuzi/projects/b2b-assessment-engine/public/assets/video/smile-4-presift.mp4"
OUT = "/home/fupazuzi/projects/b2b-assessment-engine/functions/src/data/presift_smile_onset.json"


def frames(path, t0, t1):
    """Decode [t0, t1) seconds of path at FPS, greyscale, scaled to WxH."""
    dur = max(0.05, t1 - t0)
    cmd = (
        f'ffmpeg -v error -ss {t0} -t {dur} -i "{path}" '
        f'-vf "fps={FPS},scale={W}:{H}" -pix_fmt gray -f rawvideo -'
    )
    raw = subprocess.run(cmd, shell=True, capture_output=True).stdout
    n = W * H
    arr = np.frombuffer(raw, dtype=np.uint8)
    arr = arr[: (len(arr) // n) * n].reshape(-1, H, W).astype(np.float32)
    return arr


def analyse(path, t0, t1):
    f = frames(path, t0, t1)
    if len(f) < 5:
        return None
    y0, y1 = int(H * 0.10), int(H * 0.95)
    x0, x1 = int(W * 0.20), int(W * 0.80)
    face = f[:, y0:y1, x0:x1]
    fh = face.shape[1]
    mouth = face[:, int(fh * 0.55):, :]
    baseline = np.median(mouth[: max(1, int(0.5 * FPS))], axis=0)
    score = np.abs(mouth - baseline).mean(axis=(1, 2))
    peak = int(np.argmax(score))
    mx = float(score[peak]) or 1.0
    above25 = np.where(score >= 0.25 * mx)[0]
    above70 = np.where(score >= 0.70 * mx)[0]
    return dict(
        n_frames=int(len(f)),
        duration_s=round(len(f) / FPS, 2),
        motion_start_s=round(float(above25[0]) / FPS, 2) if len(above25) else None,
        smile_at_s=round(peak / FPS, 2),
        settle_s=round(float(above70[-1]) / FPS, 2) if len(above70) else None,
        peak_score=round(mx, 2),
        start_score=round(float(score[0]), 2),
    )


def bucket(truth, rise, peak):
    """Classify into the four discriminating categories."""
    if truth == "genuine":
        if peak >= 9.0 and rise <= 1.6:
            return "strong_genuine"
        return "quiet_genuine"
    else:
        if peak >= 9.0:
            return "convincing_fake"
        return "obvious_fake"


if __name__ == "__main__":
    bank = json.load(open(
        "/home/fupazuzi/projects/b2b-assessment-engine/functions/src/data/presift-bank.json"))
    trials = bank["smileTask"]["trials"]
    out = []
    for t in trials:
        tid = t["trialId"]
        s, e = float(t["start"]), float(t["end"])
        r = analyse(SRC, s, e)
        if not r:
            print(f"{tid}: FAILED")
            continue
        truth = t["groundTruth"]
        ms = r["motion_start_s"] or r["smile_at_s"]
        ss = r["settle_s"] or r["smile_at_s"]
        rise = r["smile_at_s"] - ms
        hold = ss - r["smile_at_s"]
        win = ss - ms
        r.update(dict(trialId=tid, groundTruth=truth, startSec=s, endSec=e,
                      rise_s=round(rise, 2), hold_s=round(hold, 2),
                      window_s=round(win, 2), bucket=bucket(truth, rise, r["peak_score"])))
        out.append(r)
        print(f'{tid:>9} {truth:<8} motion@{str(r["motion_start_s"]):>5}s peak@{r["smile_at_s"]:>5}s '
              f'settle@{str(r["settle_s"]):>5}s peak={r["peak_score"]:>6.2f} '
              f'rise={r["rise_s"]:>5}s hold={r["hold_s"]:>5}s win={r["window_s"]:>5}s '
              f'-> {r["bucket"]}')

    json.dump(dict(videoId=bank["smileTask"]["videoId"], trials=out), open(OUT, "w"),
              indent=2, ensure_ascii=False)
    print(f"\nwrote {OUT} ({len(out)} trials)")