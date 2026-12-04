"""Locked held-out evaluation (Step 6, 7, 8) on 375 '*l' recordings.

Strictly enforces:
- Pre-alarm truncation at 300.0s (75,000 samples @ 250 Hz); post-alarm [300, 330]s excluded.
- Uses ONLY the frozen model pipeline, preprocessing, and threshold saved in models/final_corcue_v1/.
- Computes episode-level 95% Wilson CIs & bootstrap CIs, selective-classification metrics,
  per-alarm breakdown, failure analysis, and frontend integration artifacts.
- Never tunes, retrains, or modifies thresholds after viewing holdout results.
"""

from __future__ import annotations

import hashlib
import json
from math import sqrt
from pathlib import Path
import sys
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, confusion_matrix, roc_auc_score

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corcue.policy import apply_hybrid_policy
from corcue.signals import FEATURE_SCHEMA_VERSION, extract_record_features
from scripts.run_baselines import classify_baseline1_rule
from scripts.run_phase2_experiments import (
    MULTISIGNAL_BOOL_COLS,
    build_feature_matrix,
)


RAW_DIR = Path("data/raw/training")
HOLDOUT_MANIFEST = Path("data/manifests/holdout_long_manifest.csv")
PROTOCOL_PATH = Path("protocol.json")
FINAL_DIR = Path("models/final_corcue_v1")
REPORTS_DIR = Path("reports")
CACHE_DIR = Path("data/cache")


def wilson_ci(k: int, n: int, z: float = 1.959963984540054) -> list[float]:
    if n <= 0:
        return [0.0, 0.0]
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z / denom) * sqrt((p * (1.0 - p)) / n + (z * z) / (4.0 * n * n))
    return [round(max(0.0, center - half), 4), round(min(1.0, center + half), 4)]


def bootstrap_ci_score_auroc(
    y_true: np.ndarray, y_pred: np.ndarray, y_prob: np.ndarray | None, n_boot: int = 2000
) -> dict[str, list[float]]:
    rng = np.random.default_rng(42)
    n = len(y_true)
    scores = []
    aurocs = []
    for _ in range(n_boot):
        idx = rng.integers(0, n, size=n)
        yt = y_true[idx]
        yp = y_pred[idx]
        tn, fp, fn, tp = confusion_matrix(yt, yp, labels=[0, 1]).ravel()
        denom = tp + tn + fp + 5 * fn
        if denom > 0:
            scores.append((tp + tn) / denom)
        if y_prob is not None and len(np.unique(yt)) == 2:
            aurocs.append(float(roc_auc_score(yt, y_prob[idx])))
    out = {
        "challenge_2015_score_95ci": [
            round(float(np.percentile(scores, 2.5)), 4),
            round(float(np.percentile(scores, 97.5)), 4),
        ]
    }
    if aurocs:
        out["auroc_95ci"] = [
            round(float(np.percentile(aurocs, 2.5)), 4),
            round(float(np.percentile(aurocs, 97.5)), 4),
        ]
    return out


def full_holdout_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_prob: np.ndarray | None = None,
    abstain_mask: np.ndarray | None = None,
    with_ci: bool = True,
) -> dict:
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    n_pos = int(tp + fn)
    n_neg = int(tn + fp)
    sens = float(tp / n_pos) if n_pos > 0 else 0.0
    spec = float(tn / n_neg) if n_neg > 0 else 0.0
    ppv = float(tp / (tp + fp)) if (tp + fp) > 0 else 0.0
    npv = float(tn / (tn + fn)) if (tn + fn) > 0 else 0.0
    denom = tp + tn + fp + 5 * fn
    score = float((tp + tn) / denom) if denom > 0 else 0.0

    out: dict = {
        "episodes": int(len(y_true)),
        "true_alarms": n_pos,
        "false_alarms": n_neg,
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "sensitivity": round(sens, 4),
        "specificity": round(spec, 4),
        "ppv": round(ppv, 4),
        "npv": round(npv, 4),
        "challenge_2015_score": round(score, 4),
        "false_alarms_flagged_per_100": round(spec * 100.0, 2),
        "genuine_alarms_missed_per_100": round((1.0 - sens) * 100.0, 2),
    }
    if y_prob is not None and len(np.unique(y_true)) == 2:
        out["auroc"] = round(float(roc_auc_score(y_true, y_prob)), 4)
        out["brier_score"] = round(float(brier_score_loss(y_true, y_prob)), 4)

    if abstain_mask is not None:
        n_abs = int(np.sum(abstain_mask))
        out["abstention_count"] = n_abs
        out["abstention_rate"] = round(float(n_abs / len(y_true)), 4)
        out["coverage_rate"] = round(float((len(y_true) - n_abs) / len(y_true)), 4)

    if with_ci:
        out["ci_95_episode_level"] = {
            "sensitivity_95ci": wilson_ci(int(tp), n_pos),
            "specificity_95ci": wilson_ci(int(tn), n_neg),
            "ppv_95ci": wilson_ci(int(tp), int(tp + fp)),
            "npv_95ci": wilson_ci(int(tn), int(tn + fn)),
            **bootstrap_ci_score_auroc(y_true, y_pred, y_prob),
        }
        if abstain_mask is not None:
            out["ci_95_episode_level"]["abstention_rate_95ci"] = wilson_ci(int(np.sum(abstain_mask)), len(y_true))

    if abstain_mask is not None and int(np.sum(~abstain_mask)) > 0:
        cov_mask = ~abstain_mask
        yt_c = y_true[cov_mask]
        yp_c = y_pred[cov_mask]
        tn_c, fp_c, fn_c, tp_c = confusion_matrix(yt_c, yp_c, labels=[0, 1]).ravel()
        out["selective_classification_covered_only"] = {
            "covered_episodes": int(np.sum(cov_mask)),
            "excluded_abstentions": int(np.sum(abstain_mask)),
            "tp": int(tp_c),
            "fp": int(fp_c),
            "tn": int(tn_c),
            "fn": int(fn_c),
            "sensitivity": round(float(tp_c / (tp_c + fn_c)), 4) if (tp_c + fn_c) > 0 else 0.0,
            "specificity": round(float(tn_c / (tn_c + fp_c)), 4) if (tn_c + fp_c) > 0 else 0.0,
        }
    return out


def main() -> int:
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    proto = json.loads(PROTOCOL_PATH.read_text(encoding="utf-8"))

    # Verify frozen hashes prior to reading holdout
    hold_sha = hashlib.sha256(HOLDOUT_MANIFEST.read_bytes()).hexdigest()
    assert hold_sha == proto["splits"]["locked_holdout"]["manifest_sha256"], "Holdout manifest hash mismatch!"
    pipe_path = FINAL_DIR / "model_pipeline.joblib"
    assert hashlib.sha256(pipe_path.read_bytes()).hexdigest() == cfg["provenance"]["pipeline_sha256"]

    final_pipe = joblib.load(pipe_path)
    c0_pipe = joblib.load(FINAL_DIR / "c0_comparator_pipeline.joblib")

    hold_df = pd.read_csv(HOLDOUT_MANIFEST)
    assert (hold_df["subset_suffix"] == "l").all() and len(hold_df) == 375

    # Extract features strictly bounded to [0, 300.0) s and measure per-episode inference latency
    rows = []
    latencies_ms = []
    t_total0 = time.time()
    for i, row in hold_df.iterrows():
        t_ep0 = time.perf_counter()
        rf = extract_record_features(RAW_DIR, row["record_id"], row["alarm_type"])
        latencies_ms.append((time.perf_counter() - t_ep0) * 1000.0)
        d = rf.to_dict()
        assert d["samples_used"] <= 75000 and d["duration_used_sec"] <= 300.0, "Pre-alarm boundary violated!"
        d["label"] = int(row["label"])
        rows.append(d)
        if (i + 1) % 75 == 0 or (i + 1) == len(hold_df):
            print(f"Evaluated holdout extraction: {i + 1}/{len(hold_df)} ({time.time() - t_total0:.1f}s)", flush=True)

    feat_hold = pd.DataFrame(rows)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    feat_hold.to_csv(CACHE_DIR / f"holdout_long_features_{FEATURE_SCHEMA_VERSION}.csv", index=False)

    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    X_hold = build_feature_matrix(feat_hold, num_cols, bool_cols)
    y_true = feat_hold["label"].to_numpy()

    # Predict probabilities using frozen pipeline (single batch + timing)
    t_pred0 = time.perf_counter()
    y_prob = final_pipe.predict_proba(X_hold)[:, 1]
    batch_pred_ms = (time.perf_counter() - t_pred0) * 1000.0
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])

    statuses = []
    y_pred_final = np.zeros(len(y_true), dtype=int)
    abstain_mask = np.zeros(len(y_true), dtype=bool)
    rationales = []
    for idx in range(len(feat_hold)):
        dec = apply_hybrid_policy(feat_hold.iloc[idx].to_dict(), float(y_prob[idx]), threshold, enable_quality_gate=True)
        statuses.append(dec.status)
        y_pred_final[idx] = dec.binary_for_eval
        abstain_mask[idx] = not dec.evidence_sufficient
        rationales.append(" | ".join(dec.rationale))

    feat_hold["final_status"] = statuses
    feat_hold["final_pred"] = y_pred_final
    feat_hold["final_prob"] = np.round(y_prob, 6)
    feat_hold["abstained"] = abstain_mask
    feat_hold["final_rationale"] = rationales

    # Frozen Baselines on holdout for comparison (zero tuning!)
    # Baseline 0: All genuine
    b0_pred = np.ones_like(y_true)
    # Baseline 1: Deterministic rule (note: using v1.2.0 compatible columns)
    b1_out = feat_hold.apply(classify_baseline1_rule, axis=1)
    b1_pred = np.array([x[1] for x in b1_out], dtype=int)
    # C0: Frozen HistGB v1.1.0 comparator
    c0_cols = cfg["c0_comparator"]["numeric_columns"]
    X_hold_c0 = build_feature_matrix(feat_hold, c0_cols, MULTISIGNAL_BOOL_COLS)
    c0_prob = c0_pipe.predict_proba(X_hold_c0)[:, 1]
    c0_pred = (c0_prob >= float(cfg["c0_comparator"]["frozen_threshold"])).astype(int)

    # Per-alarm breakdown for final model
    per_alarm = {}
    for alarm, grp_idx in feat_hold.groupby("alarm_type").groups.items():
        arr = np.array(sorted(grp_idx), dtype=int)
        per_alarm[str(alarm)] = {
            **full_holdout_metrics(
                y_true[arr],
                y_pred_final[arr],
                y_prob=y_prob[arr],
                abstain_mask=abstain_mask[arr],
                with_ci=False,
            ),
            "state_counts": feat_hold.iloc[arr]["final_status"].value_counts().to_dict(),
        }

    # Failure analysis (Step 7)
    fn_rows = feat_hold[(feat_hold["label"] == 1) & (feat_hold["final_pred"] == 0)]
    fp_high_conf = feat_hold[(feat_hold["label"] == 0) & (feat_hold["final_pred"] == 1)].sort_values(
        "final_prob", ascending=False
    ).head(10)
    failure_analysis = {
        "missed_genuine_alarms_fn": fn_rows[
            [
                "record_id",
                "alarm_type",
                "final_prob",
                "final_status",
                "best_ecg_sqi_10s",
                "best_pulsatile_source",
                "best_pulsatile_sqi_10s",
                "best_ecg_rate_10s_bpm",
                "best_pulsatile_rate_10s_bpm",
                "best_ecg_max_pause_10s_sec",
                "final_rationale",
            ]
        ].to_dict(orient="records"),
        "overconfident_false_alarms_top10": fp_high_conf[
            [
                "record_id",
                "alarm_type",
                "final_prob",
                "final_status",
                "best_ecg_sqi_10s",
                "best_pulsatile_source",
                "best_pulsatile_sqi_10s",
                "final_rationale",
            ]
        ].to_dict(orient="records"),
        "vt_holdout_summary": per_alarm.get("Ventricular_Tachycardia", {}),
        "rare_vf_holdout_summary": per_alarm.get("Ventricular_Flutter_Fib", {}),
        "missing_and_contaminated_summary": {
            "pleth_missing": int((~feat_hold["pleth_present"]).sum()),
            "abp_missing": int((~feat_hold["abp_present"]).sum()),
            "usable_pulsatile_10s_zero": int((feat_hold["usable_pulsatile_10s_count"] == 0).sum()),
            "abstained_records": feat_hold.loc[feat_hold["abstained"], "record_id"].tolist(),
        },
    }

    report = {
        "evaluation_status": "completed",
        "split": "locked_holdout_long_375",
        "episodes_evaluated": int(len(feat_hold)),
        "processing_failures": int((~feat_hold["processing_ok"]).sum()),
        "pre_alarm_boundary_seconds": 300.0,
        "max_samples_verified": int(feat_hold["samples_used"].max()),
        "latency_ms_per_episode": {
            "feature_extraction_mean_ms": round(float(np.mean(latencies_ms)), 2),
            "feature_extraction_p95_ms": round(float(np.percentile(latencies_ms, 95)), 2),
            "model_batch_predict_total_ms": round(batch_pred_ms, 2),
        },
        "model_metadata": {
            "model_id": cfg["model_id"],
            "frozen_threshold": threshold,
            "pipeline_sha256": cfg["provenance"]["pipeline_sha256"],
        },
        "final_model_holdout": {
            **full_holdout_metrics(y_true, y_pred_final, y_prob=y_prob, abstain_mask=abstain_mask, with_ci=True),
            "state_distribution": feat_hold["final_status"].value_counts().to_dict(),
        },
        "comparators_holdout": {
            "baseline_0_all_genuine": full_holdout_metrics(y_true, b0_pred, with_ci=False),
            "baseline_1_deterministic_rule": full_holdout_metrics(y_true, b1_pred, with_ci=False),
            "c0_frozen_histgb_v11": full_holdout_metrics(y_true, c0_pred, y_prob=c0_prob, with_ci=True),
        },
        "per_alarm_type": per_alarm,
        "confidence_interval_note": (
            "95% Wilson CIs for proportions and 2000-resample bootstrap CIs for Challenge Score/AUROC are "
            "episode-level estimates; repeated-patient clustering within the holdout subset cannot be adjusted "
            "because patient identifiers are not exposed in WFDB records."
        ),
    }

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    (REPORTS_DIR / "holdout_evaluation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (REPORTS_DIR / "holdout_failure_analysis.json").write_text(json.dumps(failure_analysis, indent=2), encoding="utf-8")
    feat_hold.to_csv(REPORTS_DIR / "holdout_predictions.csv", index=False)

    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
