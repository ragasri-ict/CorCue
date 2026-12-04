"""Export missing Challenge CorCue holdout episodes (v133l, b659l, a161l) to static cases/.

Ensures every Challenge CorCue episode resolves both 'Inspect <id> Full 60s ->'
in Investigation Workspace and 'Export Passport' without 404 errors.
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

from corcue.contract import (  # noqa: E402
    ModelProvenance,
    PhysiologicalEvidenceSummary,
    SAFETY_MANDATE_NOTICE,
    VerificationResponse,
)
from corcue.display_metrics import compute_per_channel_assessments  # noqa: E402
from scripts.build_failure_atlas import _clean, _markers, _normalize_rationale  # noqa: E402

RAW_DIR = ROOT / "data" / "raw" / "training"
REPORTS_DIR = ROOT / "reports"
OUT_DATA_DIR = ROOT / "frontend" / "public" / "data"
CASES_DIR = OUT_DATA_DIR / "cases"
WINDOW_START_SEC = 240.0
WINDOW_END_SEC = 300.0


def main() -> int:
    hold_df = pd.read_csv(REPORTS_DIR / "holdout_predictions.csv")
    idx_path = OUT_DATA_DIR / "cases_index.json"
    existing_index = json.loads(idx_path.read_text(encoding="utf-8"))
    by_id = {c["record_id"]: c for c in existing_index}

    target_ids = ("v133l", "b659l", "a161l")
    added = []
    for rid in target_ids:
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
            processing_warnings=["Challenge CorCue holdout showcase episode (300.0s evaluated, zero post-alarm samples)."],
        ).to_dict()

        case_doc = {
            "record_id": rid,
            "is_recorded_case": True,
            "split": "locked_holdout_demo",
            "replay_scope": "Locked holdout Challenge CorCue showcase",
            "dataset_attribution": "PhysioNet/Computing in Cardiology Challenge 2015 v1.0.0 (DOI: 10.13026/c9fg-a467), Clifford et al., Open Data Commons Attribution License (ODC-By v1.0).",
            "demo_category": "challenge_corcue_showcase",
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
        if rid not in by_id:
            entry = {
                "record_id": rid,
                "alarm_type": str(row["alarm_type"]),
                "split": "locked_holdout_demo",
                "demo_category": "challenge_corcue_showcase",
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
            existing_index.append(entry)
            by_id[rid] = entry
        added.append(rid)

    idx_path.write_text(json.dumps(existing_index, indent=2), encoding="utf-8")
    print(f"Exported Challenge CorCue cases: {added} | Total cases_index: {len(existing_index)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
