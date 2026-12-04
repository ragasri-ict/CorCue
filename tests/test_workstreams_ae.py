"""Verification tests for Final Award Competitiveness Sprint Workstreams A–E.

Verifies provenance, anti-leakage metadata, schema consistency, and frozen-model
non-modification invariants without fabricating or mutating experimental results.
"""

from __future__ import annotations

import json
from pathlib import Path
import unittest

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
REPORTS = ROOT / "reports"
CASES_DIR = ROOT / "frontend" / "public" / "data" / "cases"


class WorkstreamsAtoETests(unittest.TestCase):
    def test_baselines_comparison_schema_and_split_isolation(self) -> None:
        p = REPORTS / "baselines_comparison.json"
        self.assertTrue(p.exists(), "reports/baselines_comparison.json must exist")
        data = json.loads(p.read_text(encoding="utf-8"))
        osa = data["official_sample_adaptation"]
        self.assertEqual(osa["development_375"]["episodes"], 375)
        self.assertEqual(osa["locked_holdout_375"]["episodes"], 375)
        self.assertIn("implementation_differences", osa)
        self.assertGreaterEqual(len(osa["implementation_differences"]), 2)

    def test_failure_atlas_covers_all_four_holdout_fns(self) -> None:
        p = REPORTS / "failure_atlas.json"
        self.assertTrue(p.exists(), "reports/failure_atlas.json must exist")
        data = json.loads(p.read_text(encoding="utf-8"))
        self.assertEqual(data["model_id"], "corcue-hybrid-rf-v1.2.0")
        self.assertAlmostEqual(float(data["threshold"]), 0.3736, places=4)
        self.assertFalse(data["target_met"], "97.16% holdout sensitivity did not meet 99% target")
        fn_ids = {item["record_id"] for item in data["missed_genuine_alarms"]}
        self.assertEqual(fn_ids, {"f543l", "f545l", "v221l", "v815l"})
        for rid in fn_ids | {"t383l"}:
            self.assertTrue((CASES_DIR / f"{rid}.json").exists(), f"Missing exported case {rid}.json")

    def test_signal_resilience_invariants(self) -> None:
        p = REPORTS / "signal_resilience.json"
        self.assertTrue(p.exists(), "reports/signal_resilience.json must exist")
        data = json.loads(p.read_text(encoding="utf-8"))
        by_mode = {s["mode"]: s for s in data["scenarios"]}
        self.assertEqual(len(by_mode), 9)
        clean = by_mode["clean"]
        self.assertEqual(clean["tp"], 137)
        self.assertEqual(clean["fp"], 116)
        self.assertEqual(clean["tn"], 118)
        self.assertEqual(clean["fn"], 4)
        self.assertEqual(by_mode["all_pulsatile_removed"]["abstentions"], 375)
        self.assertEqual(by_mode["nan_burst_dropout_20pct_15s"]["abstentions"], 375)
        self.assertTrue((ROOT / "frontend" / "public" / "data" / "resilience_cases.json").exists())

    def test_cpu_latency_profile_present(self) -> None:
        p = REPORTS / "cpu_latency_profile.json"
        self.assertTrue(p.exists(), "reports/cpu_latency_profile.json must exist")
        data = json.loads(p.read_text(encoding="utf-8"))
        e2e = data["stages"]["end_to_end_single_episode"]
        self.assertGreater(float(e2e["median_ms"]), 0.0)
        self.assertGreaterEqual(float(e2e["p95_ms"]), float(e2e["median_ms"]))

    def test_vtac_external_protocol_and_results(self) -> None:
        proto_path = ROOT / "data" / "external_vtac" / "external_protocol.json"
        res_path = REPORTS / "external_results.json"
        pred_path = REPORTS / "external_predictions.csv"
        man_path = ROOT / "data" / "external_vtac" / "vtac_manifest.csv"

        self.assertTrue(proto_path.exists(), "data/external_vtac/external_protocol.json missing")
        self.assertTrue(res_path.exists(), "reports/external_results.json missing — run run_vtac_eval.py")
        self.assertTrue(pred_path.exists(), "reports/external_predictions.csv missing")
        self.assertTrue(man_path.exists(), "data/external_vtac/vtac_manifest.csv missing")

        res = json.loads(res_path.read_text(encoding="utf-8"))
        self.assertEqual(res["model_metadata"]["model_id"], "corcue-hybrid-rf-v1.2.0")
        self.assertAlmostEqual(float(res["model_metadata"]["frozen_threshold"]), 0.3736, places=4)
        self.assertEqual(res["vtac_test_metrics"]["episodes"], 482)
        self.assertEqual(res["accounting"]["episodes_loaded"], 482)
        self.assertEqual(res["accounting"]["load_failures"], 0)
        pred_df = pd.read_csv(pred_path)
        self.assertEqual(len(pred_df), 482)
        self.assertEqual(int(pred_df["patient_record_id"].nunique()), 226)
        self.assertTrue((pred_df["samples_used"] == 75000).all())
        self.assertTrue((pred_df["processing_ok"] == True).all())  # noqa: E712

    def test_external_failure_atlas_and_safety_investigation(self) -> None:
        ext_atlas_path = REPORTS / "external_failure_atlas.json"
        saf_path = REPORTS / "safety_failure_investigation.json"
        self.assertTrue(ext_atlas_path.exists(), "reports/external_failure_atlas.json missing")
        self.assertTrue(saf_path.exists(), "reports/safety_failure_investigation.json missing")

        ext_atlas = json.loads(ext_atlas_path.read_text(encoding="utf-8"))
        self.assertEqual(ext_atlas["total_missed_genuine_vtac"], 7)
        self.assertEqual(len(ext_atlas["missed_genuine_vtac_alarms"]), 7)
        for item in ext_atlas["missed_genuine_vtac_alarms"]:
            self.assertTrue((CASES_DIR / f"{item['event_id']}.json").exists(), f"Missing VTaC FN case {item['event_id']}")

        saf = json.loads(saf_path.read_text(encoding="utf-8"))
        self.assertEqual(saf["holdout_noisy_ecg_failure_mechanism"]["total_noisy_holdout_fns"], 26)
        self.assertEqual(saf["holdout_noisy_ecg_failure_mechanism"]["fns_with_clean_pulsatile_masking_ecg"], 26)
        self.assertEqual(
            saf["development_only_mitigation_results"]["dev_ecg_gaussian_noise_30s"]["experimental_v1_3_0"]["fn"],
            1,
        )

    def test_challenge_corcue_live_api_endpoint(self) -> None:
        from fastapi.testclient import TestClient
        from corcue.api import app

        client = TestClient(app)
        resp = client.post(
            "/api/v1/challenge-corcue",
            json={
                "record_id": "v133l",
                "perturbation_mode": "ecg_gaussian_noise_30s",
                "policy_mode": "experimental_bilateral_v1_3",
            },
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["execution_mode"], "LIVE_RUNTIME_CPU_INFERENCE")
        self.assertEqual(body["original"]["response"]["status"], "Corroborating evidence")
        self.assertEqual(body["perturbed"]["response"]["status"], "Insufficient evidence — manual review")

    def test_statistical_supplement_and_integrity_report_consistency(self) -> None:
        supp_path = REPORTS / "statistical_supplement.json"
        rep_path = REPORTS / "SCIENTIFIC_INTEGRITY_REPORT.md"
        hold_path = REPORTS / "holdout_evaluation.json"
        self.assertTrue(supp_path.exists())
        self.assertTrue(rep_path.exists())
        supp = json.loads(supp_path.read_text(encoding="utf-8"))
        hold = json.loads(hold_path.read_text(encoding="utf-8"))
        self.assertEqual(supp["model_id"], hold["model_metadata"]["model_id"])
        self.assertAlmostEqual(float(supp["frozen_threshold"]), 0.3736, places=4)
        paired_ls = supp["paired_holdout_comparisons"]["vs_li_silva_v05_adapted"]
        self.assertEqual(paired_ls["bootstrap_replicates"], 2000)
        self.assertGreater(paired_ls["delta_sensitivity_pp"]["point"], 20.0)
        self.assertLess(paired_ls["paired_mcnemar"]["true_alarms_exact_p"], 0.001)
        rep_txt = rep_path.read_text(encoding="utf-8")
        self.assertIn("97.16%", rep_txt)
        self.assertIn("50.43%", rep_txt)
        self.assertIn("94.89%", rep_txt)
        self.assertIn("35.36%", rep_txt)


if __name__ == "__main__":
    unittest.main()
