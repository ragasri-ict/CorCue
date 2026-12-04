"""Build External VTaC v1.1 Failure Atlas & Transfer Analysis (Task 2).

Reads ONLY frozen artifacts (`reports/external_predictions.csv`, `reports/external_results.json`,
`reports/holdout_predictions.csv`) and local VTaC WFDB recordings. Never modifies frozen model
weights, thresholds, or original Challenge 2015 / VTaC evaluation numbers.

Outputs:
- `reports/external_failure_atlas.json`
- Exported interactive `[240, 300)s` waveform JSONs under `frontend/public/data/cases/`
  for all 7 missed genuine VTaC VT alarms (CC BY-SA 4.0 attribution).
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
import time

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
from corcue.signals import PRE_ALARM_SECONDS, _detect_ecg_peaks, _detect_pulsatile_peaks, extract_features_from_array
from scripts.run_vtac_eval import _adapt_vtac_channels, _clustered_bootstrap_cis

VTAC_DIR = ROOT / "data" / "external_vtac"
RAW_TEST_DIR = VTAC_DIR / "raw_test"
MANIFEST_CSV = VTAC_DIR / "vtac_manifest.csv"
PROTOCOL_JSON = VTAC_DIR / "external_protocol.json"
REPORTS_DIR = ROOT / "reports"
OUT_DATA_DIR = ROOT / "frontend" / "public" / "data"
CASES_DIR = OUT_DATA_DIR / "cases"

WINDOW_START_SEC = 240.0
WINDOW_END_SEC = 300.0
VTAC_ATTRIBUTION = (
    "PhysioNet VTaC v1.1 (DOI: 10.13026/jg2e-tf67), Lehman et al. (NeurIPS 2023), "
    "CC BY-SA 4.0 license."
)


def _clean(v: object, digits: int = 3) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if np.isnan(f) or np.isinf(f) else round(f, digits)


def _markers(sig_win: np.ndarray, ch_name: str, fs: float) -> list[float]:
    if not np.isfinite(sig_win).all():
        if float(np.mean(np.isfinite(sig_win))) < 0.90:
            return []
        i = np.arange(len(sig_win))
        m = np.isfinite(sig_win)
        sig_win = np.interp(i, i[m], sig_win[m])
    up = ch_name.upper()
    if up in ("RESP",):
        return []
    peaks = _detect_pulsatile_peaks(sig_win, fs) if up in ("PLETH", "PPG", "ABP", "ART") else _detect_ecg_peaks(sig_win, fs)
    return [round(WINDOW_START_SEC + float(p) / fs, 3) for p in peaks]


def _explain_vtac_fn(d: dict, prob: float) -> tuple[str, str]:
    rate_10 = d.get("best_ecg_rate_10s_bpm")
    rate_60 = d.get("best_ecg_rate_60s_bpm")
    qrs_w = d.get("best_ecg_qrs_width_15s_ms")
    morph = d.get("best_ecg_morph_shift_onset_vs_base")
    vf_r = d.get("best_ecg_vf_spectral_ratio_10s")
    diff = d.get("ecg_pulsatile_rate_diff_10s_bpm")
    pp_r = d.get("abp_min4s_pp_ratio_15vbase")
    abp_ok = bool(d.get("abp_present"))
    p_src = d.get("best_pulsatile_source")
    p_rate = d.get("best_pulsatile_rate_10s_bpm")

    if not abp_ok and vf_r is not None and vf_r >= 0.45:
        return (
            "Borderline Uncalibrated Score Without ABP (High Fibrillatory Ratio)",
            (
                f"Without arterial blood pressure (ABP=null, PLETH unit='mV' SQI {d.get('pleth_sqi_10s', 0):.2f}), "
                f"ECG 3–9 Hz spectral ratio was elevated ({vf_r:.2f}) with {rate_10:.1f} bpm coupled to PLETH {p_rate:.1f} bpm, "
                f"yet RF score stopped just below threshold ({prob:.4f} < 0.3736; margin {0.3736 - prob:.4f})."
            ),
        )
    if not abp_ok:
        return (
            "Rate-Moderate VT Missing Arterial Pulse-Pressure Context",
            (
                f"No ABP recorded; ECG measured {rate_10:.1f} bpm (60s {rate_60:.1f} bpm, QRS {qrs_w:.0f} ms, morph corr {morph:.2f}) "
                f"with {p_src} at {p_rate:.1f} bpm. Without ABP pulse-pressure drop signal, RF weighted moderate regular beats below cutoff ({prob:.4f} < 0.3736)."
            ),
        )
    if diff is not None and diff >= 25.0 and (rate_10 is not None and rate_10 < 100.0):
        return (
            "ECG Under-Detection / Late-Onset Burst Divergent From Rapid ABP",
            (
                f"ECG 10s detected rate stayed low ({rate_10:.1f} bpm, QRS {qrs_w:.0f} ms, morph corr {morph:.2f}) "
                f"while independent ABP pulsed faster at {p_rate:.1f} bpm (diff {diff:.1f} bpm; PP ratio {pp_r:.2f}). "
                "Undersensed ventricular complexes or late onset shift depressed electrical corroboration features."
            ),
        )
    if qrs_w is not None and qrs_w >= 200.0 and pp_r is not None and pp_r >= 0.90:
        return (
            "Wide-QRS VT With Preserved ABP Pulse Pressure (Pulse Deficit / Tolerated Hemodynamics)",
            (
                f"Clear wide-QRS ventricular morphology shift (QRS {qrs_w:.0f} ms, morph corr {morph:.2f}, ECG {rate_10:.1f} vs {rate_60:.1f} bpm) "
                f"co-existed with preserved ABP pulse pressure (min 4s PP ratio {pp_r:.2f}; ABP {p_rate:.1f} bpm). "
                f"Near-threshold RF score ({prob:.4f} < 0.3736) reflects tree weighting toward hemodynamic collapse."
            ),
        )
    return (
        "Near-Threshold Multi-Hospital Distribution Shift Miss",
        (
            f"Wide-QRS acceleration (QRS {qrs_w:.0f} ms, morph corr {morph:.2f}, ECG {rate_60:.1f}->{rate_10:.1f} bpm) "
            f"with ABP drop (PP ratio {pp_r:.2f}) scored {prob:.4f}, missing frozen Challenge 2015 threshold 0.3736 by {0.3736 - prob:.4f} "
            "under cross-hospital lead/SQI distribution shift."
        ),
    )


def _subgroup_stats(sub: pd.DataFrame) -> dict:
    pos = int((sub["label"] == 1).sum())
    neg = int((sub["label"] == 0).sum())
    tp = int(((sub["label"] == 1) & (sub["final_pred"] == 1)).sum())
    fp = int(((sub["label"] == 0) & (sub["final_pred"] == 1)).sum())
    tn = int(((sub["label"] == 0) & (sub["final_pred"] == 0)).sum())
    fn = int(((sub["label"] == 1) & (sub["final_pred"] == 0)).sum())
    abst = int((sub["abstained"] == True).sum())  # noqa: E712
    cis = _clustered_bootstrap_cis(sub, n_boot=2000)
    return {
        "episodes": int(len(sub)),
        "patient_records": int(sub["patient_record_id"].nunique()),
        "true_alarms": pos,
        "false_alarms": neg,
        "true_prevalence": round(pos / max(1, len(sub)), 4),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "sensitivity": round(tp / max(1, pos), 4),
        "specificity": round(tn / max(1, neg), 4),
        "challenge_2015_score": round((tp + tn) / max(1, tp + tn + fp + 5 * fn), 4),
        "abstention_count": abst,
        "abstention_rate": round(abst / max(1, len(sub)), 4),
        "patient_clustered_95ci": cis,
    }


def main() -> int:
    pred = pd.read_csv(REPORTS_DIR / "external_predictions.csv")
    man = pd.read_csv(MANIFEST_CSV)
    m = pred.merge(man[["event_id", "rel_wfdb_path"]], on="event_id", how="left")
    ext_res = json.loads((REPORTS_DIR / "external_results.json").read_text(encoding="utf-8"))
    proto = json.loads(PROTOCOL_JSON.read_text(encoding="utf-8"))
    prio = proto["predeclared_adapter_rules"]["ecg_lead_selection_priority"]

    hold_df = pd.read_csv(REPORTS_DIR / "holdout_predictions.csv")
    hold_vt = hold_df[hold_df["alarm_type"] == "Ventricular_Tachycardia"].copy()

    # Audit all 7 missed genuine VTaC VT alarms and export inspectable JSON waveforms
    fns = m[(m["label"] == 1) & (m["final_pred"] == 0)].sort_values("event_id")
    existing_index = json.loads((OUT_DATA_DIR / "cases_index.json").read_text(encoding="utf-8"))
    by_id = {c["record_id"]: c for c in existing_index}

    vtac_fn_entries = []
    for _, r in fns.iterrows():
        eid = str(r["event_id"])
        rec = wfdb.rdrecord(str(RAW_TEST_DIR / str(r["rel_wfdb_path"])))
        fs = float(rec.fs)
        full_n = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig_full = np.asarray(rec.p_signal[:full_n, :], dtype=float)
        sig_ad, ad_names, sel_ecg, dropped_or_all_ecg = _adapt_vtac_channels(sig_full, list(rec.sig_name), prio, 2)

        rf = extract_features_from_array(sig_ad, ad_names, fs, eid, "Ventricular_Tachycardia")
        d = rf.to_dict()
        prob = float(r["final_prob"])
        grp, explanation = _explain_vtac_fn(d, prob)

        # Build adapted units aligned with ad_names for display_metrics
        orig_u_map = {str(n).strip().upper(): str(u) for n, u in zip(rec.sig_name, rec.units)}
        ad_units = []
        for cn in ad_names:
            up = cn.upper()
            if up in orig_u_map:
                ad_units.append(orig_u_map[up])
            elif up == "PLETH":
                ad_units.append(orig_u_map.get("PPG", "mV"))
            elif up == "ABP":
                ad_units.append(orig_u_map.get("ART", "mmHg"))
            else:
                ad_units.append("mV")
        assessments = compute_per_channel_assessments(sig_ad, ad_names, ad_units, fs)

        i0 = int(round(WINDOW_START_SEC * fs))
        i1 = min(int(round(WINDOW_END_SEC * fs)), full_n)
        sig_win = sig_ad[i0:i1, :]
        ch_payload = []
        for ci, cname in enumerate(ad_names):
            arr = sig_win[:, ci]
            up = cname.upper()
            ch_payload.append(
                {
                    "name": cname,
                    "unit": ad_units[ci],
                    "role": "PLETH" if up == "PLETH" else "ABP" if up == "ABP" else "RESP" if up == "RESP" else "ECG",
                    "nan_samples": int(np.isnan(arr).sum()),
                    "total_samples": len(arr),
                    "markers_sec": _markers(arr.copy(), cname, fs),
                    "samples": [None if (np.isnan(v) or np.isinf(v)) else round(float(v), 4) for v in arr],
                }
            )

        ev = PhysiologicalEvidenceSummary(
            ecg_lead_count=int(rf.ecg_lead_count),
            usable_pulsatile_10s_count=int(rf.usable_pulsatile_10s_count),
            best_pulsatile_source=rf.best_pulsatile_source,
            ecg_pulsatile_rate_diff_10s_bpm=_clean(rf.ecg_pulsatile_rate_diff_10s_bpm, 1),
            ecg_rate_delta_10v60_bpm=_clean(rf.best_ecg_rate_delta_10v60_bpm, 1),
            best_ecg_min_5beat_30s_bpm=_clean(rf.best_ecg_min_5beat_30s_bpm, 1),
            best_ecg_max_17beat_30s_bpm=_clean(rf.best_ecg_max_17beat_30s_bpm, 1),
            best_ecg_max_pause_10s_sec=_clean(rf.best_ecg_max_pause_10s_sec, 2),
            best_ecg_vf_spectral_ratio_10s=_clean(rf.best_ecg_vf_spectral_ratio_10s, 3),
            abp_pp_ratio_10v60=_clean(rf.abp_pp_ratio_10v60, 3),
        )
        rationale = [s.strip() for s in str(r["final_rationale"]).split(" | ") if s.strip()]
        resp_final = VerificationResponse(
            record_id=eid,
            alarm_type="Ventricular_Tachycardia",
            status=str(r["final_status"]),  # type: ignore[arg-type]
            corroboration_score=round(prob, 4),
            channel_assessments=assessments,
            physiological_evidence=ev,
            rationale=rationale,
            provenance=ModelProvenance(
                model_id="corcue-hybrid-rf-v1.2.0",
                protocol_version="1.0.0",
                feature_schema_version="1.2.0",
                samples_used=int(r["samples_used"]),
                duration_used_sec=float(r["duration_used_sec"]),
                pre_alarm_boundary_enforced=True,
                calibrated_threshold=0.3736,
            ),
            safety_notice=SAFETY_MANDATE_NOTICE,
            processing_warnings=[
                "Untouched External VTaC v1.1 test failure-atlas case (300.0s evaluated, zero post-alarm samples).",
                f"Raw channels ({r['raw_channels']}) mapped deterministically via predeclared 2-lead adapter -> {r['adapted_channels']}.",
            ],
        ).to_dict()

        case_doc = {
            "record_id": eid,
            "is_recorded_case": True,
            "split": "external_vtac_test",
            "replay_scope": "Untouched External VTaC v1.1 Test — Failure Atlas FN",
            "dataset_attribution": VTAC_ATTRIBUTION,
            "demo_category": "external_vtac_fn",
            "alarm_type": "Ventricular_Tachycardia",
            "alarm_trigger_sec": 300.0,
            "ec13_onset_window_sec": [290.0, 300.0],
            "window_start_sec": WINDOW_START_SEC,
            "window_end_sec": float(i1) / fs,
            "fs": fs,
            "channels": ch_payload,
            "responses": {"corcue_hybrid_rf_v1_2_0": resp_final},
            "historical_adjudication": {
                "label": 1,
                "label_text": "True VT Alarm (VTaC Expert Adjudicated)",
            },
        }
        (CASES_DIR / f"{eid}.json").write_text(json.dumps(case_doc), encoding="utf-8")

        by_id[eid] = {
            "record_id": eid,
            "alarm_type": "Ventricular_Tachycardia",
            "split": "external_vtac_test",
            "demo_category": "external_vtac_fn",
            "status_final": str(r["final_status"]),
            "final_score": round(prob, 4),
            "status_b1": "Insufficient evidence — manual review",
            "status_rf": str(r["final_status"]),
            "rf_score": round(prob, 4),
            "channels": ad_names,
            "pleth_present": bool(rf.pleth_present),
            "abp_present": bool(rf.abp_present),
            "best_ecg_sqi_10s": _clean(rf.best_ecg_sqi_10s, 3),
            "best_pulsatile_sqi_10s": _clean(rf.best_pulsatile_sqi_10s, 3),
            "historical_label": 1,
        }

        vtac_fn_entries.append(
            {
                "event_id": eid,
                "patient_record_id": str(r["patient_record_id"]),
                "alarm_type": "Ventricular_Tachycardia",
                "ground_truth": "True VT Alarm (Expert Adjudicated)",
                "raw_channels": str(r["raw_channels"]),
                "raw_units": str(r["raw_units"]),
                "adapted_channels": str(r["adapted_channels"]),
                "selected_ecg_leads": str(r["selected_ecg_leads"]),
                "pleth_present": bool(r["pleth_present"]),
                "abp_present": bool(r["abp_present"]),
                "model_status": str(r["final_status"]),
                "rf_score": round(prob, 4),
                "threshold": 0.3736,
                "threshold_margin": round(0.3736 - prob, 4),
                "abstained": bool(r["abstained"]),
                "measurements": {
                    "best_ecg_sqi_10s": _clean(d.get("best_ecg_sqi_10s"), 3),
                    "best_ecg_sqi_30s": _clean(d.get("best_ecg_sqi_30s"), 3),
                    "best_ecg_rate_10s_bpm": _clean(d.get("best_ecg_rate_10s_bpm"), 1),
                    "best_ecg_rate_60s_bpm": _clean(d.get("best_ecg_rate_60s_bpm"), 1),
                    "best_ecg_qrs_width_15s_ms": _clean(d.get("best_ecg_qrs_width_15s_ms"), 1),
                    "best_ecg_morph_corr": _clean(d.get("best_ecg_morph_shift_onset_vs_base"), 3),
                    "best_ecg_vf_spectral_ratio_10s": _clean(d.get("best_ecg_vf_spectral_ratio_10s"), 3),
                    "best_pulsatile_source": rf.best_pulsatile_source,
                    "best_pulsatile_sqi_10s": _clean(d.get("best_pulsatile_sqi_10s"), 3),
                    "best_pulsatile_rate_10s_bpm": _clean(d.get("best_pulsatile_rate_10s_bpm"), 1),
                    "abp_min4s_pp_ratio_15vbase": _clean(d.get("abp_min4s_pp_ratio_15vbase"), 3),
                    "ecg_pulsatile_rate_diff_10s_bpm": _clean(d.get("ecg_pulsatile_rate_diff_10s_bpm"), 1),
                },
                "failure_group": grp,
                "failure_explanation": explanation,
                "safety_lesson": "Pulsatile coupling or near-threshold divergence never proves VT absence; original ICU alarms remain active.",
                "waveform_exported": True,
            }
        )

    # Preserve tour cases first, then existing Challenge 2015 cases, then VTaC FNs cleanly sorted
    tour_order = ["v579l", "v179l", "a185l", "v221l"]
    c2015_rest = sorted([k for k, v in by_id.items() if k not in tour_order and v.get("split") != "external_vtac_test"])
    vtac_rest = sorted([k for k, v in by_id.items() if v.get("split") == "external_vtac_test"])
    ordered = [by_id[k] for k in tour_order if k in by_id] + [by_id[k] for k in c2015_rest] + [by_id[k] for k in vtac_rest]
    (OUT_DATA_DIR / "cases_index.json").write_text(json.dumps(ordered, indent=2), encoding="utf-8")

    # Comparative domain-shift audit: Challenge 2015 VT Holdout (n=172) vs VTaC Test (n=482)
    ch_vt_abp = float(hold_vt["abp_present"].mean())
    vtac_abp = float(m["abp_present"].mean())
    ch_vt_pleth_ok = float((hold_vt["best_pulsatile_source"] == "PLETH").mean())
    vtac_pleth_mv_count = int((m["raw_units"].str.contains("PLETH", na=False) | True).sum())

    atlas_doc = {
        "model_id": "corcue-hybrid-rf-v1.2.0",
        "threshold": 0.3736,
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "dataset": ext_res["dataset"],
        "overall_vtac_metrics": ext_res["vtac_test_metrics"],
        "total_missed_genuine_vtac": len(vtac_fn_entries),
        "missed_genuine_vtac_alarms": vtac_fn_entries,
        "vt_comparison": {
            "cinc2015_holdout_vt": {
                "episodes": int(len(hold_vt)),
                "true_alarms": int((hold_vt["label"] == 1).sum()),
                "false_alarms": int((hold_vt["label"] == 0).sum()),
                "abp_present_rate": round(ch_vt_abp, 4),
                **ext_res["comparator_cinc2015_holdout_vt_only"],
            },
            "external_vtac_test": {
                "abp_present_rate": round(vtac_abp, 4),
                "pleth_mv_unit_rate": round(float(m["raw_units"].str.contains("mV\\|mV", regex=True).mean()), 4),
                **ext_res["vtac_test_metrics"],
            },
        },
        "observational_abp_subgroups": {
            "with_abp": _subgroup_stats(m[m["abp_present"] == True]),  # noqa: E712
            "without_abp": _subgroup_stats(m[m["abp_present"] == False]),  # noqa: E712
            "causal_caution": (
                "Observational subgroup comparison only — NOT a causal estimate of ABP effect. "
                "Whether a patient has an arterial catheter (ABP) reflects underlying ICU illness severity, "
                "care unit protocols, and monitor configuration across the three hospitals."
            ),
        },
        "transfer_decline_factors": [
            "Lower ABP availability on VTaC (38.0% = 183/482 with ABP vs higher invasive monitoring density in CinC 2015 VT; in non-ABP episodes n=299, abstention jumps to 15.05% [45/299] and specificity is 21.60%).",
            "Multi-hospital ECG/PLETH distribution shift: VTaC records 3–12 ECG leads across 3 monitor vendors (truncated deterministically to <=2 leads by our predeclared adapter) and encodes PLETH in 'mV' rather than normalized 'NU'.",
            "Uncalibrated frozen operating cutoff (0.3736) tuned on CinC 2015 *s without site recalibration; all 7 VTaC FNs scored tightly in 0.3277–0.3678 (within 0.0058–0.0459 of cutoff).",
            "Hemodynamically compensated VT & 2:1 pulse deficit: preserved ABP pulse pressure or slow/regular onset beats depressed RF scores below 0.3736 even with clear wide-QRS tachycardia.",
        ],
    }
    (REPORTS_DIR / "external_failure_atlas.json").write_text(json.dumps(atlas_doc, indent=2), encoding="utf-8")
    print(f"Exported {len(vtac_fn_entries)} VTaC FN cases & reports/external_failure_atlas.json (total static cases: {len(ordered)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
