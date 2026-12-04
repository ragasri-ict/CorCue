"""Read-only exporter generating frontend JSON fixtures from verified dev artifacts.

Strictly reads ONLY development ('s') records from data/manifests/dev_short_manifest.csv,
computes true per-channel ChannelAssessment display metrics via corcue.display_metrics,
and populates:
- 'corcue_hybrid_rf_v1_2_0': frozen final model in-sample dev replay (clearly labelled!)
- 'baseline_1_rule': deterministic physiological comparator
- 'baseline_4_rf_cv': Milestone 1 5-fold CV comparator
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import joblib
import numpy as np
import pandas as pd
import wfdb

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from corcue.contract import (
    ModelProvenance,
    PhysiologicalEvidenceSummary,
    SAFETY_MANDATE_NOTICE,
    VerificationResponse,
)
from corcue.display_metrics import compute_per_channel_assessments
from corcue.policy import apply_hybrid_policy
from corcue.signals import _detect_ecg_peaks, _detect_pulsatile_peaks, extract_features_from_array

RAW_DIR = ROOT / "data" / "raw" / "training"
REPORTS_DIR = ROOT / "reports"
PROTOCOL_PATH = ROOT / "protocol.json"
MODEL_DIR = ROOT / "models" / "final_corcue_v1"
OUT_DATA_DIR = ROOT / "frontend" / "public" / "data"
CASES_DIR = OUT_DATA_DIR / "cases"

WINDOW_START_SEC = 240.0
WINDOW_END_SEC = 300.0


def _clean_float(val: object, digits: int = 3) -> float | None:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return None
    try:
        f = float(val)
        return None if np.isnan(f) or np.isinf(f) else round(f, digits)
    except (TypeError, ValueError):
        return None


def _select_cases(df: pd.DataFrame, target_count: int = 28) -> pd.DataFrame:
    chosen: list[pd.Series] = []
    seen: set[str] = set()

    def add_rows(sub: pd.DataFrame, limit: int) -> None:
        nonlocal chosen, seen
        added = 0
        for _, row in sub.iterrows():
            rid = str(row["record_id"])
            if rid not in seen:
                seen.add(rid)
                chosen.append(row)
                added += 1
                if added >= limit:
                    break

    for alarm in sorted(df["alarm_type"].unique()):
        sub_alarm = df[df["alarm_type"] == alarm]
        add_rows(sub_alarm[(sub_alarm["label"] == 1) & (sub_alarm["b1_state"] == "Corroborating evidence")], 2)
        add_rows(sub_alarm[(sub_alarm["label"] == 0) & (sub_alarm["b1_state"].str.startswith("Discordant"))], 2)
        add_rows(sub_alarm[sub_alarm["b1_state"].str.startswith("Insufficient")], 1)
        add_rows(sub_alarm[~sub_alarm["abp_present"]], 1)

    if len(chosen) < target_count:
        add_rows(df, target_count - len(chosen))

    return pd.DataFrame(chosen[:target_count]).reset_index(drop=True)


def _detect_markers_sec(sig_win: np.ndarray, ch_name: str, fs: float) -> list[float]:
    if not np.isfinite(sig_win).all():
        if float(np.mean(np.isfinite(sig_win))) < 0.90:
            return []
        idx = np.arange(len(sig_win))
        mask = np.isfinite(sig_win)
        sig_win = np.interp(idx, idx[mask], sig_win[mask])
    upper = ch_name.upper()
    if upper == "RESP":
        return []
    peaks = _detect_pulsatile_peaks(sig_win, fs) if upper in ("PLETH", "ABP") else _detect_ecg_peaks(sig_win, fs)
    return [round(WINDOW_START_SEC + float(p) / fs, 3) for p in peaks]


def main() -> int:
    pred_csv = REPORTS_DIR / "dev_baseline_predictions.csv"
    df = pd.read_csv(pred_csv)
    assert (df["record_id"].str.endswith("s")).all(), "Only dev 's' records may be exported here!"

    cfg = json.loads((MODEL_DIR / "model_config.json").read_text(encoding="utf-8"))
    final_pipe = joblib.load(MODEL_DIR / "model_pipeline.joblib")
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]

    selected = _select_cases(df, target_count=28)
    CASES_DIR.mkdir(parents=True, exist_ok=True)

    index_items = []
    for _, row in selected.iterrows():
        rec_id = str(row["record_id"])
        alarm_type = str(row["alarm_type"])
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)

        # Full 300s (75,000 samples) for true per-channel assessment & frozen final-model replay
        full_samples = min(int(round(300.0 * fs)), int(rec.sig_len))
        sig_full = np.asarray(rec.p_signal[:full_samples, :], dtype=float)
        assessments = compute_per_channel_assessments(sig_full, list(rec.sig_name), list(rec.units), fs)

        # Export 60s [240, 300]s waveform slice at native 250 Hz for UI visualization
        i0 = int(round(WINDOW_START_SEC * fs))
        i1 = min(int(round(WINDOW_END_SEC * fs)), full_samples)
        sig_win = sig_full[i0:i1, :]

        channels_payload = []
        for idx, ch_name in enumerate(rec.sig_name):
            arr = sig_win[:, idx]
            channels_payload.append(
                {
                    "name": ch_name,
                    "unit": rec.units[idx] if idx < len(rec.units) else "unknown",
                    "role": (
                        "PLETH"
                        if ch_name.upper() == "PLETH"
                        else "ABP"
                        if ch_name.upper() == "ABP"
                        else "RESP"
                        if ch_name.upper() == "RESP"
                        else "ECG"
                    ),
                    "nan_samples": int(np.isnan(arr).sum()),
                    "total_samples": len(arr),
                    "markers_sec": _detect_markers_sec(arr.copy(), ch_name, fs),
                    "samples": [None if (np.isnan(v) or np.isinf(v)) else round(float(v), 4) for v in arr],
                }
            )

        # Frozen final model (corcue-hybrid-rf-v1.2.0) — in-sample dev replay on 75,000 samples
        rf_full = extract_features_from_array(sig_full, list(rec.sig_name), fs, rec_id, alarm_type)
        rf_dict = rf_full.to_dict()
        X_row = pd.DataFrame([{c: rf_dict[c] for c in num_cols + bool_cols + cat_cols}])
        for c in num_cols + bool_cols:
            X_row[c] = X_row[c].astype(float)
        X_row["alarm_type"] = X_row["alarm_type"].astype(str)
        prob_final = float(final_pipe.predict_proba(X_row)[:, 1][0])
        dec_final = apply_hybrid_policy(rf_dict, prob_final, threshold, enable_quality_gate=True)

        ev_v12 = PhysiologicalEvidenceSummary(
            ecg_lead_count=rf_full.ecg_lead_count,
            usable_pulsatile_10s_count=rf_full.usable_pulsatile_10s_count,
            best_pulsatile_source=rf_full.best_pulsatile_source,
            ecg_pulsatile_rate_diff_10s_bpm=_clean_float(rf_full.ecg_pulsatile_rate_diff_10s_bpm, 1),
            ecg_rate_delta_10v60_bpm=_clean_float(rf_full.best_ecg_rate_delta_10v60_bpm, 1),
            best_ecg_min_5beat_30s_bpm=_clean_float(rf_full.best_ecg_min_5beat_30s_bpm, 1),
            best_ecg_max_17beat_30s_bpm=_clean_float(rf_full.best_ecg_max_17beat_30s_bpm, 1),
            best_ecg_max_pause_10s_sec=_clean_float(rf_full.best_ecg_max_pause_10s_sec, 2),
            best_ecg_vf_spectral_ratio_10s=_clean_float(rf_full.best_ecg_vf_spectral_ratio_10s, 3),
            abp_pp_ratio_10v60=_clean_float(rf_full.abp_pp_ratio_10v60, 3),
        )

        resp_final = VerificationResponse(
            record_id=rec_id,
            alarm_type=alarm_type,  # type: ignore[arg-type]
            status=dec_final.status,  # type: ignore[arg-type]
            corroboration_score=round(prob_final, 4),
            channel_assessments=assessments,
            physiological_evidence=ev_v12,
            rationale=dec_final.rationale,
            provenance=ModelProvenance(
                model_id=cfg["model_id"],
                protocol_version="1.0.0",
                feature_schema_version=cfg["feature_schema_version"],
                samples_used=rf_full.samples_used,
                duration_used_sec=rf_full.duration_used_sec,
                pre_alarm_boundary_enforced=True,
                calibrated_threshold=threshold,
            ),
            safety_notice=SAFETY_MANDATE_NOTICE,
            processing_warnings=dec_final.warnings
            + ["In-sample development replay (300.0s, 75,000 samples) — NOT held-out validation."],
        ).to_dict()

        # Baseline comparators (dev research comparators only, also using true per-channel assessments)
        b1_rationale = [
            str(row["b1_rationale"]),
            "Research comparator (Milestone 1 Baseline 1 deterministic rule on development split).",
        ]
        resp_b1 = VerificationResponse(
            record_id=rec_id,
            alarm_type=alarm_type,  # type: ignore[arg-type]
            status=str(row["b1_state"]),  # type: ignore[arg-type]
            corroboration_score=None,
            channel_assessments=assessments,
            physiological_evidence=ev_v12,
            rationale=b1_rationale,
            provenance=ModelProvenance(
                model_id="baseline_1_rule",
                protocol_version="1.0.0",
                feature_schema_version="1.1.0",
                samples_used=int(row["samples_used"]),
                duration_used_sec=float(row["duration_used_sec"]),
                pre_alarm_boundary_enforced=True,
                calibrated_threshold=None,
            ),
            safety_notice=SAFETY_MANDATE_NOTICE,
            processing_warnings=["Research comparator (Milestone 1 Baseline 1 deterministic rule, dev split)."],
        ).to_dict()

        rf_cv_p = float(row["rf_oof_proba"])
        rf_cv_tau = 0.345
        if int(row["usable_pulsatile_10s_count"]) == 0 and (_clean_float(row["best_ecg_sqi_10s"]) or 0.0) < 0.35:
            rf_cv_status = "Insufficient evidence — manual review"
        elif rf_cv_p >= rf_cv_tau:
            rf_cv_status = "Corroborating evidence"
        else:
            rf_cv_status = "Discordant evidence — manual review"

        resp_rf_cv = VerificationResponse(
            record_id=rec_id,
            alarm_type=alarm_type,  # type: ignore[arg-type]
            status=rf_cv_status,  # type: ignore[arg-type]
            corroboration_score=round(rf_cv_p, 4),
            channel_assessments=assessments,
            physiological_evidence=ev_v12,
            rationale=[
                f"Uncalibrated Milestone 1 RF out-of-fold CV score: {rf_cv_p:.3f} (comparator threshold {rf_cv_tau:.3f}).",
                "Research comparator only (5-fold dev CV on v1.1.0 features).",
            ],
            provenance=ModelProvenance(
                model_id="baseline_4_rf_cv",
                protocol_version="1.0.0",
                feature_schema_version="1.1.0",
                samples_used=int(row["samples_used"]),
                duration_used_sec=float(row["duration_used_sec"]),
                pre_alarm_boundary_enforced=True,
                calibrated_threshold=rf_cv_tau,
            ),
            safety_notice=SAFETY_MANDATE_NOTICE,
            processing_warnings=["Research comparator (Milestone 1 Baseline 4 RF 5-fold dev CV)."],
        ).to_dict()

        case_doc = {
            "record_id": rec_id,
            "is_recorded_case": True,
            "split": "development_short",
            "replay_scope": "In-sample development replay (not held-out validation)",
            "dataset_attribution": "PhysioNet/Computing in Cardiology Challenge 2015 v1.0.0 (DOI: 10.13026/c9fg-a467), Clifford et al., Open Data Commons Attribution License (ODC-By v1.0).",
            "demo_category": None,
            "alarm_type": alarm_type,
            "alarm_trigger_sec": 300.0,
            "ec13_onset_window_sec": [290.0, 300.0],
            "window_start_sec": WINDOW_START_SEC,
            "window_end_sec": float(i1) / fs,
            "fs": fs,
            "channels": channels_payload,
            "responses": {
                "corcue_hybrid_rf_v1_2_0": resp_final,
                "baseline_1_rule": resp_b1,
                "baseline_4_rf_cv": resp_rf_cv,
            },
            "historical_adjudication": {
                "label": int(row["label"]),
                "label_text": "True Alarm (Expert Adjudicated)" if int(row["label"]) == 1 else "False Alarm (Expert Adjudicated)",
            },
        }
        (CASES_DIR / f"{rec_id}.json").write_text(json.dumps(case_doc), encoding="utf-8")

        index_items.append(
            {
                "record_id": rec_id,
                "alarm_type": alarm_type,
                "split": "development_short",
                "demo_category": None,
                "status_final": resp_final["status"],
                "final_score": resp_final["corroboration_score"],
                "status_b1": resp_b1["status"],
                "status_rf": resp_rf_cv["status"],
                "rf_score": resp_rf_cv["corroboration_score"],
                "channels": list(rec.sig_name),
                "pleth_present": bool(row["pleth_present"]),
                "abp_present": bool(row["abp_present"]),
                "best_ecg_sqi_10s": _clean_float(rf_full.best_ecg_sqi_10s, 2),
                "best_pulsatile_sqi_10s": _clean_float(rf_full.best_pulsatile_sqi_10s, 2),
                "historical_label": int(row["label"]),
            }
        )

    (OUT_DATA_DIR / "cases_index.json").write_text(json.dumps(index_items, indent=2), encoding="utf-8")
    print(f"Exported {len(index_items)} dev cases with true per-channel metrics & corcue-hybrid-rf-v1.2.0")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
