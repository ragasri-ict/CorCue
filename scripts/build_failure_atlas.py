"""Generate detailed Clinical Failure Atlas (Workstream C) from frozen holdout predictions.

Strictly read-only against frozen reports/holdout_predictions.csv & holdout_evaluation.json.
Investigates:
- Both Ventricular Flutter/Fibrillation false negatives (f543l, f545l)
- Both Ventricular Tachycardia false negatives (v221l, v815l)
- All 5 False Tachycardia alarms (0/5 = 0.0% holdout specificity)
Also exports waveform replay JSONs for f543l, f545l, v815l, and representative Tachycardia false alarm
so EVERY failure case is inspectable interactively in the UI.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd
import wfdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from corcue.contract import (
    ModelProvenance,
    PhysiologicalEvidenceSummary,
    SAFETY_MANDATE_NOTICE,
    VerificationResponse,
)
from corcue.display_metrics import compute_per_channel_assessments
from corcue.signals import _detect_ecg_peaks, _detect_pulsatile_peaks

RAW_DIR = ROOT / "data" / "raw" / "training"
REPORTS_DIR = ROOT / "reports"
OUT_DATA_DIR = ROOT / "frontend" / "public" / "data"
CASES_DIR = OUT_DATA_DIR / "cases"

WINDOW_START_SEC = 240.0
WINDOW_END_SEC = 300.0

HYPOTHESES = {
    "f543l": {
        "failure_group": "VF False Negative (Missed Genuine VF)",
        "hypothesis": "High-quality PLETH (SQI 1.00, 200 bpm) persisted briefly alongside low ECG SQI (0.17) during coarse fibrillatory onset (VF spectral ratio 0.80). Because development *s held only 2 true VF episodes, the tree ensemble discounted fibrillatory ECG energy when PLETH showed fast pulsatile oscillations (score 0.303 < 0.3736).",
        "safety_lesson": "Detectable PLETH oscillations never exclude Ventricular Flutter/Fibrillation; low ECG SQI during chaotic VF amplitude drops must never trigger deprioritization.",
    },
    "f545l": {
        "failure_group": "VF False Negative (Missed Genuine VF)",
        "hypothesis": "Moderate-low ECG template correlation (SQI 0.35) vs clean PLETH (SQI 0.99, 150 bpm) yielded borderline score 0.349 (< 0.3736). Insufficient VF training exemplars in development (n=2 true VF) under-weighted irregular 180.7 bpm electrical-to-150 bpm mechanical divergence.",
        "safety_lesson": "Rare lethal arrhythmias (VF/VFL: 2/4 = 50% holdout sensitivity) cannot rely on statistical frequency priors from 2 training cases; original bedside alarms stay active unconditionally.",
    },
    "v221l": {
        "failure_group": "VT False Negative (Missed Genuine VT)",
        "hypothesis": "Regular narrow/preserved baseline-like QRS complexes in best-SQI window (112 ms, corr 0.96, 82.0 bpm) co-existed with rapid ABP (142.4 bpm, PP ratio 0.86), producing score 0.322 (< 0.3736). Electrical-mechanical discrepancy reflected VT paroxysm timing / R-wave undersensing rather than benign artifact.",
        "safety_lesson": "Rate disagreement or partial perfusion never excludes true VT — transient bursts or undersensed ventricular complexes can miss onset peak thresholds.",
    },
    "v815l": {
        "failure_group": "VT False Negative (Missed Genuine VT)",
        "hypothesis": "Near-threshold borderline RF score 0.365 (just 0.008 below 0.3736 threshold). Both wide QRS morphology shift (228 ms width, -0.25 morph corr) and 126.1 bpm ECG matched 124.0 bpm ABP, yet preserved ABP pulse pressure (ratio 1.21) pushed weighted RF trees barely below operating cutoff.",
        "safety_lesson": "Hemodynamically tolerated VT preserves pulsatile ABP/PLETH coupling; detectable pulse never rules out sustained VT.",
    },
}


def _clean(v: object, digits: int = 3) -> float | None:
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    f = float(v)
    return None if np.isnan(f) or np.isinf(f) else round(f, digits)


def _markers(sig_win: np.ndarray, ch_name: str, fs: float) -> list[float]:
    if not np.isfinite(sig_win).all():
        if float(np.mean(np.isfinite(sig_win))) < 0.90:
            return []
        i = np.arange(len(sig_win))
        m = np.isfinite(sig_win)
        sig_win = np.interp(i, i[m], sig_win[m])
    up = ch_name.upper()
    if up == "RESP":
        return []
    peaks = _detect_pulsatile_peaks(sig_win, fs) if up in ("PLETH", "ABP") else _detect_ecg_peaks(sig_win, fs)
    return [round(WINDOW_START_SEC + float(p) / fs, 3) for p in peaks]


def _normalize_rationale(raw_r: str) -> list[str]:
    out = []
    for p in raw_r.split(" | "):
        p = p.strip()
        if not p:
            continue
        p = p.replace("Calibrated model corroboration probability:", "Uncalibrated RF model score:")
        p = p.replace(
            "(operating threshold 0.374; score alone is not physiological proof).",
            "(dev-CV operating threshold 0.374; not calibrated probability or physiological proof).",
        )
        out.append(p)
    return out


def main() -> int:
    hold_df = pd.read_csv(REPORTS_DIR / "holdout_predictions.csv")
    hold_eval = json.loads((REPORTS_DIR / "holdout_evaluation.json").read_text(encoding="utf-8"))

    fn_df = hold_df[(hold_df["label"] == 1) & (hold_df["final_pred"] == 0)].copy()
    tac_fp_df = hold_df[(hold_df["label"] == 0) & (hold_df["alarm_type"] == "Tachycardia")].copy()

    fn_records = []
    export_ids = []
    for _, row in fn_df.iterrows():
        rid = str(row["record_id"])
        export_ids.append(rid)
        h = HYPOTHESES.get(rid, {"failure_group": "Holdout FN", "hypothesis": "", "safety_lesson": ""})
        fn_records.append(
            {
                "record_id": rid,
                "alarm_type": str(row["alarm_type"]),
                "historical_label": "True Alarm (Expert Adjudicated)",
                "model_status": str(row["final_status"]),
                "rf_score": _clean(row["final_prob"], 4),
                "threshold": 0.3736,
                "failure_group": h["failure_group"],
                "measurements": {
                    "ecg_leads": str(row["ecg_leads_present"]),
                    "best_ecg_sqi_10s": _clean(row["best_ecg_sqi_10s"], 3),
                    "best_ecg_rate_10s_bpm": _clean(row["best_ecg_rate_10s_bpm"], 1),
                    "best_ecg_rate_60s_bpm": _clean(row["best_ecg_rate_60s_bpm"], 1),
                    "best_ecg_qrs_width_15s_ms": _clean(row["best_ecg_qrs_width_15s_ms"], 1),
                    "best_ecg_morph_corr": _clean(row["best_ecg_morph_shift_onset_vs_base"], 3),
                    "best_ecg_vf_spectral_ratio_10s": _clean(row["best_ecg_vf_spectral_ratio_10s"], 3),
                    "best_pulsatile_source": None if pd.isna(row["best_pulsatile_source"]) else str(row["best_pulsatile_source"]),
                    "best_pulsatile_sqi_10s": _clean(row["best_pulsatile_sqi_10s"], 3),
                    "best_pulsatile_rate_10s_bpm": _clean(row["best_pulsatile_rate_10s_bpm"], 1),
                    "abp_pp_ratio_10v60": _clean(row["abp_pp_ratio_10v60"], 3),
                },
                "rationale": _normalize_rationale(str(row["final_rationale"])),
                "failure_hypothesis": h["hypothesis"],
                "safety_lesson": h["safety_lesson"],
            }
        )

    tac_records = []
    for i, (_, row) in enumerate(tac_fp_df.iterrows()):
        rid = str(row["record_id"])
        if i == 0:
            export_ids.append(rid)
        tac_records.append(
            {
                "record_id": rid,
                "historical_label": "False Alarm (Expert Adjudicated)",
                "model_status": str(row["final_status"]),
                "abstained": bool(row["abstained"]),
                "rf_score": _clean(row["final_prob"], 4),
                "best_ecg_sqi_10s": _clean(row["best_ecg_sqi_10s"], 3),
                "best_ecg_rate_10s_bpm": _clean(row["best_ecg_rate_10s_bpm"], 1),
                "best_ecg_max_17beat_30s_bpm": _clean(row["best_ecg_max_17beat_30s_bpm"], 1),
                "best_pulsatile_source": None if pd.isna(row["best_pulsatile_source"]) else str(row["best_pulsatile_source"]),
                "best_pulsatile_sqi_10s": _clean(row["best_pulsatile_sqi_10s"], 3),
                "best_pulsatile_rate_10s_bpm": _clean(row["best_pulsatile_rate_10s_bpm"], 1),
                "why_retained": (
                    "Abstained due to signal quality gate"
                    if bool(row["abstained"])
                    else "Only 4 false Tachycardia examples existed in development (*s), causing conservative high retention bias near threshold"
                ),
            }
        )

    # Ensure waveform JSONs exist for ALL 4 FNs + 1 Tachycardia FP case cleanly
    existing_index = json.loads((OUT_DATA_DIR / "cases_index.json").read_text(encoding="utf-8"))
    by_id = {c["record_id"]: c for c in existing_index}

    new_index_entries = []
    for rid in export_ids:
        case_file = CASES_DIR / f"{rid}.json"
        row = hold_df.loc[hold_df["record_id"] == rid].iloc[0]
        rec = wfdb.rdrecord(str(RAW_DIR / rid))
        fs = float(rec.fs)
        full_n = min(int(round(300.0 * fs)), int(rec.sig_len))
        sig_full = np.asarray(rec.p_signal[:full_n, :], dtype=float)
        assessments = compute_per_channel_assessments(sig_full, list(rec.sig_name), list(rec.units), fs)

        i0 = int(round(WINDOW_START_SEC * fs))
        i1 = min(int(round(WINDOW_END_SEC * fs)), full_n)
        sig_win = sig_full[i0:i1, :]
        channels_payload = []
        for idx, cname in enumerate(rec.sig_name):
            arr = sig_win[:, idx]
            up = cname.upper()
            channels_payload.append(
                {
                    "name": cname,
                    "unit": rec.units[idx] if idx < len(rec.units) else "unknown",
                    "role": "PLETH" if up == "PLETH" else "ABP" if up == "ABP" else "RESP" if up == "RESP" else "ECG",
                    "nan_samples": int(np.isnan(arr).sum()),
                    "total_samples": len(arr),
                    "markers_sec": _markers(arr.copy(), cname, fs),
                    "samples": [None if (np.isnan(v) or np.isinf(v)) else round(float(v), 4) for v in arr],
                }
            )
        ev = PhysiologicalEvidenceSummary(
            ecg_lead_count=int(row["ecg_lead_count"]),
            usable_pulsatile_10s_count=int(row["usable_pulsatile_10s_count"]),
            best_pulsatile_source=None if pd.isna(row["best_pulsatile_source"]) else str(row["best_pulsatile_source"]),
            ecg_pulsatile_rate_diff_10s_bpm=_clean(row["ecg_pulsatile_rate_diff_10s_bpm"], 1),
            ecg_rate_delta_10v60_bpm=_clean(row["best_ecg_rate_delta_10v60_bpm"], 1),
            best_ecg_min_5beat_30s_bpm=_clean(row["best_ecg_min_5beat_30s_bpm"], 1),
            best_ecg_max_17beat_30s_bpm=_clean(row["best_ecg_max_17beat_30s_bpm"], 1),
            best_ecg_max_pause_10s_sec=_clean(row["best_ecg_max_pause_10s_sec"], 2),
            best_ecg_vf_spectral_ratio_10s=_clean(row["best_ecg_vf_spectral_ratio_10s"], 3),
            abp_pp_ratio_10v60=_clean(row["abp_pp_ratio_10v60"], 3),
        )
        resp_final = VerificationResponse(
            record_id=rid,
            alarm_type=str(row["alarm_type"]),  # type: ignore[arg-type]
            status=str(row["final_status"]),  # type: ignore[arg-type]
            corroboration_score=round(float(row["final_prob"]), 4),
            channel_assessments=assessments,
            physiological_evidence=ev,
            rationale=_normalize_rationale(str(row["final_rationale"])),
            provenance=ModelProvenance(
                model_id="corcue-hybrid-rf-v1.2.0",
                protocol_version="1.0.0",
                feature_schema_version="1.2.0",
                samples_used=int(row["samples_used"]),
                duration_used_sec=float(row["duration_used_sec"]),
                pre_alarm_boundary_enforced=True,
                calibrated_threshold=0.3736,
            ),
            safety_notice=SAFETY_MANDATE_NOTICE,
            processing_warnings=["Failure Atlas holdout case (300.0s evaluated, zero post-alarm samples)."],
        ).to_dict()

        if rid not in by_id or not case_file.exists():
            cat_tag = "failure_atlas_fn" if int(row["label"]) == 1 else "failure_atlas_tachycardia_fp"
            case_doc = {
                "record_id": rid,
                "is_recorded_case": True,
                "split": "locked_holdout_demo",
                "replay_scope": "Locked holdout Failure Atlas case",
                "dataset_attribution": "PhysioNet/Computing in Cardiology Challenge 2015 v1.0.0 (DOI: 10.13026/c9fg-a467), Clifford et al., Open Data Commons Attribution License (ODC-By v1.0).",
                "demo_category": cat_tag,
                "alarm_type": str(row["alarm_type"]),
                "alarm_trigger_sec": 300.0,
                "ec13_onset_window_sec": [290.0, 300.0],
                "window_start_sec": WINDOW_START_SEC,
                "window_end_sec": float(i1) / fs,
                "fs": fs,
                "channels": channels_payload,
                "responses": {"corcue_hybrid_rf_v1_2_0": resp_final},
                "historical_adjudication": {
                    "label": int(row["label"]),
                    "label_text": "True Alarm (Expert Adjudicated)" if int(row["label"]) == 1 else "False Alarm (Expert Adjudicated)",
                },
            }
            case_file.write_text(json.dumps(case_doc), encoding="utf-8")
            new_index_entries.append(
                {
                    "record_id": rid,
                    "alarm_type": str(row["alarm_type"]),
                    "split": "locked_holdout_demo",
                    "demo_category": cat_tag,
                    "status_final": str(row["final_status"]),
                    "final_score": round(float(row["final_prob"]), 4),
                    "status_b1": str(row["final_status"]),
                    "status_rf": str(row["final_status"]),
                    "rf_score": round(float(row["final_prob"]), 4),
                    "channels": list(rec.sig_name),
                    "pleth_present": bool(row["pleth_present"]),
                    "abp_present": bool(row["abp_present"]),
                    "best_ecg_sqi_10s": _clean(row["best_ecg_sqi_10s"], 2),
                    "best_pulsatile_sqi_10s": _clean(row["best_pulsatile_sqi_10s"], 2),
                    "historical_label": int(row["label"]),
                }
            )

    if new_index_entries:
        merged = existing_index + new_index_entries
        (OUT_DATA_DIR / "cases_index.json").write_text(json.dumps(merged, indent=2), encoding="utf-8")

    atlas = {
        "model_id": hold_eval["model_metadata"]["model_id"],
        "threshold": hold_eval["model_metadata"]["frozen_threshold"],
        "holdout_sensitivity": hold_eval["final_model_holdout"]["sensitivity"],
        "target_retention": 0.99,
        "target_met": False,
        "total_missed_genuine_alarms": len(fn_records),
        "missed_genuine_alarms": fn_records,
        "tachycardia_zero_specificity_subset": {
            "episodes_total": int(hold_eval["per_alarm_type"]["Tachycardia"]["episodes"]),
            "false_alarms_count": len(tac_records),
            "true_negatives": int(hold_eval["per_alarm_type"]["Tachycardia"]["tn"]),
            "specificity": float(hold_eval["per_alarm_type"]["Tachycardia"]["specificity"]),
            "summary": "All 5 false Tachycardia alarms on holdout were conservatively retained (0.0% specificity): 4 abstained or fell above threshold because development contained only 4 false Tachycardia training episodes.",
            "cases": tac_records,
        },
        "vt_vf_limitations": [
            "VF sensitivity is 2/4 (50.0%): development split held only 2 true Ventricular_Flutter_Fib alarms.",
            "VT sensitivity is 42/44 (95.45%) and specificity 63/128 (49.22%): detectable pulse or high rate divergence never establishes a false ventricular alarm.",
            "Original bedside ICU alarms remain visible and unchanged at all times.",
        ],
    }
    (REPORTS_DIR / "failure_atlas.json").write_text(json.dumps(atlas, indent=2), encoding="utf-8")
    print(f"Failure Atlas written: {len(fn_records)} FNs, {len(tac_records)} false Tachycardia cases, added {len(new_index_entries)} interactive cases.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
