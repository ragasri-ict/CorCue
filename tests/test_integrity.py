"""Tests for protocol/split integrity, leakage prevention, metrics, and safety rules."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import sys
import unittest

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from scripts.run_baselines import (
    CATEGORICAL_FEATURE_COLUMNS,
    FORBIDDEN_INPUT_COLUMNS,
    NUMERIC_FEATURE_COLUMNS,
    classify_baseline1_rule,
    compute_metrics,
)


class TestProtocolAndIntegrity(unittest.TestCase):
    def test_split_manifests_and_protocol_integrity(self) -> None:
        protocol_path = Path("protocol.json")
        dev_path = Path("data/manifests/dev_short_manifest.csv")
        hold_path = Path("data/manifests/holdout_long_manifest.csv")
        if not protocol_path.exists():
            self.skipTest("protocol.json not yet generated")

        proto = json.loads(protocol_path.read_text(encoding="utf-8"))
        dev_df = pd.read_csv(dev_path)
        hold_df = pd.read_csv(hold_path)

        self.assertEqual(len(dev_df), 375)
        self.assertEqual(len(hold_df), 375)
        self.assertTrue((dev_df["subset_suffix"] == "s").all())
        self.assertTrue((hold_df["subset_suffix"] == "l").all())
        self.assertEqual(len(set(dev_df["record_id"]) & set(hold_df["record_id"])), 0)

        dev_sha = hashlib.sha256(dev_path.read_bytes()).hexdigest()
        hold_sha = hashlib.sha256(hold_path.read_bytes()).hexdigest()
        self.assertEqual(dev_sha, proto["splits"]["development"]["manifest_sha256"])
        self.assertEqual(hold_sha, proto["splits"]["locked_holdout"]["manifest_sha256"])

    def test_no_forbidden_columns_in_model_features(self) -> None:
        used = set(NUMERIC_FEATURE_COLUMNS) | set(CATEGORICAL_FEATURE_COLUMNS)
        self.assertEqual(len(used & FORBIDDEN_INPUT_COLUMNS), 0)

    def test_metric_calculations_exact(self) -> None:
        # TP=3, FN=1, TN=4, FP=2 -> sens=0.75, spec=4/6=0.6667, score=(3+4)/(3+4+2+5*1)=7/14=0.5
        y_true = np.array([1, 1, 1, 1, 0, 0, 0, 0, 0, 0])
        y_pred = np.array([1, 1, 1, 0, 0, 0, 0, 0, 1, 1])
        m = compute_metrics(y_true, y_pred)
        self.assertEqual(m["tp"], 3)
        self.assertEqual(m["fn"], 1)
        self.assertEqual(m["tn"], 4)
        self.assertEqual(m["fp"], 2)
        self.assertEqual(m["sensitivity"], 0.75)
        self.assertEqual(m["specificity"], 0.6667)
        self.assertEqual(m["challenge_2015_score"], 0.5)

    def test_rate_disagreement_alone_never_flags_discordant_vt(self) -> None:
        # High ECG VT rate (160 bpm) + lower pulsatile rate (75 bpm, e.g. pulse deficit)
        # MUST NOT be classified as Discordant evidence — manual review.
        row = pd.Series(
            {
                "processing_ok": True,
                "alarm_type": "Ventricular_Tachycardia",
                "best_ecg_sqi_10s": 0.75,
                "best_ecg_sqi_30s": 0.75,
                "best_ecg_min_5beat_10s_bpm": 140.0,
                "best_ecg_min_5beat_30s_bpm": 140.0,
                "best_ecg_max_17beat_30s_bpm": 160.0,
                "best_ecg_max_pause_10s_sec": 0.4,
                "best_ecg_rr_cv_30s": 0.05,
                "best_ecg_vf_spectral_ratio_10s": 0.2,
                "best_pulsatile_sqi_10s": 0.75,
                "best_pulsatile_sqi_30s": 0.75,
                "best_pulsatile_rate_10s_bpm": 75.0,
                "best_pulsatile_rate_30s_bpm": 75.0,
                "best_pulsatile_max_pause_10s_sec": 0.8,
                "best_pulsatile_flatline_10s": 0.0,
                "best_pulsatile_source": "ABP",
                "abp_pulse_pressure_10s_mmhg": 40.0,
            }
        )
        state, pred, _ = classify_baseline1_rule(row)
        self.assertEqual(state, "Corroborating evidence")
        self.assertEqual(pred, 1)


if __name__ == "__main__":
    unittest.main()
