"""Deterministic Signal Resilience Stress Benchmark on Locked Holdout (*l, n=375).

Evaluates the UNCHANGED frozen model (`corcue-hybrid-rf-v1.2.0`, threshold=0.3736)
against 8 predeclared synthetic waveform/channel corruptions strictly in memory
without modifying source PhysioNet WFDB recordings or frozen results.

Uses ProcessPoolExecutor for fast reproducible CPU execution and exports
interactive Original vs Corrupted comparison artifacts for the UI.
"""

from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor
import json
from math import sqrt
import os
from pathlib import Path
import sys
import time

import joblib
import numpy as np
import pandas as pd
import wfdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array

RAW_DIR = ROOT / "data" / "raw" / "training"
HOLDOUT_MANIFEST = ROOT / "data" / "manifests" / "holdout_long_manifest.csv"
HOLDOUT_PRED_CSV = ROOT / "reports" / "holdout_predictions.csv"
FINAL_DIR = ROOT / "models" / "final_corcue_v1"
REPORTS_DIR = ROOT / "reports"
FRONTEND_DATA_DIR = ROOT / "frontend" / "public" / "data"

ECG_NAMES = {"I", "II", "III", "AVR", "AVL", "AVF", "V", "V1", "V2", "V3", "V4", "V5", "V6", "MCL"}

PERTURBATIONS = [
    ("clean", "Clean Pre-Alarm Recording (Reference)", "Unperturbed [0, 300)s holdout waveforms"),
    ("ppg_removed", "PPG (PLETH) Channel Removed", "Explicitly removes photoplethysmography channel"),
    ("abp_removed", "ABP Channel Removed", "Explicitly removes arterial blood pressure channel"),
    ("all_pulsatile_removed", "All Pulsatile Channels Removed (ECG-Only)", "Drops both PLETH and ABP across all 375 episodes"),
    ("primary_ecg_lead_removed", "Primary ECG Lead Lost", "Drops first ECG lead (flatlines onset if single-lead)"),
    ("ecg_gaussian_noise_30s", "ECG Sensor Noise (sigma=0.35 mV, [270–300]s)", "Additive Gaussian motion/EMG noise on all ECG leads"),
    ("ecg_adc_clipping_15s", "ECG Rail Clipping (+/-0.30 mV, [285–300]s)", "Simulates amplifier saturation prior to alarm onset"),
    ("pulsatile_flatline_onset_10s", "Pulsatile Sensor Detachment ([290–300]s Flatline)", "Flatlines PLETH and ABP during EC13 onset window"),
    ("nan_burst_dropout_20pct_15s", "20% Telemetry Burst NaN Dropout ([285–300]s)", "Deterministic random missing sample bursts across active channels"),
]

SHOWCASE_IDS = {"v579l", "v179l", "a161l", "v221l"}
SHOWCASE_MODES = {"clean", "all_pulsatile_removed", "ecg_gaussian_noise_30s", "pulsatile_flatline_onset_10s", "ecg_adc_clipping_15s"}


def wilson_ci(k: int, n: int, z: float = 1.959963984540054) -> list[float]:
    if n <= 0:
        return [0.0, 0.0]
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z / denom) * sqrt((p * (1.0 - p)) / n + (z * z) / (4.0 * n * n))
    return [round(max(0.0, center - half), 4), round(min(1.0, center + half), 4)]


def _apply_perturbation(
    sig: np.ndarray, names: list[str], fs: float, mode: str, seed: int
) -> tuple[np.ndarray, list[str]]:
    x = sig.copy()
    nm = list(names)
    rng = np.random.default_rng(seed)

    if mode == "clean":
        return x, nm
    if mode == "ppg_removed":
        keep = [i for i, c in enumerate(nm) if c.upper() != "PLETH"]
        return x[:, keep], [nm[i] for i in keep]
    if mode == "abp_removed":
        keep = [i for i, c in enumerate(nm) if c.upper() != "ABP"]
        return x[:, keep], [nm[i] for i in keep]
    if mode == "all_pulsatile_removed":
        keep = [i for i, c in enumerate(nm) if c.upper() not in ("PLETH", "ABP")]
        return x[:, keep], [nm[i] for i in keep]
    if mode == "primary_ecg_lead_removed":
        ecg_idxs = [i for i, c in enumerate(nm) if c.upper() in ECG_NAMES]
        if len(ecg_idxs) > 1:
            drop_i = ecg_idxs[0]
            keep = [i for i in range(len(nm)) if i != drop_i]
            return x[:, keep], [nm[i] for i in keep]
        if ecg_idxs:
            x[-int(round(10.0 * fs)):, ecg_idxs[0]] = 0.0
        return x, nm
    if mode == "ecg_gaussian_noise_30s":
        n30 = int(round(30.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() in ECG_NAMES:
                x[-n30:, i] = x[-n30:, i] + rng.normal(0.0, 0.35, size=n30)
        return x, nm
    if mode == "ecg_adc_clipping_15s":
        n15 = int(round(15.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() in ECG_NAMES:
                seg = x[-n15:, i]
                med = float(np.nanmedian(seg)) if np.isfinite(seg).any() else 0.0
                x[-n15:, i] = np.clip(seg, med - 0.30, med + 0.30)
        return x, nm
    if mode == "pulsatile_flatline_onset_10s":
        n10 = int(round(10.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() in ("PLETH", "ABP"):
                val = float(np.nanmedian(x[-n10:, i])) if np.isfinite(x[-n10:, i]).any() else 0.0
                x[-n10:, i] = val
        return x, nm
    if mode == "nan_burst_dropout_20pct_15s":
        n15 = int(round(15.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() != "RESP":
                mask = rng.random(n15) < 0.20
                x[-n15:, i][mask] = np.nan
        return x, nm
    raise ValueError(f"Unknown perturbation mode: {mode}")


def _run_scenario(args: tuple[str, str, str]) -> tuple[dict, dict]:
    mode, title, desc = args
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    pipe = joblib.load(FINAL_DIR / "model_pipeline.joblib")
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]
    feature_cols = num_cols + bool_cols + cat_cols

    manifest = pd.read_csv(HOLDOUT_MANIFEST)
    ref_df = pd.read_csv(HOLDOUT_PRED_CSV).set_index("record_id")

    rows_feat = []
    rfs = []
    labels = []
    clean_preds = []
    clean_statuses = []
    showcase_local: dict[str, dict] = {}

    for idx, row in manifest.iterrows():
        rec_id = str(row["record_id"])
        alarm_type = str(row["alarm_type"])
        yt = int(row["label"])
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)
        max_samples = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
        sig_p, names_p = _apply_perturbation(sig_pre, list(rec.sig_name), fs, mode, seed=1000 + int(idx))

        rf = extract_features_from_array(sig_p, names_p, fs, rec_id, alarm_type)
        d = rf.to_dict()
        rfs.append(d)
        rows_feat.append({c: d[c] for c in feature_cols})
        labels.append(yt)
        clean_preds.append(int(ref_df.loc[rec_id, "final_pred"]))
        clean_statuses.append(str(ref_df.loc[rec_id, "final_status"]))

        if rec_id in SHOWCASE_IDS and mode in SHOWCASE_MODES:
            n60 = int(round(60.0 * fs))
            ch_snippets = []
            for ci, cname in enumerate(names_p):
                if cname.upper() == "RESP":
                    continue
                arr = sig_p[-n60:, ci]
                ch_snippets.append(
                    {"name": cname, "samples": [None if not np.isfinite(v) else round(float(v), 4) for v in arr]}
                )
            showcase_local[rec_id] = {
                "record_id": rec_id,
                "alarm_type": alarm_type,
                "historical_label": yt,
                "fs": fs,
                "window_start_sec": 240.0,
                "window_end_sec": 300.0,
                "condition_data": {
                    "title": title,
                    "description": desc,
                    "channels": ch_snippets,
                    "sig_len": int(sig_p.shape[0]),
                    "best_ecg_sqi_10s": d.get("best_ecg_sqi_10s"),
                    "best_pulsatile_sqi_10s": d.get("best_pulsatile_sqi_10s"),
                },
                "rf_idx": len(rfs) - 1,
            }

    X = pd.DataFrame(rows_feat)
    for c in num_cols + bool_cols:
        X[c] = X[c].astype(float)
    X["alarm_type"] = X["alarm_type"].astype(str)
    probs = pipe.predict_proba(X)[:, 1]

    tp = fp = tn = fn = abst = flipped = newly_missed = high_conf_err = 0
    decisions = []
    for i in range(len(labels)):
        prob = float(probs[i])
        dec = apply_hybrid_policy(rfs[i], prob, threshold, enable_quality_gate=True)
        decisions.append((dec, prob))
        yt = labels[i]
        yp = dec.binary_for_eval
        if yt == 1 and yp == 1:
            tp += 1
        elif yt == 0 and yp == 1:
            fp += 1
        elif yt == 0 and yp == 0:
            tn += 1
        else:
            fn += 1
        if not dec.evidence_sufficient:
            abst += 1
        if dec.status != clean_statuses[i]:
            flipped += 1
        if yt == 1 and clean_preds[i] == 1 and yp == 0:
            newly_missed += 1
        if (yt == 1 and yp == 0 and prob < 0.25) or (yt == 0 and yp == 1 and prob >= 0.70):
            high_conf_err += 1

    for rec_id, obj in showcase_local.items():
        dec, prob = decisions[obj["rf_idx"]]
        obj["condition_data"]["status"] = dec.status
        obj["condition_data"]["corroboration_score"] = round(prob, 4)
        obj["condition_data"]["abstained"] = not bool(dec.evidence_sufficient)
        obj["condition_data"]["rationale"] = dec.rationale
        del obj["rf_idx"]

    n_true = tp + fn
    n_false = tn + fp
    metrics = {
        "mode": mode,
        "title": title,
        "description": desc,
        "episodes": len(labels),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "sensitivity": round(tp / n_true, 4),
        "sensitivity_95ci": wilson_ci(tp, n_true),
        "specificity": round(tn / n_false, 4),
        "specificity_95ci": wilson_ci(tn, n_false),
        "challenge_2015_score": round((tp + tn) / (tp + tn + fp + 5 * fn), 4),
        "abstentions": abst,
        "abstention_rate": round(abst / len(labels), 4),
        "decisions_changed_vs_clean": flipped,
        "true_alarms_newly_missed_vs_clean": newly_missed,
        "high_confidence_errors": high_conf_err,
    }
    return metrics, showcase_local


def main() -> int:
    t0 = time.perf_counter()
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    workers = min(4, max(2, os.cpu_count() or 4))
    print(f"Running {len(PERTURBATIONS)} resilience stress scenarios with {workers} workers...")

    scenarios = []
    showcase_out: dict[str, dict] = {}
    with ProcessPoolExecutor(max_workers=workers) as ex:
        for (mode, _, _), (metrics, showcase_local) in zip(PERTURBATIONS, ex.map(_run_scenario, PERTURBATIONS)):
            scenarios.append(metrics)
            for rec_id, sdata in showcase_local.items():
                base = showcase_out.setdefault(
                    rec_id,
                    {
                        "record_id": sdata["record_id"],
                        "alarm_type": sdata["alarm_type"],
                        "historical_label": sdata["historical_label"],
                        "fs": sdata["fs"],
                        "window_start_sec": sdata["window_start_sec"],
                        "window_end_sec": sdata["window_end_sec"],
                        "dataset_attribution": "PhysioNet/CinC Challenge 2015 v1.0.0 (DOI: 10.13026/c9fg-a467), ODC-By v1.0; synthetically perturbed in memory.",
                        "conditions": {},
                    },
                )
                base["conditions"][mode] = sdata["condition_data"]
            print(
                f"  {mode:30s} Sens={metrics['sensitivity']:.4f} Spec={metrics['specificity']:.4f} "
                f"FN={metrics['fn']} Abst={metrics['abstentions']} Flip={metrics['decisions_changed_vs_clean']} HighConf={metrics['high_confidence_errors']}"
            )

    out_report = {
        "study_type": "Synthetic Signal Resilience Stress Benchmark (In-Memory on Locked Holdout *l, n=375)",
        "model_id": cfg["model_id"],
        "threshold": float(cfg["decision_policy"]["frozen_probability_threshold"]),
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "disclosure": "Synthetic perturbations applied strictly in memory; original PhysioNet WFDB recordings untouched.",
        "scenarios": scenarios,
    }
    (REPORTS_DIR / "signal_resilience.json").write_text(json.dumps(out_report, indent=2), encoding="utf-8")
    (FRONTEND_DATA_DIR / "resilience_cases.json").write_text(json.dumps(showcase_out), encoding="utf-8")
    print(f"Completed resilience suite in {out_report['elapsed_sec']}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
