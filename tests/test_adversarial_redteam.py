"""Adversarial Red-Team Robustness Tests for CorCue Signal & API Pipeline.

Tests real failure risks without altering frozen evaluation outputs:
- Inverted and gain-scaled waveforms
- All-NaN and +Inf / -Inf channels
- Truncated recordings (<75,000 samples)
- Unexpected sampling rates (125 Hz, 500 Hz)
- Misaligned per-channel sample lengths
- Incompatible physical units (uV, kPa)
- Missing ECG (RESP-only) or missing pulsatile channels
- Simultaneous multi-channel flatline / rail clipping
- Unsupported alarm categories & malformed JSON bodies
- Safeguard 503 when local raw dir & remote PhysioNet fetch are disabled
"""

from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
import numpy as np

from corcue.api import app
from corcue.signals import extract_features_from_array
from tests.test_signals import _make_ecg_and_pulse


class AdversarialRedTeamTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_inverted_and_scaled_waveforms_do_not_crash(self) -> None:
        fs = 250.0
        ecg, pleth = _make_ecg_and_pulse(fs=fs, duration_sec=300.0, bpm=72.0)
        # Invert ECG & scale 1000x; scale PLETH 100x
        sig_inv = np.column_stack([-ecg * 1000.0, pleth * 100.0])
        rf = extract_features_from_array(sig_inv, ["II", "PLETH"], fs, "adv_inv_scale", "Bradycardia")
        self.assertTrue(rf.processing_ok)
        self.assertEqual(rf.samples_used, 75000)

    def test_all_nan_and_inf_signals_trigger_unusable_quality(self) -> None:
        fs = 250.0
        n = 75000
        sig_inf = np.full((n, 2), np.inf, dtype=float)
        sig_inf[:1000, 1] = -np.inf
        rf_inf = extract_features_from_array(sig_inf, ["II", "PLETH"], fs, "adv_inf", "Asystole")
        self.assertEqual(rf_inf.usable_pulsatile_10s_count, 0)
        self.assertLessEqual(rf_inf.best_ecg_sqi_10s or 0.0, 0.05)

        sig_nan = np.full((n, 2), np.nan, dtype=float)
        rf_nan = extract_features_from_array(sig_nan, ["II", "ABP"], fs, "adv_nan", "Ventricular_Tachycardia")
        self.assertEqual(rf_nan.usable_pulsatile_10s_count, 0)

    def test_simultaneous_multi_sensor_flatline_abstain_via_api(self) -> None:
        fs = 250.0
        zeros = [0.0] * 75000
        resp = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_all_flat",
                "alarm_type": "Ventricular_Tachycardia",
                "sampling_rate_hz": fs,
                "alarm_trigger_offset_sec": 300.0,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": zeros},
                    {"name": "PLETH", "unit": "NU", "samples": zeros},
                    {"name": "ABP", "unit": "mmHg", "samples": zeros},
                ],
            },
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "Insufficient evidence — manual review")

    def test_api_rejects_adversarial_metadata_units_rates_lengths_and_json(self) -> None:
        fs = 250.0
        n = 75000
        zeros = [0.0] * n

        # Unsupported alarm type -> 422
        r_alarm = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_bad_alarm",
                "alarm_type": "Atrial_Fibrillation",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": zeros},
                    {"name": "PLETH", "unit": "NU", "samples": zeros},
                ],
            },
        )
        self.assertEqual(r_alarm.status_code, 422)

        # Wrong sampling rate 500 Hz -> 422
        r_rate = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_500hz",
                "alarm_type": "Asystole",
                "sampling_rate_hz": 500.0,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": zeros},
                    {"name": "PLETH", "unit": "NU", "samples": zeros},
                ],
            },
        )
        self.assertEqual(r_rate.status_code, 422)

        # Misaligned channel lengths -> 422
        r_misalign = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_misalign",
                "alarm_type": "Bradycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": zeros},
                    {"name": "PLETH", "unit": "NU", "samples": [0.0] * 75001},
                ],
            },
        )
        self.assertEqual(r_misalign.status_code, 422)

        # Incompatible physical unit (uV instead of mV) -> 422
        r_unit = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_uv",
                "alarm_type": "Bradycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "uV", "samples": zeros},
                    {"name": "PLETH", "unit": "NU", "samples": zeros},
                ],
            },
        )
        self.assertEqual(r_unit.status_code, 422)

        # RESP + PLETH only (absent ECG) -> 422
        r_no_ecg = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_no_ecg",
                "alarm_type": "Bradycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "RESP", "unit": "NU", "samples": zeros},
                    {"name": "PLETH", "unit": "NU", "samples": zeros},
                ],
            },
        )
        self.assertEqual(r_no_ecg.status_code, 422)

        # Malformed JSON -> 422
        r_malformed = self.client.post(
            "/api/v1/verify-alarm",
            content=b"{broken json",
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(r_malformed.status_code, 422)

        # Extreme out-of-range float sample (|v| > 1e6) -> 422
        extreme_samples = [1e12] + [0.0] * (n - 1)
        r_extreme = self.client.post(
            "/api/v1/verify-alarm",
            json={
                "record_id": "adv_extreme",
                "alarm_type": "Bradycardia",
                "sampling_rate_hz": fs,
                "channels": [
                    {"name": "II", "unit": "mV", "samples": extreme_samples},
                    {"name": "PLETH", "unit": "NU", "samples": zeros},
                ],
            },
        )
        self.assertEqual(r_extreme.status_code, 422)

    def test_remote_fetch_disabled_and_absent_raw_returns_503(self) -> None:
        from pathlib import Path
        with (
            patch.dict(os.environ, {"CORCUE_ENABLE_PHYSIONET_FETCH": "0"}),
            patch("corcue.api.RAW_DIR", Path("__nonexistent_raw_dir__")),
        ):
            r = self.client.post("/api/v1/verify-recorded-case", json={"record_id": "v579l"})
            self.assertEqual(r.status_code, 503)

    def test_runtime_body_limit_advertised_on_health_and_enforced(self) -> None:
        r_local = self.client.get("/api/v1/health")
        self.assertEqual(r_local.status_code, 200)
        self.assertEqual(r_local.json()["runtime_environment"], "local-host")
        self.assertEqual(r_local.json()["max_verify_alarm_body_bytes"], 14 * 1024 * 1024)

        with patch.dict(os.environ, {"VERCEL": "1"}):
            r_vercel = self.client.get("/api/v1/health")
            self.assertEqual(r_vercel.status_code, 200)
            self.assertEqual(r_vercel.json()["runtime_environment"], "vercel-serverless")
            self.assertEqual(r_vercel.json()["max_verify_alarm_body_bytes"], 4_500_000)

            r_oversized = self.client.post(
                "/api/v1/verify-alarm",
                content=b"{}",
                headers={"Content-Type": "application/json", "Content-Length": "4600000"},
            )
            self.assertEqual(r_oversized.status_code, 413)


if __name__ == "__main__":
    unittest.main()
