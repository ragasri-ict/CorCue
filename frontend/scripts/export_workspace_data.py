"""Read-only exporter generating frontend JSON fixtures from verified dev artifacts.

Strictly reads ONLY development ('s') records from data/manifests/dev_short_manifest.csv
and existing reports/ + protocol.json. Never modifies research files or accesses 'l' records.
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
PROTOCOL_PATH = ROOT / "protocol.json"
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
    """Select diverse recorded dev cases spanning all 5 alarms, 3 states, and missingness."""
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

    # Prioritize records we also verified in audit_waveforms or clear clinical examples
    for alarm in sorted(df["alarm_type"].unique()):
        sub_alarm = df[df["alarm_type"] == alarm]
        # 1 true corroborating, 1 false discordant, 1 insufficient if available, 1 missing ABP or NaN
        add_rows(sub_alarm[(sub_alarm["label"] == 1) & (sub_alarm["b1_state"] == "Corroborating evidence")], 2)
        add_rows(sub_alarm[(sub_alarm["label"] == 0) & (sub_alarm["b1_state"].str.startswith("Discordant"))], 2)
        add_rows(sub_alarm[sub_alarm["b1_state"].str.startswith("Insufficient")], 1)
        add_rows(sub_alarm[~sub_alarm["abp_present"]], 1)

    if len(chosen) < target_count:
        add_rows(df, target_count - len(chosen))

    return pd.DataFrame(chosen[:target_count]).reset_index(drop=True)


def _detect_markers_sec(sig_win: np.ndarray, ch_name: str, fs: float) -> list[float]:
    """Run read-only peak detection on finite segments in [240, 300]s for UI markers."""
    if not np.isfinite(sig_win).all():
        finite_frac = float(np.mean(np.isfinite(sig_win)))
        if finite_frac < 0.90:
            return []
        idx = np.arange(len(sig_win))
        mask = np.isfinite(sig_win)
        sig_win = np.interp(idx, idx[mask], sig_win[mask])
    upper = ch_name.upper()
    if upper == "RESP":
        return []
    if upper in ("PLETH", "ABP"):
        peaks = _detect_pulsatile_peaks(sig_win, fs)
    else:
        peaks = _detect_ecg_peaks(sig_win, fs)
    return [round(WINDOW_START_SEC + float(p) / fs, 3) for p in peaks]


def _build_contract_response(row: pd.Series, ch_names: list[str], units: list[str], model_mode: str) -> dict:
    """Construct a contract-compliant VerificationResponse from real dev predictions."""
    ecg_leads = [c for c, u in zip(ch_names, units) if c.upper() not in ("PLETH", "ABP", "RESP")]
    assessments: list[ChannelAssessment] = []

    # Best ECG metrics represent the primary ECG summary; individual leads list presence & units
    for idx, ch in enumerate(ch_names):
        upper = ch.upper()
        unit = units[idx] if idx < len(units) else None
        if upper == "PLETH":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch,
                    present=bool(row["pleth_present"]),
                    unit=unit,
                    sqi_10s=_clean_float(row["pleth_sqi_10s"], 3),
                    sqi_30s=_clean_float(row["pleth_sqi_30s"], 3),
                    rate_10s_bpm=_clean_float(row["pleth_rate_10s_bpm"], 1),
                    rate_30s_bpm=_clean_float(row["pleth_rate_30s_bpm"], 1),
                    rate_60s_bpm=_clean_float(row["pleth_rate_60s_bpm"], 1),
                    max_pause_10s_sec=_clean_float(row["pleth_max_pause_10s_sec"], 2),
                    flatline_frac_10s=_clean_float(row["pleth_flatline_10s"], 3),
                    clipping_frac_10s=_clean_float(row["pleth_clipping_10s"], 3),
                )
            )
        elif upper == "ABP":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch,
                    present=bool(row["abp_present"]),
                    unit=unit,
                    sqi_10s=_clean_float(row["abp_sqi_10s"], 3),
                    sqi_30s=_clean_float(row["abp_sqi_30s"], 3),
                    rate_10s_bpm=_clean_float(row["abp_rate_10s_bpm"], 1),
                    rate_30s_bpm=_clean_float(row["abp_rate_30s_bpm"], 1),
                    rate_60s_bpm=_clean_float(row["abp_rate_60s_bpm"], 1),
                    max_pause_10s_sec=_clean_float(row["abp_max_pause_10s_sec"], 2),
                    flatline_frac_10s=_clean_float(row["abp_flatline_10s"], 3),
                    clipping_frac_10s=_clean_float(row["abp_clipping_10s"], 3),
                    abp_systolic_10s_mmhg=_clean_float(row["abp_systolic_10s_mmhg"], 1),
                    abp_pulse_pressure_10s_mmhg=_clean_float(row["abp_pulse_pressure_10s_mmhg"], 1),
                )
            )
        elif upper != "RESP":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch,
                    present=True,
                    unit=unit,
                    sqi_10s=_clean_float(row["best_ecg_sqi_10s"], 3),
                    sqi_30s=_clean_float(row["best_ecg_sqi_30s"], 3),
                    rate_10s_bpm=_clean_float(row["best_ecg_rate_10s_bpm"], 1),
                    rate_30s_bpm=_clean_float(row["best_ecg_rate_30s_bpm"], 1),
                    rate_60s_bpm=_clean_float(row["best_ecg_rate_60s_bpm"], 1),
                    max_pause_10s_sec=_clean_float(row["best_ecg_max_pause_10s_sec"], 2),
                    flatline_frac_10s=_clean_float(row["best_ecg_flatline_10s"], 3),
                    clipping_frac_10s=_clean_float(row["best_ecg_clipping_10s"], 3),
                )
            )

    # Explicitly represent absent PLETH or ABP channels per contract
    if not bool(row["pleth_present"]):
        assessments.append(
            ChannelAssessment(
                channel_name="PLETH",
                present=False,
                unit=None,
                sqi_10s=None,
                sqi_30s=None,
                rate_10s_bpm=None,
                rate_30s_bpm=None,
                rate_60s_bpm=None,
                max_pause_10s_sec=None,
                flatline_frac_10s=None,
                clipping_frac_10s=None,
            )
        )
    if not bool(row["abp_present"]):
        assessments.append(
            ChannelAssessment(
                channel_name="ABP",
                present=False,
                unit=None,
                sqi_10s=None,
                sqi_30s=None,
                rate_10s_bpm=None,
                rate_30s_bpm=None,
                rate_60s_bpm=None,
                max_pause_10s_sec=None,
                flatline_frac_10s=None,
                clipping_frac_10s=None,
                abp_systolic_10s_mmhg=None,
                abp_pulse_pressure_10s_mmhg=None,
            )
        )

    evidence = PhysiologicalEvidenceSummary(
        ecg_lead_count=len(ecg_leads),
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

    rationale = [str(row["b1_rationale"])]
    if evidence.ecg_pulsatile_rate_diff_10s_bpm is not None:
        rationale.append(
            f"10s ECG vs {evidence.best_pulsatile_source or 'pulsatile'} rate difference: "
            f"{evidence.ecg_pulsatile_rate_diff_10s_bpm:.1f} bpm (disagreement alone never dismisses an alarm)."
        )
    if not bool(row["abp_present"]):
        rationale.append("Arterial blood pressure (ABP) channel was not recorded in this file.")
    elif _clean_float(row["abp_sqi_10s"]) == 0.0:
        rationale.append("ABP channel present in header but unusable/disconnected (NaN/flatline) in 10s window.")
    if not bool(row["pleth_present"]):
        rationale.append("Photoplethysmogram (PLETH) channel was not recorded in this file.")

    if model_mode == "baseline_4_rf_cv":
        rf_p = float(row["rf_oof_proba"])
        tau = 0.345
        if int(row["usable_pulsatile_10s_count"]) == 0 and (_clean_float(row["best_ecg_sqi_10s"]) or 0.0) < 0.35:
            status = "Insufficient evidence — manual review"
        elif rf_p >= tau:
            status = "Corroborating evidence"
        else:
            status = "Discordant evidence — manual review"
        score = round(rf_p, 4)
        cal_tau = tau
    else:
        status = str(row["b1_state"])
        score = None
        cal_tau = None

    warnings = []
    if not bool(row["abp_present"]) or not bool(row["pleth_present"]):
        warnings.append("Partial pulsatile channel coverage; missing channels represented explicitly as null.")

    resp = VerificationResponse(
        record_id=str(row["record_id"]),
        alarm_type=str(row["alarm_type"]),  # type: ignore[arg-type]
        status=status,  # type: ignore[arg-type]
        corroboration_score=score,
        channel_assessments=assessments,
        physiological_evidence=evidence,
        rationale=rationale,
        provenance=ModelProvenance(
            model_id=model_mode,
            protocol_version="1.0.0",
            feature_schema_version="1.1.0",
            samples_used=int(row["samples_used"]),
            duration_used_sec=float(row["duration_used_sec"]),
            pre_alarm_boundary_enforced=True,
            calibrated_threshold=cal_tau,
        ),
        safety_notice=SAFETY_MANDATE_NOTICE,
        processing_warnings=warnings,
    )
    return resp.to_dict()


def main() -> int:
    pred_csv = REPORTS_DIR / "dev_baseline_predictions.csv"
    df = pd.read_csv(pred_csv)
    assert (df["record_id"].str.endswith("s")).all(), "Only dev 's' records may be exported!"

    selected = _select_cases(df, target_count=28)
    CASES_DIR.mkdir(parents=True, exist_ok=True)

    index_items = []
    for _, row in selected.iterrows():
        rec_id = str(row["record_id"])
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)
        i0 = int(round(WINDOW_START_SEC * fs))
        i1 = min(int(round(WINDOW_END_SEC * fs)), int(rec.sig_len))
        sig_win = rec.p_signal[i0:i1, :]

        channels_payload = []
        for idx, ch_name in enumerate(rec.sig_name):
            arr = sig_win[:, idx]
            nan_count = int(np.isnan(arr).sum())
            samples_list = [
                None if (np.isnan(v) or np.isinf(v)) else round(float(v), 4)
                for v in arr
            ]
            markers_sec = _detect_markers_sec(arr.copy(), ch_name, fs)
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
                    "nan_samples": nan_count,
                    "total_samples": len(arr),
                    "markers_sec": markers_sec,
                    "samples": samples_list,
                }
            )

        resp_b1 = _build_contract_response(row, list(rec.sig_name), list(rec.units), "baseline_1_rule")
        resp_rf = _build_contract_response(row, list(rec.sig_name), list(rec.units), "baseline_4_rf_cv")

        case_doc = {
            "record_id": rec_id,
            "is_recorded_case": True,
            "split": "development_short",
            "alarm_type": str(row["alarm_type"]),
            "alarm_trigger_sec": 300.0,
            "ec13_onset_window_sec": [290.0, 300.0],
            "window_start_sec": WINDOW_START_SEC,
            "window_end_sec": float(i1) / fs,
            "fs": fs,
            "channels": channels_payload,
            "responses": {
                "baseline_1_rule": resp_b1,
                "baseline_4_rf_cv": resp_rf,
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
                "alarm_type": str(row["alarm_type"]),
                "status_b1": resp_b1["status"],
                "status_rf": resp_rf["status"],
                "rf_score": resp_rf["corroboration_score"],
                "channels": list(rec.sig_name),
                "pleth_present": bool(row["pleth_present"]),
                "abp_present": bool(row["abp_present"]),
                "best_ecg_sqi_10s": _clean_float(row["best_ecg_sqi_10s"], 2),
                "best_pulsatile_sqi_10s": _clean_float(row["best_pulsatile_sqi_10s"], 2),
                "historical_label": int(row["label"]),
            }
        )

    (OUT_DATA_DIR / "cases_index.json").write_text(json.dumps(index_items, indent=2), encoding="utf-8")

    # Build static Evidence Lab fallback bundle directly from frozen artifacts
    protocol = json.loads(PROTOCOL_PATH.read_text(encoding="utf-8"))
    audit_summary = json.loads((REPORTS_DIR / "dataset_audit_summary.json").read_text(encoding="utf-8"))
    dev_baselines = json.loads((REPORTS_DIR / "dev_baselines_summary.json").read_text(encoding="utf-8"))
    holdout_path = REPORTS_DIR / "holdout_evaluation.json"
    holdout_results = json.loads(holdout_path.read_text(encoding="utf-8")) if holdout_path.exists() else None

    evidence_lab = {
        "protocol": protocol,
        "dataset_audit": audit_summary,
        "dev_baselines": dev_baselines,
        "holdout_results": holdout_results,
    }
    (OUT_DATA_DIR / "evidence_lab.json").write_text(json.dumps(evidence_lab, indent=2), encoding="utf-8")
    print(f"Exported {len(index_items)} dev cases + evidence_lab.json to {OUT_DATA_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
