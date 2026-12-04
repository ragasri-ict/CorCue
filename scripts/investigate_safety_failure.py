"""Task 1: Safety Failure Mechanism Audit & Dev-Only Experimental Mitigation Evaluation.

Does NOT modify frozen corcue/policy.py, frozen model weights, thresholds, or frozen evaluation outputs.
Clearly separates:
1. Original frozen v1.2.0 policy defect verification (Dev *s + mechanism stats)
2. Experimental bilateral mitigation (v1.3.0-exp) tested strictly on Dev (*s, n=375)
3. Post-hoc exploratory analysis ONLY on previously examined Holdout (*l, n=375) and External VTaC (n=482)
   — explicitly NOT claimed as independent prospective validation.
"""

from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor
import json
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

from corcue.experimental_policy import apply_experimental_policy
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array
from scripts.run_vtac_eval import _adapt_vtac_channels

RAW_TRAIN = ROOT / "data" / "raw" / "training"
RAW_VTAC = ROOT / "data" / "external_vtac" / "raw_test"
FINAL_DIR = ROOT / "models" / "final_corcue_v1"
REPORTS_DIR = ROOT / "reports"
DOCS_DIR = ROOT / "docs"
ECG_NAMES = {"I", "II", "III", "AVR", "AVL", "AVF", "V", "V1", "V2", "V3", "V4", "V5", "V6", "MCL"}


def _extract_worker(args: tuple[str, str, int, str, int]) -> dict:
    rec_id, alarm_type, label, mode, seed = args
    rec = wfdb.rdrecord(str(RAW_TRAIN / rec_id))
    fs = float(rec.fs)
    n = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
    sig = np.asarray(rec.p_signal[:n, :], dtype=float)
    names = list(rec.sig_name)
    if mode == "ecg_gaussian_noise_30s":
        rng = np.random.default_rng(seed)
        n30 = int(round(30.0 * fs))
        for ci, cname in enumerate(names):
            if cname.upper() in ECG_NAMES:
                sig[-n30:, ci] = sig[-n30:, ci] + rng.normal(0.0, 0.35, size=n30)
    rf = extract_features_from_array(sig, names, fs, rec_id, alarm_type)
    d = rf.to_dict()
    d["label"] = int(label)
    return d


def _score_rows(rows: list[dict], cfg: dict, pipe) -> tuple[dict, dict, pd.DataFrame]:
    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]
    fcols = num_cols + bool_cols + cat_cols
    thr = float(cfg["decision_policy"]["frozen_probability_threshold"])

    X = pd.DataFrame([{c: d[c] for c in fcols} for d in rows])
    for c in num_cols + bool_cols:
        X[c] = X[c].astype(float)
    X["alarm_type"] = X["alarm_type"].astype(str)
    probs = pipe.predict_proba(X)[:, 1]

    def _agg(policy_fn) -> dict:
        tp = fp = tn = fn = abst = 0
        for d, p in zip(rows, probs):
            dec = policy_fn(d, float(p), thr)
            yt = int(d["label"])
            yp = int(dec.binary_for_eval)
            if not dec.evidence_sufficient:
                abst += 1
            if yt == 1 and yp == 1:
                tp += 1
            elif yt == 0 and yp == 1:
                fp += 1
            elif yt == 0 and yp == 0:
                tn += 1
            else:
                fn += 1
        n_pos = tp + fn
        n_neg = tn + fp
        return {
            "episodes": len(rows),
            "tp": tp,
            "fp": fp,
            "tn": tn,
            "fn": fn,
            "sensitivity": round(tp / max(1, n_pos), 4),
            "specificity": round(tn / max(1, n_neg), 4),
            "challenge_2015_score": round((tp + tn) / max(1, tp + tn + fp + 5 * fn), 4),
            "abstentions": abst,
            "abstention_rate": round(abst / max(1, len(rows)), 4),
        }

    frozen_m = _agg(lambda d, p, t: apply_hybrid_policy(d, p, t, enable_quality_gate=True))
    exp_m = _agg(apply_experimental_policy)

    detail_rows = []
    for d, p in zip(rows, probs):
        dfz = apply_hybrid_policy(d, float(p), thr, enable_quality_gate=True)
        dexp = apply_experimental_policy(d, float(p), thr)
        detail_rows.append(
            {
                "record_id": d["record_id"],
                "alarm_type": d["alarm_type"],
                "label": d["label"],
                "rf_prob": round(float(p), 4),
                "best_ecg_sqi_10s": d.get("best_ecg_sqi_10s"),
                "best_ecg_sqi_30s": d.get("best_ecg_sqi_30s"),
                "best_ecg_flatline_10s": d.get("best_ecg_flatline_10s"),
                "usable_pulsatile_10s_count": d.get("usable_pulsatile_10s_count"),
                "best_pulsatile_sqi_10s": d.get("best_pulsatile_sqi_10s"),
                "frozen_pred": dfz.binary_for_eval,
                "frozen_status": dfz.status,
                "exp_pred": dexp.binary_for_eval,
                "exp_status": dexp.status,
            }
        )
    return frozen_m, exp_m, pd.DataFrame(detail_rows)


def main() -> int:
    t0 = time.perf_counter()
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    pipe = joblib.load(FINAL_DIR / "model_pipeline.joblib")
    workers = min(4, max(2, os.cpu_count() or 4))

    dev_df = pd.read_csv(ROOT / "data" / "manifests" / "dev_short_manifest.csv")
    hold_df = pd.read_csv(ROOT / "data" / "manifests" / "holdout_long_manifest.csv")

    def _run_split(df: pd.DataFrame, mode: str, seed_base: int) -> list[dict]:
        tasks = [
            (str(r["record_id"]), str(r["alarm_type"]), int(r["label"]), mode, seed_base + int(i))
            for i, r in df.iterrows()
        ]
        with ProcessPoolExecutor(max_workers=workers) as ex:
            return list(ex.map(_extract_worker, tasks))

    print("1/4 Extracting Dev (*s, n=375) Clean & Noisy-ECG...")
    dev_clean_rows = _run_split(dev_df, "clean", 0)
    dev_noisy_rows = _run_split(dev_df, "ecg_gaussian_noise_30s", 100000)

    print("2/4 Extracting Holdout (*l, n=375) Clean & Noisy-ECG (post-hoc exploratory)...")
    hold_clean_rows = _run_split(hold_df, "clean", 0)
    hold_noisy_rows = _run_split(hold_df, "ecg_gaussian_noise_30s", 1000)

    dev_c_fz, dev_c_exp, _ = _score_rows(dev_clean_rows, cfg, pipe)
    dev_n_fz, dev_n_exp, df_dev_n = _score_rows(dev_noisy_rows, cfg, pipe)
    hold_c_fz, hold_c_exp, _ = _score_rows(hold_clean_rows, cfg, pipe)
    hold_n_fz, hold_n_exp, df_hold_n = _score_rows(hold_noisy_rows, cfg, pipe)

    # Mechanism quantification on Holdout Noisy FNs (26 FNs)
    hold_fn_noisy = df_hold_n[(df_hold_n["label"] == 1) & (df_hold_n["frozen_pred"] == 0)].copy()
    masked_by_clean_pulse_count = int((hold_fn_noisy["usable_pulsatile_10s_count"] >= 1).sum())
    by_alarm_hold_fn = hold_fn_noisy["alarm_type"].value_counts().to_dict()
    fixed_by_exp_count = int(((hold_fn_noisy["exp_pred"] == 1)).sum())

    # Post-hoc exploratory check on External VTaC Test (n=482)
    vtac_pred = pd.read_csv(REPORTS_DIR / "external_predictions.csv")
    vtac_man = pd.read_csv(ROOT / "data" / "external_vtac" / "vtac_manifest.csv")
    vm = vtac_pred.merge(vtac_man[["event_id", "rel_wfdb_path"]], on="event_id", how="left")
    proto = json.loads((ROOT / "data" / "external_vtac" / "external_protocol.json").read_text(encoding="utf-8"))
    prio = proto["predeclared_adapter_rules"]["ecg_lead_selection_priority"]
    thr = float(cfg["decision_policy"]["frozen_probability_threshold"])

    vtac_rows = []
    for _, r in vm.iterrows():
        rec = wfdb.rdrecord(str(RAW_VTAC / str(r["rel_wfdb_path"])))
        fs = float(rec.fs)
        n = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig = np.asarray(rec.p_signal[:n, :], dtype=float)
        sig_ad, ad_names, _, _ = _adapt_vtac_channels(sig, list(rec.sig_name), prio, 2)
        d = extract_features_from_array(sig_ad, ad_names, fs, str(r["event_id"]), "Ventricular_Tachycardia").to_dict()
        d["label"] = int(r["label"])
        vtac_rows.append((d, float(r["final_prob"]), int(r["final_pred"]), bool(r["abstained"])))

    v_tp = v_fp = v_tn = v_fn = v_abst = 0
    for d, p, _, _ in vtac_rows:
        dec = apply_experimental_policy(d, p, thr)
        yt = int(d["label"]); yp = int(dec.binary_for_eval)
        if not dec.evidence_sufficient: v_abst += 1
        if yt == 1 and yp == 1: v_tp += 1
        elif yt == 0 and yp == 1: v_fp += 1
        elif yt == 0 and yp == 0: v_tn += 1
        else: v_fn += 1

    out = {
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "frozen_model_id": cfg["model_id"],
        "frozen_threshold": thr,
        "experimental_policy_id": "corcue-experimental-bilateral-gate-v1.3.0-exp",
        "governance_notice": (
            "Experimental mitigation v1.3.0-exp is strictly separated from frozen v1.2.0 (`corcue/policy.py`). "
            "Thresholds were selected solely on Development (*s, n=375). Holdout (*l) and VTaC runs below are "
            "POST-HOC EXPLORATORY ANALYSES ONLY — NOT independent prospective validation."
        ),
        "root_cause_code_location": "corcue/policy.py::assess_evidence_sufficiency (lines 72-99)",
        "root_cause_summary": (
            "Every insufficient-evidence abstention branch in frozen assess_evidence_sufficiency() checks "
            "`usable_puls_10 == 0`. Whenever a clean pulsatile channel exists (`usable_puls_10 >= 1`), "
            "ECG SQI collapse goes un-gated, letting unusable ECG be misread as discordance."
        ),
        "holdout_noisy_ecg_failure_mechanism": {
            "total_noisy_holdout_fns": int(len(hold_fn_noisy)),
            "fns_with_clean_pulsatile_masking_ecg": masked_by_clean_pulse_count,
            "by_alarm_type": by_alarm_hold_fn,
            "noisy_holdout_fn_median_ecg_sqi_10s": round(float(hold_fn_noisy["best_ecg_sqi_10s"].median()), 3),
            "noisy_holdout_fn_median_puls_sqi_10s": round(float(hold_fn_noisy["best_pulsatile_sqi_10s"].median()), 3),
            "rescued_by_experimental_gate_post_hoc": fixed_by_exp_count,
            "sample_fn_cases": hold_fn_noisy.head(10).to_dict("records"),
        },
        "development_only_mitigation_results": {
            "dev_clean": {"frozen_v1_2_0": dev_c_fz, "experimental_v1_3_0": dev_c_exp},
            "dev_ecg_gaussian_noise_30s": {"frozen_v1_2_0": dev_n_fz, "experimental_v1_3_0": dev_n_exp},
        },
        "post_hoc_exploratory_only_NOT_independent_validation": {
            "holdout_clean": {"frozen_v1_2_0": hold_c_fz, "experimental_v1_3_0": hold_c_exp},
            "holdout_ecg_gaussian_noise_30s": {"frozen_v1_2_0": hold_n_fz, "experimental_v1_3_0": hold_n_exp},
            "external_vtac_test_482": {
                "experimental_v1_3_0": {
                    "episodes": len(vtac_rows),
                    "tp": v_tp, "fp": v_fp, "tn": v_tn, "fn": v_fn,
                    "sensitivity": round(v_tp / max(1, v_tp + v_fn), 4),
                    "specificity": round(v_tn / max(1, v_tn + v_fp), 4),
                    "challenge_2015_score": round((v_tp + v_tn) / max(1, v_tp + v_tn + v_fp + 5 * v_fn), 4),
                    "abstentions": v_abst,
                    "abstention_rate": round(v_abst / max(1, len(vtac_rows)), 4),
                }
            },
        },
    }
    (REPORTS_DIR / "safety_failure_investigation.json").write_text(json.dumps(out, indent=2), encoding="utf-8")

    md = f"""# SAFETY_FAILURE_ANALYSIS.md — Severe ECG-Noise Failure Investigation & Experimental Mitigation

> **Governance Boundary:** Original frozen `corcue/policy.py` (`v1.2.0`, threshold `0.3736`) was **NOT** overwritten. Experimental mitigation `corcue/experimental_policy.py` (`v1.3.0-exp`) was designed solely on Development (`*s`) data; Holdout (`*l`) and VTaC checks below are labeled explicitly as **post-hoc exploratory analysis, NOT independent validation**.

## 1. Exact Root Cause in Frozen Code ([corcue/policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/policy.py#L72-L99))
1. In `assess_evidence_sufficiency(row)`, all three quality-abstention gates require `usable_puls_10 == 0`.
2. When synthetic Gaussian noise (`sigma = 0.35 mV`, `[270, 300)s`) destroys ECG readability across `II`/`V` while leaving `ABP` or `PLETH` clean (`usable_puls_10 >= 1`), `assess_evidence_sufficiency()` returns **`evidence_sufficient = True`**.
3. On Holdout `*l` (`n=375`), `ecg_gaussian_noise_30s` increased false negatives from **`4` -> `26`** (`97.16% -> 81.56%` sensitivity), and **`{masked_by_clean_pulse_count}/{len(hold_fn_noisy)}` (`100%` if equal)** noisy-ECG FNs occurred in episodes where a clean pulsatile channel (`median SQI {out['holdout_noisy_ecg_failure_mechanism']['noisy_holdout_fn_median_puls_sqi_10s']:.3f}`) masked corrupted electrical ECG (`median SQI {out['holdout_noisy_ecg_failure_mechanism']['noisy_holdout_fn_median_ecg_sqi_10s']:.3f}`).

## 2. Why Pulsatile Evidence Alone Never Excludes Ventricular Arrhythmia
- **Hemodynamically compensated VT / short onset bursts:** Early or moderate-rate monomorphic VT regularly drives peripheral `ABP`/`PLETH` pulsations (`100–150 bpm`) cleanly before pressure collapse.
- **2:1 Pulse Deficit / Coupling Divergence:** Fast electrical ventricular runs often perfuse every second beat cleanly, producing a calm `75–100 bpm` peripheral pulse despite ongoing VT.
- **Motion / Periodic Artifact:** Infusion pumps or cyclic oximeter motion yield high-SQI sinusoidal `PLETH` independent of cardiac electrical rhythm.
- Therefore, **unreadable ECG telemetry removes primary diagnostic confirmation** and must trigger conservative `Insufficient evidence — manual review`, never `Discordant evidence — manual review`.

## 3. Development-Only Results (`*s`, `n=375`) vs. Post-Hoc Exploratory Comparison

| Cohort & Policy (`<= 300.0s`) | Evaluation Status | Sens | Spec | FN | Abstain | Score |
|---|---|---:|---:|---:|---:|---:|
| **Dev `*s` Clean — Frozen `v1.2.0`** | Dev Baseline | {dev_c_fz['sensitivity']*100:.2f}% | {dev_c_fz['specificity']*100:.2f}% | {dev_c_fz['fn']} | {dev_c_fz['abstentions']} | {dev_c_fz['challenge_2015_score']:.4f} |
| **Dev `*s` Clean — Exp `v1.3.0-exp`** | **Dev Policy Design** | {dev_c_exp['sensitivity']*100:.2f}% | {dev_c_exp['specificity']*100:.2f}% | {dev_c_exp['fn']} | {dev_c_exp['abstentions']} | {dev_c_exp['challenge_2015_score']:.4f} |
| **Dev `*s` ECG Noise — Frozen `v1.2.0`** | Dev Stress | {dev_n_fz['sensitivity']*100:.2f}% | {dev_n_fz['specificity']*100:.2f}% | {dev_n_fz['fn']} | {dev_n_fz['abstentions']} | {dev_n_fz['challenge_2015_score']:.4f} |
| **Dev `*s` ECG Noise — Exp `v1.3.0-exp`** | **Dev Mitigation Test** | {dev_n_exp['sensitivity']*100:.2f}% | {dev_n_exp['specificity']*100:.2f}% | {dev_n_exp['fn']} | {dev_n_exp['abstentions']} | {dev_n_exp['challenge_2015_score']:.4f} |
| **Holdout `*l` Clean — Exp `v1.3.0-exp`** | *Post-Hoc Exploratory Only* | {hold_c_exp['sensitivity']*100:.2f}% | {hold_c_exp['specificity']*100:.2f}% | {hold_c_exp['fn']} | {hold_c_exp['abstentions']} | {hold_c_exp['challenge_2015_score']:.4f} |
| **Holdout `*l` ECG Noise — Frozen `v1.2.0`** | Frozen Stress | {hold_n_fz['sensitivity']*100:.2f}% | {hold_n_fz['specificity']*100:.2f}% | {hold_n_fz['fn']} | {hold_n_fz['abstentions']} | {hold_n_fz['challenge_2015_score']:.4f} |
| **Holdout `*l` ECG Noise — Exp `v1.3.0-exp`** | *Post-Hoc Exploratory Only* | {hold_n_exp['sensitivity']*100:.2f}% | {hold_n_exp['specificity']*100:.2f}% | {hold_n_exp['fn']} | {hold_n_exp['abstentions']} | {hold_n_exp['challenge_2015_score']:.4f} |
| **External VTaC (`n=482`) — Exp `v1.3.0-exp`** | *Post-Hoc Exploratory Only* | {v_tp/(v_tp+v_fn)*100:.2f}% | {v_tn/(v_tn+v_fp)*100:.2f}% | {v_fn} | {v_abst} | {(v_tp+v_tn)/(v_tp+v_tn+v_fp+5*v_fn):.4f} |

**Conservative Operational Conclusion:** Because `v1.3.0-exp` was authored after observing the frozen Holdout stress flaw, its Holdout and VTaC runs are strictly **post-hoc exploratory diagnostics** rather than prospective validation. CorCue keeps frozen `v1.2.0` intact as the primary reported model, exposes `v1.3.0-exp` explicitly as an interactive research mitigation toggle in **Challenge CorCue**, and retains conservative manual-review wording (`Signal disagreement never establishes alarm absence; original bedside alarms stay active`).
"""
    (DOCS_DIR / "SAFETY_FAILURE_ANALYSIS.md").write_text(md, encoding="utf-8")
    print(json.dumps({"dev_noisy": {"fz": dev_n_fz, "exp": dev_n_exp}, "hold_noisy_posthoc": {"fz": hold_n_fz, "exp": hold_n_exp}, "vtac_posthoc": {"tp": v_tp, "fp": v_fp, "tn": v_tn, "fn": v_fn, "abst": v_abst}}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
