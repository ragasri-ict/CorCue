"""Untouched External Validation on PhysioNet VTaC v1.1 Official Test Split (482 events, 226 patients).

Strictly enforces:
- Predeclared deterministic channel & 2-lead ECG selection rule (from external_protocol.json).
- Pre-alarm truncation at <= 300.0s (75,000 samples @ 250 Hz); post-alarm [300, 360]s excluded.
- Unchanged frozen CorCue model (`corcue-hybrid-rf-v1.2.0`, threshold=0.3736).
- Zero retraining, zero recalibration, zero threshold tuning, zero cherry-picking.
- Patient-record-clustered 2,000-resample bootstrap 95% confidence intervals (by 226 patient clusters).
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, roc_auc_score
import wfdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array

VTAC_DIR = ROOT / "data" / "external_vtac"
RAW_TEST_DIR = VTAC_DIR / "raw_test"
MANIFEST_CSV = VTAC_DIR / "vtac_manifest.csv"
PROTOCOL_JSON = VTAC_DIR / "external_protocol.json"
FINAL_DIR = ROOT / "models" / "final_corcue_v1"
REPORTS_DIR = ROOT / "reports"

ECG_NON_SIGNALS = {"PLETH", "PPG", "ABP", "ART", "RESP"}


def _adapt_vtac_channels(
    sig_matrix: np.ndarray,
    sig_names: list[str],
    ecg_priority: list[str],
    max_ecg_leads: int,
) -> tuple[np.ndarray, list[str], list[str], list[str]]:
    """Predeclared deterministic channel adapter normalizing VTaC leads without peeking."""
    priority_rank = {lead.upper(): i for i, lead in enumerate(ecg_priority)}
    ecg_candidates: list[tuple[int, int, str]] = []
    pleth_idx: int | None = None
    abp_idx: int | None = None

    for idx, raw_name in enumerate(sig_names):
        up = raw_name.strip().upper()
        if up in ("PLETH", "PPG"):
            if pleth_idx is None:
                pleth_idx = idx
        elif up in ("ABP", "ART"):
            if abp_idx is None:
                abp_idx = idx
        elif up != "RESP":
            rank = priority_rank.get(up, 999)
            ecg_candidates.append((rank, idx, up))

    ecg_candidates.sort(key=lambda t: (t[0], t[1]))
    chosen_ecg = ecg_candidates[:max_ecg_leads]

    keep_indices: list[int] = []
    adapted_names: list[str] = []
    selected_ecg_names: list[str] = []
    for _, idx, cname in chosen_ecg:
        keep_indices.append(idx)
        adapted_names.append(cname)
        selected_ecg_names.append(cname)
    if pleth_idx is not None:
        keep_indices.append(pleth_idx)
        adapted_names.append("PLETH")
    if abp_idx is not None:
        keep_indices.append(abp_idx)
        adapted_names.append("ABP")

    if not keep_indices:
        return sig_matrix, list(sig_names), [], []

    return sig_matrix[:, keep_indices], adapted_names, selected_ecg_names, [sig_names[i] for _, i, _ in ecg_candidates]


def _clustered_bootstrap_cis(df: pd.DataFrame, n_boot: int = 2000) -> dict[str, list[float]]:
    """Resample patient_record_id clusters with replacement (226 clusters)."""
    rng = np.random.default_rng(42)
    groups = {pid: grp for pid, grp in df.groupby("patient_record_id", sort=True)}
    pids = list(groups.keys())
    n_clusters = len(pids)

    sens_b, spec_b, ppv_b, npv_b, score_b, auroc_b, abst_b = [], [], [], [], [], [], []
    for _ in range(n_boot):
        sampled = rng.integers(0, n_clusters, size=n_clusters)
        bdf = pd.concat([groups[pids[idx]] for idx in sampled], ignore_index=True)
        yt = bdf["label"].to_numpy(dtype=int)
        yp = bdf["final_pred"].to_numpy(dtype=int)
        yprob = bdf["final_prob"].to_numpy(dtype=float)
        tp = int(((yt == 1) & (yp == 1)).sum())
        fp = int(((yt == 0) & (yp == 1)).sum())
        tn = int(((yt == 0) & (yp == 0)).sum())
        fn = int(((yt == 1) & (yp == 0)).sum())
        if tp + fn > 0:
            sens_b.append(tp / (tp + fn))
        if tn + fp > 0:
            spec_b.append(tn / (tn + fp))
        if tp + fp > 0:
            ppv_b.append(tp / (tp + fp))
        if tn + fn > 0:
            npv_b.append(tn / (tn + fn))
        denom = tp + tn + fp + 5 * fn
        if denom > 0:
            score_b.append((tp + tn) / denom)
        abst_b.append(float(bdf["abstained"].mean()))
        if len(np.unique(yt)) == 2:
            auroc_b.append(float(roc_auc_score(yt, yprob)))

    def _ci(vals: list[float]) -> list[float]:
        if not vals:
            return [0.0, 0.0]
        return [round(float(np.percentile(vals, 2.5)), 4), round(float(np.percentile(vals, 97.5)), 4)]

    return {
        "sensitivity_95ci": _ci(sens_b),
        "specificity_95ci": _ci(spec_b),
        "ppv_95ci": _ci(ppv_b),
        "npv_95ci": _ci(npv_b),
        "challenge_2015_score_95ci": _ci(score_b),
        "auroc_95ci": _ci(auroc_b),
        "abstention_rate_95ci": _ci(abst_b),
    }


def main() -> int:
    t0 = time.perf_counter()
    proto = json.loads(PROTOCOL_JSON.read_text(encoding="utf-8"))
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    pipe = joblib.load(FINAL_DIR / "model_pipeline.joblib")
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]
    feature_cols = num_cols + bool_cols + cat_cols

    manifest = pd.read_csv(MANIFEST_CSV)
    ecg_priority = proto["predeclared_adapter_rules"]["ecg_lead_selection_priority"]
    max_ecg = int(proto["predeclared_adapter_rules"]["max_ecg_leads_selected"])

    records_attempted = len(manifest)
    records_loaded = 0
    records_failed_load = 0
    records_failed_inference = 0
    failure_log: list[dict[str, str]] = []

    feat_rows = []
    meta_rows = []
    load_ms = []
    feat_ms = []
    sample_lengths = set()
    fs_values = set()
    raw_ecg_lead_counts = []

    for _, row in manifest.iterrows():
        ev_id = str(row["event_id"])
        rec_path = RAW_TEST_DIR / str(row["rel_wfdb_path"])
        t_l0 = time.perf_counter()
        try:
            rec = wfdb.rdrecord(str(rec_path))
            fs = float(rec.fs)
            fs_values.add(fs)
            sample_lengths.add(int(rec.sig_len))
            max_samples = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
            sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
            sig_adapted, adapted_names, selected_ecg, raw_ecg_all = _adapt_vtac_channels(
                sig_pre, list(rec.sig_name), ecg_priority, max_ecg
            )
            records_loaded += 1
            raw_ecg_lead_counts.append(len(raw_ecg_all))
        except Exception as exc:
            records_failed_load += 1
            failure_log.append({"event_id": ev_id, "stage": "load", "error": str(exc)})
            continue
        load_ms.append((time.perf_counter() - t_l0) * 1000.0)

        t_f0 = time.perf_counter()
        rf = extract_features_from_array(
            sig_matrix=sig_adapted,
            sig_names=adapted_names,
            fs=fs,
            record_id=ev_id,
            alarm_type="Ventricular_Tachycardia",
        )
        feat_ms.append((time.perf_counter() - t_f0) * 1000.0)
        if not rf.processing_ok:
            records_failed_inference += 1
            failure_log.append({"event_id": ev_id, "stage": "feature_extraction", "error": rf.error_message})

        d = rf.to_dict()
        feat_rows.append(d)
        meta_rows.append(
            {
                "event_id": ev_id,
                "patient_record_id": str(row["patient_record_id"]),
                "label": int(row["label"]),
                "raw_channels": "|".join(rec.sig_name),
                "raw_units": "|".join(rec.units),
                "raw_ecg_lead_count": len(raw_ecg_all),
                "adapted_channels": "|".join(adapted_names),
                "selected_ecg_leads": "|".join(selected_ecg),
                "samples_used": int(rf.samples_used),
                "duration_used_sec": float(rf.duration_used_sec),
                "processing_ok": bool(rf.processing_ok),
            }
        )

    X = pd.DataFrame([{c: r[c] for c in feature_cols} for r in feat_rows])
    for c in num_cols + bool_cols:
        X[c] = X[c].astype(float)
    X["alarm_type"] = X["alarm_type"].astype(str)

    t_m0 = time.perf_counter()
    probs = pipe.predict_proba(X)[:, 1]
    model_total_ms = (time.perf_counter() - t_m0) * 1000.0

    pred_rows = []
    for i, m in enumerate(meta_rows):
        prob = float(probs[i])
        dec = apply_hybrid_policy(feat_rows[i], prob, threshold, enable_quality_gate=True)
        pred_rows.append(
            {
                **m,
                "best_ecg_sqi_10s": feat_rows[i].get("best_ecg_sqi_10s"),
                "best_pulsatile_source": feat_rows[i].get("best_pulsatile_source"),
                "best_pulsatile_sqi_10s": feat_rows[i].get("best_pulsatile_sqi_10s"),
                "pleth_present": feat_rows[i].get("pleth_present"),
                "abp_present": feat_rows[i].get("abp_present"),
                "final_status": dec.status,
                "final_pred": int(dec.binary_for_eval),
                "final_prob": round(prob, 6),
                "abstained": not bool(dec.evidence_sufficient),
                "final_rationale": " | ".join(dec.rationale),
            }
        )

    pred_df = pd.DataFrame(pred_rows)
    pred_df.to_csv(REPORTS_DIR / "external_predictions.csv", index=False)

    yt = pred_df["label"].to_numpy(dtype=int)
    yp = pred_df["final_pred"].to_numpy(dtype=int)
    yprob = pred_df["final_prob"].to_numpy(dtype=float)
    tp = int(((yt == 1) & (yp == 1)).sum())
    fp = int(((yt == 0) & (yp == 1)).sum())
    tn = int(((yt == 0) & (yp == 0)).sum())
    fn = int(((yt == 1) & (yp == 0)).sum())

    cis = _clustered_bootstrap_cis(pred_df, n_boot=2000)
    hold_orig = json.loads((REPORTS_DIR / "holdout_evaluation.json").read_text(encoding="utf-8"))
    vt_orig = hold_orig["per_alarm_type"]["Ventricular_Tachycardia"]

    cov_mask = ~pred_df["abstained"].to_numpy(dtype=bool)
    tp_c = int(((yt[cov_mask] == 1) & (yp[cov_mask] == 1)).sum())
    fp_c = int(((yt[cov_mask] == 0) & (yp[cov_mask] == 1)).sum())
    tn_c = int(((yt[cov_mask] == 0) & (yp[cov_mask] == 0)).sum())
    fn_c = int(((yt[cov_mask] == 1) & (yp[cov_mask] == 0)).sum())

    # Sub-analysis: with vs without ABP, and raw failure inspection
    abp_mask = pred_df["abp_present"].to_numpy(dtype=bool)
    def _submetrics(mask: np.ndarray) -> dict:
        stp = int(((yt[mask] == 1) & (yp[mask] == 1)).sum())
        sfp = int(((yt[mask] == 0) & (yp[mask] == 1)).sum())
        stn = int(((yt[mask] == 0) & (yp[mask] == 0)).sum())
        sfn = int(((yt[mask] == 1) & (yp[mask] == 0)).sum())
        return {
            "episodes": int(mask.sum()),
            "true_alarms": int(stp + sfn),
            "false_alarms": int(stn + sfp),
            "tp": stp,
            "fp": sfp,
            "tn": stn,
            "fn": sfn,
            "sensitivity": round(stp / max(1, stp + sfn), 4),
            "specificity": round(stn / max(1, stn + sfp), 4),
            "abstentions": int((~cov_mask & mask).sum()),
        }

    fn_examples = (
        pred_df[(pred_df["label"] == 1) & (pred_df["final_pred"] == 0)]
        .head(10)[
            [
                "event_id",
                "patient_record_id",
                "final_prob",
                "best_ecg_sqi_10s",
                "best_pulsatile_source",
                "best_pulsatile_sqi_10s",
                "selected_ecg_leads",
                "abp_present",
                "pleth_present",
            ]
        ]
        .to_dict(orient="records")
    )

    results = {
        "evaluation_type": "Retrospective External Multi-Hospital Transfer Evaluation (NOT prospective clinical validation)",
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "dataset": proto["dataset"],
        "split": "official_test",
        "model_metadata": hold_orig["model_metadata"],
        "predeclared_adapter": proto["predeclared_adapter_rules"],
        "accounting": {
            "episodes_attempted": records_attempted,
            "episodes_loaded": records_loaded,
            "load_failures": records_failed_load,
            "feature_extraction_failures": records_failed_inference,
            "patient_records_unique": int(pred_df["patient_record_id"].nunique()),
            "observed_fs_hz": sorted(fs_values),
            "observed_raw_sig_lengths": sorted(sample_lengths),
            "raw_ecg_leads_distribution": pd.Series(raw_ecg_lead_counts).value_counts().to_dict(),
            "failure_log": failure_log,
        },
        "vtac_test_metrics": {
            "episodes": len(pred_df),
            "patient_records": int(pred_df["patient_record_id"].nunique()),
            "true_alarms": int((yt == 1).sum()),
            "false_alarms": int((yt == 0).sum()),
            "true_prevalence": round(float(yt.mean()), 4),
            "tp": tp,
            "fp": fp,
            "tn": tn,
            "fn": fn,
            "sensitivity": round(tp / max(1, tp + fn), 4),
            "specificity": round(tn / max(1, tn + fp), 4),
            "ppv": round(tp / max(1, tp + fp), 4),
            "npv": round(tn / max(1, tn + fn), 4),
            "auroc": round(float(roc_auc_score(yt, yprob)), 4),
            "brier_score_uncalibrated": round(float(brier_score_loss(yt, yprob)), 4),
            "challenge_2015_score": round((tp + tn) / max(1, tp + tn + fp + 5 * fn), 4),
            "abstention_count": int((~cov_mask).sum()),
            "abstention_rate": round(float((~cov_mask).mean()), 4),
            "coverage_rate": round(float(cov_mask.mean()), 4),
            "patient_clustered_95ci_2000boot": cis,
            "selective_covered_only": {
                "covered_episodes": int(cov_mask.sum()),
                "tp": tp_c,
                "fp": fp_c,
                "tn": tn_c,
                "fn": fn_c,
                "sensitivity": round(tp_c / max(1, tp_c + fn_c), 4),
                "specificity": round(tn_c / max(1, tn_c + fp_c), 4),
            },
            "state_distribution": pred_df["final_status"].value_counts().to_dict(),
        },
        "subgroups_diagnostic": {
            "with_abp": _submetrics(abp_mask),
            "without_abp": _submetrics(~abp_mask),
        },
        "comparator_cinc2015_holdout_vt_only": vt_orig,
        "latency_ms_per_episode": {
            "load_mean_ms": round(float(np.mean(load_ms)), 2),
            "load_p95_ms": round(float(np.percentile(load_ms, 95)), 2),
            "feature_extract_median_ms": round(float(np.median(feat_ms)), 2),
            "feature_extract_p95_ms": round(float(np.percentile(feat_ms, 95)), 2),
            "model_batch_total_ms": round(model_total_ms, 2),
            "end_to_end_median_ms": round(float(np.median(np.array(load_ms) + np.array(feat_ms))) + model_total_ms / len(pred_df), 2),
            "end_to_end_p95_ms": round(float(np.percentile(np.array(load_ms) + np.array(feat_ms), 95)) + model_total_ms / len(pred_df), 2),
        },
        "sample_false_negatives": fn_examples,
    }
    (REPORTS_DIR / "external_results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")

    m = results["vtac_test_metrics"]
    report_md = f"""# External Clinical Transfer Validation — PhysioNet VTaC v1.1 Test Split

> **Scope & Safety Disclosure:** Retrospective external cross-hospital transfer evaluation of **frozen** `corcue-hybrid-rf-v1.2.0` (`threshold = 0.3736`) on VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, CC BY-SA 4.0). Zero retraining, recalibration, or threshold tuning occurred. This is **NOT** prospective clinical validation.

## 1. Dataset Verification & Adapter Rules ([external_protocol.json](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/external_protocol.json))
- **Evaluated Cohort:** Official VTaC v1.1 `test` split — **{m['episodes']}** VT alarm episodes across **{m['patient_records']}** distinct patient records from three US hospitals and three monitor vendors (`True={m['true_alarms']}`, `False={m['false_alarms']}`, prevalence `{m['true_prevalence']:.2%}`).
- **Attempted / Loaded / Failed:** `{results['accounting']['episodes_attempted']}` attempted, `{results['accounting']['episodes_loaded']}` loaded, `{results['accounting']['load_failures']}` load failures, `{results['accounting']['feature_extraction_failures']}` feature-extraction failures.
- **Predeclared Adapter (Zero Ground-Truth Peeking):** Strict `[0, 300.0)s` truncation (`75,000` samples @ `250 Hz`; post-alarm `[300, 360]s` excluded), `alarm_type = "Ventricular_Tachycardia"`, alias normalization (`PPG->PLETH`, `ART->ABP`), deterministic 2-lead ECG selection priority (`II, V, V1, ...`). Notice VTaC stores `PLETH` units as `'mV'` instead of `'NU'`; CorCue's normalized template-correlation SQI operates scale-invariantly across units.

## 2. External VTaC Test vs. Challenge 2015 VT Holdout Comparison

| Metric | Challenge 2015 Holdout VT-Only (`n=172`) | External VTaC v1.1 Test (`n={m['episodes']}`, `226` Patients, 95% Patient-Clustered CI) |
|---|---:|---|
| True / False Prevalence | `44 / 128` (`25.58%`) | `{m['true_alarms']} / {m['false_alarms']}` (`{m['true_prevalence']:.2%}`) |
| **Sensitivity (True VT Retention)** | **`{vt_orig['sensitivity']:.2%}`** (`42/44`, `FN=2`) | **`{m['sensitivity']:.2%}`** (`{tp}/{tp+fn}`, `FN={fn}`) `{cis['sensitivity_95ci']}` |
| **Specificity (False VT Flagged)** | **`{vt_orig['specificity']:.2%}`** (`63/128`) | **`{m['specificity']:.2%}`** (`{tn}/{tn+fp}`) `{cis['specificity_95ci']}` |
| **AUROC** | `{vt_orig['auroc']:.4f}` | `{m['auroc']:.4f}` `{cis['auroc_95ci']}` |
| **PPV / NPV** | `{vt_orig['ppv']:.2%}` / `{vt_orig['npv']:.2%}` | `{m['ppv']:.2%}` `{cis['ppv_95ci']}` / `{m['npv']:.2%}` `{cis['npv_95ci']}` |
| **Weighted Challenge Score** | `{vt_orig['challenge_2015_score']:.4f}` | `{m['challenge_2015_score']:.4f}` `{cis['challenge_2015_score_95ci']}` |
| **Brier Score (Uncalibrated RF)** | `{vt_orig['brier_score']:.4f}` | `{m['brier_score_uncalibrated']:.4f}` |
| **Abstention (`Insufficient evidence`)** | `{vt_orig['abstention_rate']:.2%}` (`{vt_orig['abstention_count']}/172`) | `{m['abstention_rate']:.2%}` (`{m['abstention_count']}/{m['episodes']}`) `{cis['abstention_rate_95ci']}` |

## 3. Subgroup Diagnostic & Distribution-Shift Analysis
- **With ABP (`n={results['subgroups_diagnostic']['with_abp']['episodes']}`):** Sens `{results['subgroups_diagnostic']['with_abp']['sensitivity']:.2%}`, Spec `{results['subgroups_diagnostic']['with_abp']['specificity']:.2%}`, FN `{results['subgroups_diagnostic']['with_abp']['fn']}`.
- **Without ABP (`n={results['subgroups_diagnostic']['without_abp']['episodes']}`):** Sens `{results['subgroups_diagnostic']['without_abp']['sensitivity']:.2%}`, Spec `{results['subgroups_diagnostic']['without_abp']['specificity']:.2%}`, FN `{results['subgroups_diagnostic']['without_abp']['fn']}`.
- **Interpretation:** VTaC evaluates pure `Ventricular_Tachycardia` across three new US hospitals, monitor vendors, and signal filtering/scaling characteristics (`4` ECG leads vs `2` in Challenge 2015). Any shift between Challenge 2015 VT (`n=172`) and VTaC (`n={m['episodes']}`) reflects genuine cross-hospital/vendor domain shift plus multi-lead channel adapter constraints — confirming why frozen thresholds cannot be assumed portable without site recalibration and why bedside alarms must remain unsuppressed.
"""
    (REPORTS_DIR / "external_validation_report.md").write_text(report_md, encoding="utf-8")
    print(json.dumps({"vtac_test_metrics": m, "accounting": results["accounting"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
