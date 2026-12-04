"""Tests for Phase 2 frozen model, uncertainty policy, and FastAPI inference contract."""

from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest

import numpy as np
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corcue.api import app
from corcue.policy import apply_hybrid_policy, assess_evidence_sufficiency
from corcue.signals import PRE_ALARM_SECONDS
from tests.test_signals import _make_ecg_and_pulse


class TestPhase2ModelAndAPI(unittest.TestCase):
    def test_policy_abstains_on_poor_quality(self) -> None:
        row = {
            "processing_ok": True,
            "alarm_type": "Ventricular_Tachycardia",
            "best_ecg_sqi_10s": 0.12,
            "best_ecg_sqi_30s": 0.15,
            "best_pulsatile_sqi_10s": 0.10,
            "usable_pulsatile_10s_count": 0,
            "abp_present": False,
            "pleth_present": True,
        }
        sufficient, _, warnings = assess_evidence_sufficiency(row)
        self.assertFalse(sufficient)
        self.assertTrue(any("ABP" in w for w in warnings))
        dec = apply_hybrid_policy(row, model_prob=0.10, threshold=0.3736, enable_quality_gate=True)
        self.assertEqual(dec.status, "Insufficient evidence — manual review")
        self.assertEqual(dec.binary_for_eval, 1)

    def test_asystole_pause_guard_retains_alarm(self) -> None:
        row = {
            "processing_ok": True,
            "alarm_type": "Asystole",
            "best_ecg_sqi_10s": 0.70,
            "best_ecg_sqi_30s": 0.70,
            "best_pulsatile_sqi_10s": 0.65,
            "usable_pulsatile_10s_count": 1,
            "abp_present": False,
            "pleth_present": True,
            "ecg_min_lead_max_pause_15s_sec": 4.2,
            "best_pulsatile_max_pause_15s_sec": 1.1,
        }
        dec = apply_hybrid_policy(row, model_prob=0.05, threshold=0.3736, enable_quality_gate=True)
        self.assertEqual(dec.status, "Corroborating evidence")
        self.assertEqual(dec.binary_for_eval, 1)

    def test_fastapi_health_and_verify_contract(self) -> None:
        client = TestClient(app)
        h = client.get("/api/v1/health")
        self.assertEqual(h.status_code, 200)
        h_json = h.json()
        self.assertEqual(h_json["model_id"], "corcue-hybrid-rf-v1.2.0")

        fs = 250.0
        ecg, pleth = _make_ecg_and_pulse(fs=fs, duration_sec=300.0, bpm=72.0)
        payload = {
            "record_id": "synthetic_contract_check",
            "alarm_type": "Bradycardia",
            "sampling_rate_hz": fs,
            "alarm_trigger_offset_sec": 300.0,
            "channels": [
                {"name": "II", "unit": "mV", "samples": ecg.tolist()},
                {"name": "PLETH", "unit": "NU", "samples": pleth.tolist()},
            ],
        }
        resp = client.post("/api/v1/verify-alarm", json=payload)
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn(
            data["status"],
            {
                "Corroborating evidence",
                "Discordant evidence — manual review",
                "Insufficient evidence — manual review",
            },
        )
        self.assertTrue(data["provenance"]["pre_alarm_boundary_enforced"])
        self.assertEqual(data["provenance"]["samples_used"], int(300 * fs))
        abp_items = [c for c in data["channel_assessments"] if c["channel_name"] == "ABP"]
        self.assertEqual(len(abp_items), 1)
        self.assertFalse(abp_items[0]["present"])
        self.assertIsNone(abp_items[0]["sqi_10s"])

    def test_frozen_model_config_hash_matches_protocol(self) -> None:
        cfg = json.loads(Path("models/final_corcue_v1/model_config.json").read_text(encoding="utf-8"))
        proto = json.loads(Path("protocol.json").read_text(encoding="utf-8"))
        self.assertEqual(cfg["provenance"]["dev_manifest_sha256"], proto["splits"]["development"]["manifest_sha256"])
        self.assertEqual(cfg["provenance"]["holdout_manifest_sha256"], proto["splits"]["locked_holdout"]["manifest_sha256"])


if __name__ == "__main__":
    unittest.main()
