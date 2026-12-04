"""Build Step 8 machine-readable integration bundle & selected demonstration cases.

Reads ONLY frozen artifacts (protocol.json, reports/*.json, reports/*.csv, models/final_corcue_v1/).
Never modifies frozen models or evaluation results.
"""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd


REPORTS = Path("reports")
PROTOCOL = Path("protocol.json")
MODEL_CFG = Path("models/final_corcue_v1/model_config.json")
FRONTEND_LAB_JSON = Path("frontend/public/data/evidence_lab.json")


def _row_summary(df: pd.DataFrame, record_id: str, category_label: str) -> dict:
    row = df.loc[df["record_id"] == record_id].iloc[0]
    return {
        "demo_category": category_label,
        "disclaimer": "Selected post-evaluation demonstration example ONLY; NOT a representative performance estimate.",
        "record_id": str(row["record_id"]),
        "alarm_type": str(row["alarm_type"]),
        "historical_label": int(row["label"]),
        "final_status": str(row["final_status"]),
        "model_probability": round(float(row["final_prob"]), 4),
        "abstained": bool(row["abstained"]),
        "best_ecg_sqi_10s": None if pd.isna(row["best_ecg_sqi_10s"]) else round(float(row["best_ecg_sqi_10s"]), 3),
        "best_pulsatile_source": None if pd.isna(row["best_pulsatile_source"]) else str(row["best_pulsatile_source"]),
        "best_pulsatile_sqi_10s": None if pd.isna(row["best_pulsatile_sqi_10s"]) else round(float(row["best_pulsatile_sqi_10s"]), 3),
        "rationale": str(row["final_rationale"]).split(" | "),
    }


def main() -> int:
    hold_df = pd.read_csv(REPORTS / "holdout_predictions.csv")
    protocol = json.loads(PROTOCOL.read_text(encoding="utf-8"))
    audit = json.loads((REPORTS / "dataset_audit_summary.json").read_text(encoding="utf-8"))
    dev_baselines = json.loads((REPORTS / "dev_baselines_summary.json").read_text(encoding="utf-8"))
    dev_phase2 = json.loads((REPORTS / "phase2_dev_experiments.json").read_text(encoding="utf-8"))
    holdout_eval = json.loads((REPORTS / "holdout_evaluation.json").read_text(encoding="utf-8"))
    failure = json.loads((REPORTS / "holdout_failure_analysis.json").read_text(encoding="utf-8"))
    model_cfg = json.loads(MODEL_CFG.read_text(encoding="utf-8"))

    # Select A, B, C, D strictly after locked evaluation
    tp_cand = hold_df[(hold_df["label"] == 1) & (hold_df["final_status"] == "Corroborating evidence") & (hold_df["alarm_type"] == "Ventricular_Tachycardia")].sort_values("final_prob", ascending=False).iloc[0]
    tn_cand = hold_df[(hold_df["label"] == 0) & (hold_df["final_status"] == "Discordant evidence — manual review") & (hold_df["best_pulsatile_sqi_10s"] >= 0.90)].sort_values("final_prob", ascending=True).iloc[0]
    abs_cand = hold_df[hold_df["abstained"]].iloc[0]
    fn_cand = hold_df[(hold_df["label"] == 1) & (hold_df["final_pred"] == 0) & (hold_df["alarm_type"] == "Ventricular_Tachycardia")].iloc[0]

    demo_cases = {
        "note": "Selected recorded cases chosen AFTER locked holdout evaluation for clinical demonstration only.",
        "examples": [
            _row_summary(hold_df, str(tp_cand["record_id"]), "A_corroborating_genuine_alarm"),
            _row_summary(hold_df, str(tn_cand["record_id"]), "B_correctly_identified_false_alarm"),
            _row_summary(hold_df, str(abs_cand["record_id"]), "C_insufficient_evidence_abstention"),
            _row_summary(hold_df, str(fn_cand["record_id"]), "D_genuine_model_error_fn"),
        ],
    }
    (REPORTS / "selected_demonstration_cases.json").write_text(json.dumps(demo_cases, indent=2), encoding="utf-8")

    bundle = {
        "dataset_provenance": protocol["dataset"],
        "protocol": protocol,
        "dataset_audit": audit,
        "model_metadata": {
            "model_id": model_cfg["model_id"],
            "feature_schema_version": model_cfg["feature_schema_version"],
            "decision_policy": model_cfg["decision_policy"],
            "provenance": model_cfg["provenance"],
        },
        "development_experiments": {
            "candidates": {
                k: {
                    "overall": v["overall"],
                    "at_0_50": v["at_0_50"],
                    "median_threshold": v["median_threshold"],
                    "state_counts": v["state_counts"],
                }
                for k, v in dev_phase2["candidates"].items()
            },
            "ablation_ecg_only_vs_multisignal": {
                k: v["overall"] for k, v in dev_phase2["ablation_ecg_only_vs_multisignal"].items()
            },
        },
        "holdout_evaluation": holdout_eval,
        "failure_analysis": failure,
        "selected_demonstration_cases": demo_cases,
    }
    (REPORTS / "frontend_integration_bundle.json").write_text(json.dumps(bundle, indent=2), encoding="utf-8")

    def _opt_json(fname: str) -> dict | None:
        p = REPORTS / fname
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    if FRONTEND_LAB_JSON.parent.exists():
        lab_payload = {
            "protocol": protocol,
            "dataset_audit": audit,
            "dev_baselines": dev_baselines,
            "phase2_dev_experiments": bundle["development_experiments"],
            "holdout_results": holdout_eval,
            "failure_analysis": failure,
            "selected_demonstration_cases": demo_cases,
            "model_metadata": bundle["model_metadata"],
            "baselines_comparison": _opt_json("baselines_comparison.json"),
            "external_validation": _opt_json("external_results.json"),
            "external_failure_atlas": _opt_json("external_failure_atlas.json"),
            "failure_atlas": _opt_json("failure_atlas.json"),
            "signal_resilience": _opt_json("signal_resilience.json"),
            "safety_failure_investigation": _opt_json("safety_failure_investigation.json"),
            "cpu_latency_profile": _opt_json("cpu_latency_profile.json"),
        }
        FRONTEND_LAB_JSON.write_text(json.dumps(lab_payload, indent=2), encoding="utf-8")

    print("Exported selected_demonstration_cases.json and frontend_integration_bundle.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
