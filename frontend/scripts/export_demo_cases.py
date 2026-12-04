"""Export the 4 post-evaluation selected demonstration cases (A, B, C, D) for UI playback.

Strictly read-only; reads reports/selected_demonstration_cases.json and
reports/holdout_predictions.csv AFTER locked evaluation is complete.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd
import wfdb

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from corcue.contract import (
    ChannelAssessment,
    ModelProvenance,
    PhysiologicalEvidenceSummary,
    SAFETY_MANDATE_NOTICE,
    VerificationResponse,
)
from corcue.signals import _detect_ecg_peaks, _detect_pulsatile_peaks

RAW_DIR = ROOT / "data" / "raw" / "training"
REPORTS_DIR = ROOT / "reports"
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
    demos = json.loads((REPORTS_DIR / "selected_demonstration_cases.json").read_text(encoding="utf-8"))["examples"]
    hold_df = pd.read_csv(REPORTS_DIR / "holdout_predictions.csv")
    existing_index = json.loads((OUT_DATA_DIR / "cases_index.json").read_text(encoding="utf-8"))
    by_id = {item["record_id"]: item for item in existing_index}

    demo_items = []
    for ex in demos:
        rec_id = ex["record_id"]
        row = hold_df.loc[hold_df["record_id"] == rec_id].iloc[0]
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)
        i0 = int(round(WINDOW_START_SEC * fs))
        i1 = min(int(round(WINDOW_END_SEC * fs)), int(round(300.0 * fs)), int(rec.sig_len))
        sig_win = rec.p_signal[i0:i1, :]

        channels_payload = []
        assessments: list[ChannelAssessment] = []
        for idx, ch_name in enumerate(rec.sig_name):
            arr = sig_win[:, idx]
            unit = rec.units[idx] if idx < len(rec.units) else "unknown"
            upper = ch_name.upper()
            channels_payload.append(
                {
                    "name": ch_name,
                    "unit": unit,
                    "role": "PLETH" if upper == "PLETH" else "ABP" if upper == "ABP" else "RESP" if upper == "RESP" else "ECG",
                    "nan_samples": int(np.isnan(arr).sum()),
                    "total_samples": len(arr),
                    "markers_sec": _detect_markers_sec(arr.copy(), ch_name, fs),
                    "samples": [None if (np.isnan(v) or np.isinf(v)) else round(float(v), 4) for v in arr],
                }
            )
            if upper == "PLETH":
                assessments.append(
                    ChannelAssessment(
                        ch_name, bool(row["pleth_present"]), unit,
                        _clean_float(row["pleth_sqi_10s"]), _clean_float(row["pleth_sqi_30s"]),
                        _clean_float(row["pleth_rate_10s_bpm"], 1), _clean_float(row["pleth_rate_30s_bpm"], 1),
                        _clean_float(row["pleth_rate_60s_bpm"], 1), _clean_float(row["pleth_max_pause_10s_sec"], 2),
                        _clean_float(row["pleth_flatline_10s"]), _clean_float(row["pleth_clipping_10s"]),
                    )
                )
            elif upper == "ABP":
                assessments.append(
                    ChannelAssessment(
                        ch_name, bool(row["abp_present"]), unit,
                        _clean_float(row["abp_sqi_10s"]), _clean_float(row["abp_sqi_30s"]),
                        _clean_float(row["abp_rate_10s_bpm"], 1), _clean_float(row["abp_rate_30s_bpm"], 1),
                        _clean_float(row["abp_rate_60s_bpm"], 1), _clean_float(row["abp_max_pause_10s_sec"], 2),
                        _clean_float(row["abp_flatline_10s"]), _clean_float(row["abp_clipping_10s"]),
                        _clean_float(row["abp_systolic_10s_mmhg"], 1), _clean_float(row["abp_pulse_pressure_10s_mmhg"], 1),
                    )
                )
            elif upper != "RESP":
                assessments.append(
                    ChannelAssessment(
                        ch_name, True, unit,
                        _clean_float(row["best_ecg_sqi_10s"]), _clean_float(row["best_ecg_sqi_30s"]),
                        _clean_float(row["best_ecg_rate_10s_bpm"], 1), _clean_float(row["best_ecg_rate_30s_bpm"], 1),
                        _clean_float(row["best_ecg_rate_60s_bpm"], 1), _clean_float(row["best_ecg_max_pause_10s_sec"], 2),
                        _clean_float(row["best_ecg_flatline_10s"]), _clean_float(row["best_ecg_clipping_10s"]),
                    )
                )

        if not bool(row["pleth_present"]):
            assessments.append(ChannelAssessment("PLETH", False, None, None, None, None, None, None, None, None, None))
        if not bool(row["abp_present"]):
            assessments.append(ChannelAssessment("ABP", False, None, None, None, None, None, None, None, None, None, None, None))

        ev = PhysiologicalEvidenceSummary(
            ecg_lead_count=int(row["ecg_lead_count"]),
            usable_pulsatile_10s_count=int(row["usable_pulsatile_10s_count"]),
            best_pulsatile_source=None if pd.isna(row["best_pulsatile_source"]) else str(row["best_pulsatile_source"]),
            ecg_pulsatile_rate_diff_10s_bpm=_clean_float(row["ecg_pulsatile_rate_diff_10s_bpm"], 1),
            ecg_rate_delta_10v60_bpm=_clean_float(row["best_ecg_rate_delta_10v60_bpm"], 1),
            best_ecg_min_5beat_30s_bpm=_clean_float(row["best_ecg_min_5beat_30s_bpm"], 1),
            best_ecg_max_17beat_30s_bpm=_clean_float(row["best_ecg_max_17beat_30s_bpm"], 1),
            best_ecg_max_pause_10s_sec=_clean_float(row["best_ecg_max_pause_10s_sec"], 2),
            best_ecg_vf_spectral_ratio_10s=_clean_float(row["best_ecg_vf_spectral_ratio_10s"], 3),
            abp_pp_ratio_10v60=_clean_float(row["abp_pp_ratio_10v60"], 3),
        )

        resp_final = VerificationResponse(
            record_id=rec_id,
            alarm_type=str(row["alarm_type"]),  # type: ignore[arg-type]
            status=str(row["final_status"]),  # type: ignore[arg-type]
            corroboration_score=round(float(row["final_prob"]), 4),
            channel_assessments=assessments,
            physiological_evidence=ev,
            rationale=str(row["final_rationale"]).split(" | "),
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
            processing_warnings=["Selected post-evaluation demonstration example; not a representative estimate."],
        ).to_dict()

        case_doc = {
            "record_id": rec_id,
            "is_recorded_case": True,
            "split": f"demo_selected ({ex['demo_category']})",
            "alarm_type": str(row["alarm_type"]),
            "alarm_trigger_sec": 300.0,
            "ec13_onset_window_sec": [290.0, 300.0],
            "window_start_sec": WINDOW_START_SEC,
            "window_end_sec": float(i1) / fs,
            "fs": fs,
            "channels": channels_payload,
            "responses": {
                "baseline_1_rule": resp_final,
                "baseline_4_rf_cv": resp_final,
            },
            "historical_adjudication": {
                "label": int(row["label"]),
                "label_text": "True Alarm (Expert Adjudicated)" if int(row["label"]) == 1 else "False Alarm (Expert Adjudicated)",
            },
        }
        (CASES_DIR / f"{rec_id}.json").write_text(json.dumps(case_doc), encoding="utf-8")

        item = {
            "record_id": rec_id,
            "alarm_type": str(row["alarm_type"]),
            "status_b1": str(row["final_status"]),
            "status_rf": str(row["final_status"]),
            "rf_score": round(float(row["final_prob"]), 4),
            "channels": list(rec.sig_name),
            "pleth_present": bool(row["pleth_present"]),
            "abp_present": bool(row["abp_present"]),
            "best_ecg_sqi_10s": _clean_float(row["best_ecg_sqi_10s"], 2),
            "best_pulsatile_sqi_10s": _clean_float(row["best_pulsatile_sqi_10s"], 2),
            "historical_label": int(row["label"]),
        }
        if rec_id not in by_id:
            demo_items.append(item)

    merged = demo_items + existing_index
    (OUT_DATA_DIR / "cases_index.json").write_text(json.dumps(merged, indent=2), encoding="utf-8")
    print(f"Exported {len(demo_items)} post-evaluation demonstration cases (total queue: {len(merged)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
