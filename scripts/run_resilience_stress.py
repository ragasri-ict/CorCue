"""Deterministic Signal Resilience Stress Benchmark on Locked Holdout (*l, n=375).

Evaluates the UNCHANGED frozen model (`corcue-hybrid-rf-v1.2.0`, threshold=0.3736)
against 8 predeclared synthetic waveform/channel corruptions strictly in memory
without modifying source PhysioNet WFDB recordings or frozen results.

Uses ProcessPoolExecutor for fast reproducible CPU execution and exports
interactive Original vs Corrupted comparison artifacts for the UI.
"""

from __future__ import annotations

import argparse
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

from corcue.display_metrics import compute_per_channel_assessments
from corcue.experimental_policy import apply_experimental_policy
from corcue.perturbations import ECG_NAMES, PERTURBATIONS, apply_synthetic_perturbation
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array

RAW_DIR = ROOT / "data" / "raw" / "training"
HOLDOUT_MANIFEST = ROOT / "data" / "manifests" / "holdout_long_manifest.csv"
HOLDOUT_PRED_CSV = ROOT / "reports" / "holdout_predictions.csv"
FINAL_DIR = ROOT / "models" / "final_corcue_v1"
REPORTS_DIR = ROOT / "reports"
FRONTEND_DATA_DIR = ROOT / "frontend" / "public" / "data"

SHOWCASE_IDS = {"v579l", "v179l", "a161l", "v221l", "v133l", "b659l"}
SHOWCASE_MODES = {m for m, _, _ in PERTURBATIONS}


def wilson_ci(k: int, n: int, z: float = 1.959963984540054) -> list[float]:
    if n <= 0:
        return [0.0, 0.0]
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z / denom) * sqrt((p * (1.0 - p)) / n + (z * z) / (4.0 * n * n))
    return [round(max(0.0, center - half), 4), round(min(1.0, center + half), 4)]


def _run_scenario(task: tuple[str, str, str], showcase_only: bool = False) -> tuple[dict, dict]:
    mode, title, desc = task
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
        if showcase_only and rec_id not in SHOWCASE_IDS:
            continue
        alarm_type = str(row["alarm_type"])
        yt = int(row["label"])
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)
        max_samples = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
        sig_p, names_p, units_p = apply_synthetic_perturbation(
            sig_pre, list(rec.sig_name), list(rec.units), fs, mode, seed=1000 + int(idx)
        )

        rf = extract_features_from_array(sig_p, names_p, fs, rec_id, alarm_type)
        d = rf.to_dict()
        rfs.append(d)
        rows_feat.append({c: d[c] for c in feature_cols})
        labels.append(yt)
        clean_preds.append(int(ref_df.loc[rec_id, "final_pred"]))
        clean_statuses.append(str(ref_df.loc[rec_id, "final_status"]))

        if rec_id in SHOWCASE_IDS and mode in SHOWCASE_MODES:
            n30 = int(round(30.0 * fs))
            ch_snippets = []
            for ci, cname in enumerate(names_p):
                if cname.upper() == "RESP":
                    continue
                arr = sig_p[-n30:, ci]
                ch_snippets.append(
                    {"name": cname, "samples": [None if not np.isfinite(v) else round(float(v), 4) for v in arr]}
                )
            assessments = compute_per_channel_assessments(sig_p, names_p, units_p, fs)
            showcase_local[rec_id] = {
                "record_id": rec_id,
                "alarm_type": alarm_type,
                "historical_label": yt,
                "fs": fs,
                "window_start_sec": 270.0,
                "window_end_sec": 300.0,
                "condition_data": {
                    "title": title,
                    "description": desc,
                    "channels": ch_snippets,
                    "channel_assessments": [
                        {
                            "channel_name": a.channel_name,
                            "sqi_10s": a.sqi_10s,
                            "rate_10s_bpm": a.rate_10s_bpm,
                            "max_pause_10s_sec": a.max_pause_10s_sec,
                        }
                        for a in assessments
                    ],
                    "sig_len": int(sig_p.shape[0]),
                    "best_ecg_sqi_10s": d.get("best_ecg_sqi_10s"),
                    "best_ecg_sqi_30s": d.get("best_ecg_sqi_30s"),
                    "best_pulsatile_source": d.get("best_pulsatile_source"),
                    "best_pulsatile_sqi_10s": d.get("best_pulsatile_sqi_10s"),
                    "best_ecg_rate_10s_bpm": d.get("best_ecg_rate_10s_bpm"),
                    "best_pulsatile_rate_10s_bpm": d.get("best_pulsatile_rate_10s_bpm"),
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
        dec_exp = apply_experimental_policy(rfs[i], prob, threshold)
        decisions.append((dec, dec_exp, prob))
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
        dec, dec_exp, prob = decisions[obj["rf_idx"]]
        obj["condition_data"]["status"] = dec.status
        obj["condition_data"]["corroboration_score"] = round(prob, 4)
        obj["condition_data"]["abstained"] = not bool(dec.evidence_sufficient)
        obj["condition_data"]["rationale"] = dec.rationale
        obj["condition_data"]["experimental_policy"] = {
            "policy_id": "experimental_bilateral_v1_3",
            "status": dec_exp.status,
            "abstained": not bool(dec_exp.evidence_sufficient),
            "rationale": dec_exp.rationale,
        }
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


def _run_showcase_task(task: tuple[str, str, str]) -> tuple[dict, dict]:
    return _run_scenario(task, showcase_only=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--showcase-only", action="store_true", help="Rebuild only frontend showcase cases cleanly in <15s")
    args = parser.parse_args()

    t0 = time.perf_counter()
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    workers = min(4, max(2, os.cpu_count() or 4))
    mode_label = "showcase-only" if args.showcase_only else "full 375-holdout"
    print(f"Running {len(PERTURBATIONS)} resilience stress scenarios ({mode_label}) with {workers} workers...")

    scenarios = []
    showcase_out: dict[str, dict] = {}
    worker_fn = _run_showcase_task if args.showcase_only else _run_scenario
    with ProcessPoolExecutor(max_workers=workers) as ex:
        for (mode, _, _), (metrics, showcase_local) in zip(PERTURBATIONS, ex.map(worker_fn, PERTURBATIONS)):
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
            if not args.showcase_only:
                print(
                    f"  {mode:30s} Sens={metrics['sensitivity']:.4f} Spec={metrics['specificity']:.4f} "
                    f"FN={metrics['fn']} Abst={metrics['abstentions']} Flip={metrics['decisions_changed_vs_clean']} HighConf={metrics['high_confidence_errors']}"
                )

    if not args.showcase_only:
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
    print(f"Completed resilience suite ({mode_label}) in {round(time.perf_counter() - t0, 2)}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
