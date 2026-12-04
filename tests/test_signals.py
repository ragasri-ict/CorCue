"""Unit tests for signal-processing primitives, missingness, and invalid signals."""

from __future__ import annotations

import unittest
import numpy as np

from corcue.signals import (
    PRE_ALARM_SECONDS,
    _beat_template_sqi,
    _detect_ecg_peaks,
    _detect_pulsatile_peaks,
    _flatline_and_clipping,
    _rate_stats_from_peaks,
    _vf_spectral_ratio,
    extract_features_from_array,
)


def _make_ecg_and_pulse(fs: float = 250.0, duration_sec: float = 300.0, bpm: float = 72.0) -> tuple[np.ndarray, np.ndarray]:
    n = int(round(duration_sec * fs))
    t = np.arange(n) / fs
    step = int(round(60.0 / bpm * fs))
    ecg = np.zeros(n)
    for p in range(step // 2, n - 10, step):
        ecg[p - 3 : p + 4] = np.array([0.1, 0.4, 1.0, 1.5, 1.0, 0.3, -0.2])
    freq_hz = bpm / 60.0
    pleth = 0.5 + 0.3 * np.sin(2 * np.pi * freq_hz * t) + 0.08 * np.sin(4 * np.pi * freq_hz * t)
    return ecg, pleth


class TestSignalPrimitives(unittest.TestCase):
    def test_flatline_detection(self) -> None:
        fs = 250.0
        x = np.zeros(int(20 * fs))
        flat, clip = _flatline_and_clipping(x, fs)
        self.assertEqual(flat, 1.0)
        self.assertEqual(clip, 0.0)

    def test_clipping_detection(self) -> None:
        fs = 250.0
        t = np.arange(int(20 * fs)) / fs
        x = np.clip(5.0 * np.sin(2 * np.pi * 1.2 * t), -1.0, 1.0)
        _, clip = _flatline_and_clipping(x, fs)
        self.assertGreater(clip, 0.5)

    def test_pulsatile_rate_accuracy(self) -> None:
        fs = 250.0
        t = np.arange(int(20 * fs)) / fs
        ppg = np.sin(2 * np.pi * 1.25 * t) + 0.3 * np.sin(2 * np.pi * 2.5 * t)
        peaks = _detect_pulsatile_peaks(ppg, fs)
        med_hr, _, _, max_pause, _, _ = _rate_stats_from_peaks(peaks, fs, len(ppg))
        self.assertIsNotNone(med_hr)
        self.assertAlmostEqual(med_hr, 75.0, delta=1.5)
        self.assertLess(max_pause, 1.2)

    def test_ecg_qrs_rate_and_sqi(self) -> None:
        fs = 250.0
        ecg, _ = _make_ecg_and_pulse(fs=fs, duration_sec=20.0, bpm=60.0)
        peaks = _detect_ecg_peaks(ecg, fs)
        med_hr, _, _, _, _, _ = _rate_stats_from_peaks(peaks, fs, len(ecg))
        sqi = _beat_template_sqi(ecg, peaks, fs)
        self.assertIsNotNone(med_hr)
        self.assertAlmostEqual(med_hr, 60.0, delta=1.5)
        self.assertGreater(sqi, 0.8)

    def test_vf_spectral_ratio_distinguishes_oscillation(self) -> None:
        fs = 250.0
        t = np.arange(int(10 * fs)) / fs
        vf_like = np.sin(2 * np.pi * 5.0 * t)
        slow = np.sin(2 * np.pi * 1.0 * t)
        self.assertGreater(_vf_spectral_ratio(vf_like, fs), 0.7)
        self.assertLess(_vf_spectral_ratio(slow, fs), 0.1)

    def test_missing_channels_represented_explicitly(self) -> None:
        fs = 250.0
        ecg, pleth = _make_ecg_and_pulse(fs=fs, duration_sec=60.0, bpm=72.0)
        mat = np.column_stack([ecg, pleth])
        feats = extract_features_from_array(mat, ["II", "PLETH"], fs, "test_no_abp", "Tachycardia")
        self.assertTrue(feats.processing_ok)
        self.assertTrue(feats.pleth_present)
        self.assertFalse(feats.abp_present)
        self.assertEqual(feats.usable_pulsatile_10s_count, 1)
        self.assertEqual(feats.usable_pulsatile_30s_count, 1)
        self.assertIsNone(feats.abp_sqi_10s)
        self.assertIsNone(feats.abp_rate_10s_bpm)
        self.assertIsNone(feats.abp_pulse_pressure_10s_mmhg)
        self.assertIsNone(feats.abp_pleth_rate_diff_30s_bpm)

        # Missing both pulsatile channels
        feats_no_puls = extract_features_from_array(
            ecg[:, None], ["II"], fs, "test_no_puls", "Asystole"
        )
        self.assertTrue(feats_no_puls.processing_ok)
        self.assertFalse(feats_no_puls.pleth_present)
        self.assertFalse(feats_no_puls.abp_present)
        self.assertEqual(feats_no_puls.usable_pulsatile_10s_count, 0)
        self.assertIsNone(feats_no_puls.best_pulsatile_source)
        self.assertIsNone(feats_no_puls.ecg_pulsatile_rate_diff_10s_bpm)

    def test_invalid_signals_handled_gracefully(self) -> None:
        fs = 250.0
        # All-NaN channel alongside valid ECG
        ecg, _ = _make_ecg_and_pulse(fs=fs, duration_sec=30.0, bpm=70.0)
        nan_ch = np.full_like(ecg, np.nan)
        feats_nan = extract_features_from_array(
            np.column_stack([ecg, nan_ch]), ["II", "ABP"], fs, "test_nan", "Bradycardia"
        )
        self.assertTrue(feats_nan.processing_ok)
        self.assertTrue(feats_nan.abp_present)
        self.assertEqual(feats_nan.abp_sqi_10s, 0.0)
        self.assertEqual(feats_nan.abp_flatline_10s, 1.0)
        self.assertIsNone(feats_nan.abp_rate_10s_bpm)
        self.assertEqual(feats_nan.usable_pulsatile_10s_count, 0)

        # Too short / invalid fs
        feats_bad = extract_features_from_array(np.zeros((10, 2)), ["II", "PLETH"], 0.0, "bad", "Asystole")
        self.assertFalse(feats_bad.processing_ok)
        self.assertIsNotNone(feats_bad.error_message)

    def test_post_alarm_leakage_impossible(self) -> None:
        fs = 250.0
        ecg_300, pleth_300 = _make_ecg_and_pulse(fs=fs, duration_sec=PRE_ALARM_SECONDS, bpm=75.0)
        mat_300 = np.column_stack([ecg_300, pleth_300])
        feats_300 = extract_features_from_array(mat_300, ["II", "PLETH"], fs, "leak_test", "Tachycardia")

        # Append 30s post-alarm garbage (NaNs + massive spikes)
        post_garbage = np.full((int(30 * fs), 2), np.nan)
        post_garbage[:100, :] = 1e6
        mat_330 = np.vstack([mat_300, post_garbage])
        feats_330 = extract_features_from_array(mat_330, ["II", "PLETH"], fs, "leak_test", "Tachycardia")

        self.assertEqual(feats_300.samples_used, int(PRE_ALARM_SECONDS * fs))
        self.assertEqual(feats_300.to_dict(), feats_330.to_dict())

    def test_deterministic_feature_extraction(self) -> None:
        fs = 250.0
        ecg, pleth = _make_ecg_and_pulse(fs=fs, duration_sec=60.0, bpm=84.0)
        mat = np.column_stack([ecg, pleth])
        f1 = extract_features_from_array(mat, ["II", "PLETH"], fs, "det_1", "Bradycardia")
        f2 = extract_features_from_array(mat, ["II", "PLETH"], fs, "det_1", "Bradycardia")
        self.assertEqual(f1.to_dict(), f2.to_dict())


if __name__ == "__main__":
    unittest.main()
