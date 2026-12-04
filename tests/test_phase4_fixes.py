"""Phase 4 regression tests verifying independent review fixes without altering frozen science."""

from __future__ import annotations

import json
from pathlib import Path
import unittest

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from corcue.api import RAW_DIR, app
from corcue.display_metrics import compute_per_channel_assessments


ROOT_DIR = Path(__file__).resolve().parent.parent


class TestPhase4IndependentReviewFixes(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_verify_recorded_case_75k_parity_with_holdout_predictions(self) -> None:
        if not RAW_DIR.exists():
            self.skipTest("Raw PhysioNet training directory absent on this host.")

        pred_df = pd.read_csv(ROOT_DIR / "reports" / "holdout_predictions.csv").set_index("record_id")
        for rec_id in ("v579l", "v179l", "a185l", "v221l"):
            with self.subTest(record_id=rec_id):
                resp = self.client.post("/api/v1/verify-recorded-case", json={"record_id": rec_id})
                self.assertEqual(resp.status_code, 200, resp.text)
                body = resp.json()

                expected = pred_df.loc[rec_id]
                self.assertEqual(body["status"], expected["final_status"])
                self.assertAlmostEqual(float(body["corroboration_score"]), float(expected["final_prob"]), places=3)
                self.assertEqual(int(body["provenance"]["samples_used"]), 75000)
                self.assertEqual(body["provenance"]["model_id"], "corcue-hybrid-rf-v1.2.0")
                self.assertTrue(body["provenance"]["pre_alarm_boundary_enforced"])

    def test_verify_recorded_case_validation_and_traversal_blocked(self) -> None:
        for bad_id in ("../v579l", "v579l/../../etc", "V579L", "", "bad id"):
            r = self.client.post("/api/v1/verify-recorded-case", json={"record_id": bad_id})
            self.assertEqual(r.status_code, 422, f"Expected 422 for {bad_id!r}, got {r.status_code}")

        missing = self.client.post("/api/v1/verify-recorded-case", json={"record_id": "v999999l"})
        self.assertEqual(missing.status_code, 404)

    def test_verify_alarm_strict_input_validation(self) -> None:
        fs = 250.0
        n_ok = 75000
        base_samples = [0.0] * n_ok

        # 1. Wrong sampling rate
        r_fs = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "test_case",
                "alarm_type": "Ventricular_Tachycardia",
                "sampling_rate_hz": 125.0,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": base_samples},
                    {"name": "PLETH", "unit": "NU", "samples": base_samples},
                ],
            },
        )
        self.assertEqual(r_fs.status_code, 422)

        # 2. Too short (60s = 15,000 samples rejected rather than silently re-scored)
        r_short = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "test_case",
                "alarm_type": "Ventricular_Tachycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": [0.0] * 15000},
                    {"name": "PLETH", "unit": "NU", "samples": [0.0] * 15000},
                ],
            },
        )
        self.assertEqual(r_short.status_code, 422)

        # 3. Duplicate channel names
        r_dup = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "test_case",
                "alarm_type": "Ventricular_Tachycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": base_samples},
                    {"name": "II", "unit": "mV", "samples": base_samples},
                    {"name": "PLETH", "unit": "NU", "samples": base_samples},
                ],
            },
        )
        self.assertEqual(r_dup.status_code, 422)

        # 4. Unexpected channel name
        r_unk = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "test_case",
                "alarm_type": "Ventricular_Tachycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "EEG_CZ", "unit": "mV", "samples": base_samples},
                    {"name": "PLETH", "unit": "NU", "samples": base_samples},
                ],
            },
        )
        self.assertEqual(r_unk.status_code, 422)

        # 5. Incompatible unit
        r_unit = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "test_case",
                "alarm_type": "Ventricular_Tachycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": base_samples},
                    {"name": "ABP", "unit": "mV", "samples": base_samples},
                ],
            },
        )
        self.assertEqual(r_unit.status_code, 422)

        # 6. Oversized payload Content-Length -> 413
        r_big = self.client.post(
            "/api/v1/verify-alarm",
            content=b"{}",
            headers={"Content-Type": "application/json", "Content-Length": str(20 * 1024 * 1024)},
        )
        self.assertEqual(r_big.status_code, 413)

    def test_true_per_channel_ecg_assessments_not_collapsed(self) -> None:
        fs = 250.0
        n = 75000
        t = np.arange(n, dtype=float) / fs

        # Lead II: clean 72 bpm QRS-like pulse train; Lead V: flatline / unusable zero lead
        lead_ii = np.sin(2.0 * np.pi * 1.2 * t) ** 8
        lead_v = np.zeros_like(t)
        pleth = 0.5 + 0.3 * np.sin(2.0 * np.pi * 1.2 * t)
        sig_matrix = np.column_stack([lead_ii, lead_v, pleth])

        assessments = compute_per_channel_assessments(sig_matrix, ["II", "V", "PLETH"], ["mV", "mV", "NU"], fs)
        by_name = {a.channel_name: a for a in assessments}

        self.assertIn("II", by_name)
        self.assertIn("V", by_name)
        self.assertGreater(by_name["II"].sqi_10s, 0.5)
        self.assertEqual(by_name["V"].sqi_10s, 0.0)
        self.assertIsNotNone(by_name["II"].rate_10s_bpm)
        self.assertIsNone(by_name["V"].rate_10s_bpm)
        self.assertEqual(by_name["V"].flatline_frac_10s, 1.0)

    def test_uncalibrated_language_and_explicit_model_id_in_exports(self) -> None:
        policy_src = (ROOT_DIR / "corcue" / "policy.py").read_text(encoding="utf-8")
        self.assertNotIn("Calibrated model corroboration probability", policy_src)
        self.assertIn("Uncalibrated RF model score", policy_src)

        cases_dir = ROOT_DIR / "frontend" / "public" / "data" / "cases"
        json_files = list(cases_dir.glob("*.json"))
        self.assertGreaterEqual(len(json_files), 32)
        for p in json_files:
            payload = json.loads(p.read_text(encoding="utf-8"))
            responses = payload["responses"]
            self.assertIn("corcue_hybrid_rf_v1_2_0", responses, f"Missing explicit model key in {p.name}")
            rationale_joined = " | ".join(responses["corcue_hybrid_rf_v1_2_0"]["rationale"])
            self.assertNotIn("Calibrated model corroboration probability", rationale_joined)

    def test_c0_v11_vs_v12_shared_feature_parity(self) -> None:
        v11 = pd.read_csv(ROOT_DIR / "models" / "candidates" / "c0_baseline" / "dev_short_features_1.1.0.csv")
        v12 = pd.read_csv(ROOT_DIR / "data" / "cache" / "dev_short_features_1.2.0.csv")
        shared_cols = [
            c
            for c in v11.columns
            if c in v12.columns and pd.api.types.is_numeric_dtype(v11[c]) and pd.api.types.is_numeric_dtype(v12[c])
        ]
        self.assertGreaterEqual(len(shared_cols), 65)
        v11_s = v11.sort_values("record_id").reset_index(drop=True)
        v12_s = v12.sort_values("record_id").reset_index(drop=True)
        self.assertTrue((v11_s["record_id"] == v12_s["record_id"]).all())
        for col in shared_cols:
            np.testing.assert_allclose(
                v11_s[col].to_numpy(dtype=float),
                v12_s[col].to_numpy(dtype=float),
                atol=1e-12,
                rtol=0.0,
                equal_nan=True,
                err_msg=f"Mismatch in shared C0 feature column {col}",
            )

    def test_requirements_utf8_no_bom(self) -> None:
        for req_name in ("requirements.txt", "requirements-pinned.txt"):
            raw = (ROOT_DIR / req_name).read_bytes()
            self.assertFalse(raw.startswith(b"\xff\xfe"), f"{req_name} must not have UTF-16LE BOM")
            self.assertFalse(raw.startswith(b"\xef\xbb\xbf"), f"{req_name} must not have UTF-8 BOM")
            raw.decode("utf-8")


if __name__ == "__main__":
    unittest.main()
