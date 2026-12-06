# SPDX-License-Identifier: GPL-3.0-only
#
# CorCue Python 250 Hz Adaptation of PhysioNet/CinC Challenge 2015 Sample Entry
# Upstream Work: `challenge.m` v0.5, Copyright (C) 2014-2015 Qiao Li and Ikaro Silva
# Modified Work: Copyright (C) 2026 G Ragasri (ragasri-ict), Dec 2026
#
# This program is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See LICENSE for details.

"""Evaluate a faithful Python adaptation of the Official Challenge 2015 Sample Entry.

Reference implementation:
  PhysioNet/CinC Challenge 2015 official sample entry (`challenge.m` v0.5,
  by Qiao Li & Ikaro Silva, GNU GPL v3.0, https://physionet.org/content/challenge-2015/1.0.0/).

Documented implementation differences vs original MATLAB/WFDB script:
1. Signal analysis runs natively at 250 Hz using CorCue's vectorized SciPy
   bandpass + peak detection (`_detect_pulsatile_peaks`) rather than MATLAB `resample(..., 125, Fs)` + `wabp`.
2. Signal quality index uses CorCue's beat-template correlation SQI (`_beat_template_sqi`)
   plus ABP pulse pressure check (>= 20 mmHg, matching `jSQI` rangePP) rather than `jSQI.m` / `ppgSQI.m`.
3. Decision logic preserves Li & Silva's exact 16-second pre-alarm window ([284, 300]s),
   exact SQI gate (sqi_th = 0.90), and exact ANSI/AAMI alarm-specific thresholds:
   Asystole max_rr < 4.0s; Bradycardia 5-beat low HR - 5 > 40 bpm;
   Tachycardia 17-beat high HR + 5 < 140 bpm; Ventricular_Tachycardia max HR + 5 < 100 bpm;
   Ventricular_Flutter_Fib max HR + 5 < 250 bpm.

Strictly enforces [0, 300.0)s pre-alarm boundary and keeps Dev (*s) vs Holdout (*l) separate.
"""

from __future__ import annotations

import json
from math import sqrt
from pathlib import Path
import sys
import time

import numpy as np
import pandas as pd
import wfdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from corcue.signals import (
    PRE_ALARM_SECONDS,
    _bandpass,
    _beat_template_sqi,
    _detect_pulsatile_peaks,
    _rate_stats_from_peaks,
)

RAW_DIR = ROOT / "data" / "raw" / "training"
REPORTS_DIR = ROOT / "reports"


def wilson_ci(k: int, n: int, z: float = 1.959963984540054) -> list[float]:
    if n <= 0:
        return [0.0, 0.0]
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z / denom) * sqrt((p * (1.0 - p)) / n + (z * z) / (4.0 * n * n))
    return [round(max(0.0, center - half), 4), round(min(1.0, center + half), 4)]


def _analyze_pulsatile_16s(sig_pre: np.ndarray, sig_names: list[str], fs: float, alarm_type: str) -> tuple[int, str]:
    """Li & Silva (2015) v0.5 adapted 16-second pre-alarm pulsatile rule."""
    n16 = min(len(sig_pre), int(round(16.0 * fs)))
    win = sig_pre[-n16:, :]
    sqi_th = 0.90

    def _chan_stats(idx: int, is_abp: bool) -> tuple[float, float | None, float | None, float | None, float | None]:
        x = win[:, idx]
        if len(x) < int(3 * fs) or np.mean(np.isfinite(x)) < 0.90:
            return 0.0, None, None, None, None
        if not np.isfinite(x).all():
            i = np.arange(len(x))
            m = np.isfinite(x)
            x = np.interp(i, i[m], x[m])
        if np.std(x) < 1e-6:
            return 0.0, None, None, None, float(len(x) / fs)
        if is_abp:
            pp = float(np.percentile(x, 95) - np.percentile(x, 5))
            if pp < 20.0:
                # Matches jSQI rangePP = [20 inf] mmHg
                return 0.0, None, None, None, None
        peaks = _detect_pulsatile_peaks(x, fs)
        x_filt = _bandpass(x, fs, 0.5, 8.0, order=2)
        sqi = _beat_template_sqi(x_filt, peaks, fs) if len(peaks) >= 3 else 0.0
        if len(peaks) < 2:
            return sqi, None, None, None, float(len(x) / fs)
        med_hr, low5, high17, max_pause, _, _ = _rate_stats_from_peaks(peaks, fs, len(x))
        rr_sec = np.diff(peaks) / fs
        plausible_rr = rr_sec[(rr_sec >= 0.22) & (rr_sec <= 3.5)]
        max_hr = float(np.max(60.0 / plausible_rr)) if len(plausible_rr) > 0 else med_hr
        return sqi, max_hr, low5, high17, max_pause

    candidates = []
    for idx, ch in enumerate(sig_names):
        up = ch.upper()
        if up in ("ABP", "PLETH"):
            candidates.append((up, *_chan_stats(idx, up == "ABP")))

    suppress = False
    reason = "Retained genuine/uncertain per official 16s pulsatile sample rule"
    tol = 5.0
    for src, sqi, hr_max, low5, high17, max_rr in candidates:
        if sqi < sqi_th:
            continue
        if alarm_type == "Asystole" and max_rr is not None and max_rr < 4.0:
            suppress = True
            reason = f"{src} SQI={sqi:.2f}>=0.90 and max_rr={max_rr:.2f}s<4.0s"
        elif alarm_type == "Bradycardia" and low5 is not None and (low5 - tol) > 40.0:
            suppress = True
            reason = f"{src} SQI={sqi:.2f}>=0.90 and 5-beat min HR {low5:.1f}-5>40 bpm"
        elif alarm_type == "Tachycardia" and high17 is not None and (high17 + tol) < 140.0:
            suppress = True
            reason = f"{src} SQI={sqi:.2f}>=0.90 and 17-beat max HR {high17:.1f}+5<140 bpm"
        elif alarm_type == "Ventricular_Tachycardia" and hr_max is not None and (hr_max + tol) < 100.0:
            suppress = True
            reason = f"{src} SQI={sqi:.2f}>=0.90 and max HR {hr_max:.1f}+5<100 bpm"
        elif alarm_type == "Ventricular_Flutter_Fib" and hr_max is not None and (hr_max + tol) < 250.0:
            suppress = True
            reason = f"{src} SQI={sqi:.2f}>=0.90 and max HR {hr_max:.1f}+5<250 bpm"

    return (0 if suppress else 1), reason


def _eval_split(manifest_path: Path) -> dict:
    df = pd.read_csv(manifest_path)
    y_true = []
    y_pred = []
    alarms = []
    for _, row in df.iterrows():
        rec_id = str(row["record_id"])
        alarm_type = str(row["alarm_type"])
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)
        max_samples = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
        pred, _ = _analyze_pulsatile_16s(sig_pre, list(rec.sig_name), fs, alarm_type)
        y_true.append(int(row["label"]))
        y_pred.append(pred)
        alarms.append(alarm_type)

    yt = np.array(y_true)
    yp = np.array(y_pred)
    tp = int(((yt == 1) & (yp == 1)).sum())
    fp = int(((yt == 0) & (yp == 1)).sum())
    tn = int(((yt == 0) & (yp == 0)).sum())
    fn = int(((yt == 1) & (yp == 0)).sum())
    n_true = tp + fn
    n_false = tn + fp
    sens = round(tp / n_true, 4)
    spec = round(tn / n_false, 4)
    score = round((tp + tn) / (tp + tn + fp + 5 * fn), 4)
    by_alarm = {}
    for al in sorted(set(alarms)):
        m = np.array([a == al for a in alarms])
        atp = int(((yt[m] == 1) & (yp[m] == 1)).sum())
        afp = int(((yt[m] == 0) & (yp[m] == 1)).sum())
        atn = int(((yt[m] == 0) & (yp[m] == 0)).sum())
        afn = int(((yt[m] == 1) & (yp[m] == 0)).sum())
        by_alarm[al] = {
            "episodes": int(m.sum()),
            "tp": atp,
            "fp": afp,
            "tn": atn,
            "fn": afn,
            "sensitivity": round(atp / max(1, atp + afn), 4),
            "specificity": round(atn / max(1, atn + afp), 4),
        }
    return {
        "episodes": len(df),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "sensitivity": sens,
        "sensitivity_95ci": wilson_ci(tp, n_true),
        "specificity": spec,
        "specificity_95ci": wilson_ci(tn, n_false),
        "ppv": round(tp / max(1, tp + fp), 4),
        "npv": round(tn / max(1, tn + fn), 4),
        "challenge_2015_score": score,
        "by_alarm_type": by_alarm,
    }


def main() -> int:
    t0 = time.perf_counter()
    dev_m = _eval_split(ROOT / "data" / "manifests" / "dev_short_manifest.csv")
    hold_m = _eval_split(ROOT / "data" / "manifests" / "holdout_long_manifest.csv")

    dev_baselines = json.loads((REPORTS_DIR / "dev_baselines_summary.json").read_text(encoding="utf-8"))
    p2_dev = json.loads((REPORTS_DIR / "phase2_dev_experiments.json").read_text(encoding="utf-8"))
    hold_eval = json.loads((REPORTS_DIR / "holdout_evaluation.json").read_text(encoding="utf-8"))

    out = {
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "official_sample_adaptation": {
            "name": "Challenge 2015 Sample Entry (Li & Silva 2015 v0.5, Python Adaptation)",
            "attribution": "PhysioNet/CinC Challenge 2015 official sample entry (Qiao Li & Ikaro Silva, GNU GPL v3.0).",
            "protocol_enforced": "Strictly <= 300.0s (final 16s [284, 300]s @ 250 Hz, zero post-alarm samples).",
            "implementation_differences": [
                "Runs at native 250 Hz with CorCue SciPy bandpass & peak detection instead of MATLAB 125 Hz resample + wabp.m.",
                "Uses CorCue beat-template correlation SQI (>= 0.90) + ABP PP >= 20 mmHg rather than MATLAB jSQI.m / ppgSQI.m.",
                "Evaluated strictly on separated dev (*s, n=375) and locked holdout (*l, n=375) without comparing directly to hidden Challenge test leaderboard.",
            ],
            "development_375": dev_m,
            "locked_holdout_375": hold_m,
        },
        "development_split_comparison_n375": {
            "baseline_0_all_genuine": dev_baselines["baseline_0_all_genuine"],
            "baseline_1_deterministic_rule": dev_baselines["baseline_1_deterministic_rule"]["overall"],
            "challenge_2015_official_sample_python_adapt": dev_m,
            "baseline_2_logreg_dev_cv": dev_baselines["baseline_2_logistic_regression_5fold_cv"]["at_nested_cv_target_99_retention"],
            "ablation_histgb_ecg_only": p2_dev["ablation_ecg_only_vs_multisignal"]["histgb_ecg_only"]["overall"],
            "ablation_histgb_multisignal": p2_dev["ablation_ecg_only_vs_multisignal"]["histgb_multisignal"]["overall"],
            "ablation_rf_ecg_only": p2_dev["ablation_ecg_only_vs_multisignal"]["rf_ecg_only"]["overall"],
            "ablation_rf_multisignal": p2_dev["ablation_ecg_only_vs_multisignal"]["rf_multisignal"]["overall"],
            "frozen_corcue_c3b_dev_cv": p2_dev["candidates"]["C3b_hybrid_gated_rf_v12"]["overall"],
        },
        "holdout_split_comparison_n375": {
            "baseline_0_all_genuine": hold_eval["comparators_holdout"]["baseline_0_all_genuine"],
            "baseline_1_deterministic_rule": hold_eval["comparators_holdout"]["baseline_1_deterministic_rule"],
            "challenge_2015_official_sample_python_adapt": hold_m,
            "c0_frozen_histgb_v11": hold_eval["comparators_holdout"]["c0_frozen_histgb_v11"],
            "frozen_corcue_c3b_v12": hold_eval["final_model_holdout"],
        },
    }
    (REPORTS_DIR / "baselines_comparison.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("DEV Official Sample Python Adapt:", {k: dev_m[k] for k in ("tp", "fp", "tn", "fn", "sensitivity", "specificity", "challenge_2015_score")})
    print("HOLDOUT Official Sample Python Adapt:", {k: hold_m[k] for k in ("tp", "fp", "tn", "fn", "sensitivity", "specificity", "challenge_2015_score")})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
