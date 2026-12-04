"""Shared deterministic in-memory signal corruption perturbations for Challenge CorCue.

Used identically by offline resilience benchmarking (`scripts/run_resilience_stress.py`)
and live FastAPI runtime challenge inference (`/api/v1/challenge-corcue`).
"""

from __future__ import annotations

import numpy as np

ECG_NAMES = {"I", "II", "III", "AVR", "AVL", "AVF", "V", "V1", "V2", "V3", "V4", "V5", "V6", "MCL"}

PERTURBATIONS: list[tuple[str, str, str]] = [
    ("clean", "Clean Pre-Alarm Recording (Reference)", "Unperturbed [0, 300)s holdout waveforms"),
    ("ppg_removed", "PPG (PLETH) Channel Removed", "Explicitly removes photoplethysmography channel"),
    ("abp_removed", "ABP Channel Removed", "Explicitly removes arterial blood pressure channel"),
    ("all_pulsatile_removed", "All Pulsatile Channels Removed (ECG-Only)", "Drops both PLETH and ABP across all 375 episodes"),
    ("primary_ecg_lead_removed", "Primary ECG Lead Lost", "Drops first ECG lead (flatlines onset if single-lead)"),
    ("ecg_gaussian_noise_30s", "ECG Sensor Noise (sigma=0.35 mV, [270–300]s)", "Additive Gaussian motion/EMG noise on all ECG leads"),
    ("ecg_adc_clipping_15s", "ECG Rail Clipping (+/-0.30 mV, [285–300]s)", "Simulates amplifier saturation prior to alarm onset"),
    ("pulsatile_flatline_onset_10s", "Pulsatile Sensor Detachment ([290–300]s Flatline)", "Flatlines PLETH and ABP during EC13 onset window"),
    ("nan_burst_dropout_20pct_15s", "20% Telemetry Burst NaN Dropout ([285–300]s)", "Deterministic random missing sample bursts across active channels"),
]

PERTURBATION_META = {mode: (title, desc) for mode, title, desc in PERTURBATIONS}


def apply_synthetic_perturbation(
    sig: np.ndarray,
    names: list[str],
    units: list[str],
    fs: float,
    mode: str,
    seed: int = 1337,
) -> tuple[np.ndarray, list[str], list[str]]:
    """Apply deterministic synthetic sensor dropout or corruption strictly in memory."""
    x = sig.copy()
    nm = list(names)
    un = list(units)
    rng = np.random.default_rng(seed)

    if mode == "clean":
        return x, nm, un
    if mode == "ppg_removed":
        keep = [i for i, c in enumerate(nm) if c.upper() != "PLETH"]
        return x[:, keep], [nm[i] for i in keep], [un[i] for i in keep]
    if mode == "abp_removed":
        keep = [i for i, c in enumerate(nm) if c.upper() != "ABP"]
        return x[:, keep], [nm[i] for i in keep], [un[i] for i in keep]
    if mode == "all_pulsatile_removed":
        keep = [i for i, c in enumerate(nm) if c.upper() not in ("PLETH", "ABP")]
        return x[:, keep], [nm[i] for i in keep], [un[i] for i in keep]
    if mode == "primary_ecg_lead_removed":
        ecg_idxs = [i for i, c in enumerate(nm) if c.upper() in ECG_NAMES]
        if len(ecg_idxs) > 1:
            drop_i = ecg_idxs[0]
            keep = [i for i in range(len(nm)) if i != drop_i]
            return x[:, keep], [nm[i] for i in keep], [un[i] for i in keep]
        if ecg_idxs:
            x[-int(round(10.0 * fs)) :, ecg_idxs[0]] = 0.0
        return x, nm, un
    if mode == "ecg_gaussian_noise_30s":
        n30 = int(round(30.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() in ECG_NAMES:
                x[-n30:, i] = x[-n30:, i] + rng.normal(0.0, 0.35, size=n30)
        return x, nm, un
    if mode == "ecg_adc_clipping_15s":
        n15 = int(round(15.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() in ECG_NAMES:
                seg = x[-n15:, i]
                med = float(np.nanmedian(seg)) if np.isfinite(seg).any() else 0.0
                x[-n15:, i] = np.clip(seg, med - 0.30, med + 0.30)
        return x, nm, un
    if mode == "pulsatile_flatline_onset_10s":
        n10 = int(round(10.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() in ("PLETH", "ABP"):
                val = float(np.nanmedian(x[-n10:, i])) if np.isfinite(x[-n10:, i]).any() else 0.0
                x[-n10:, i] = val
        return x, nm, un
    if mode == "nan_burst_dropout_20pct_15s":
        n15 = int(round(15.0 * fs))
        for i, c in enumerate(nm):
            if c.upper() != "RESP":
                mask = rng.random(n15) < 0.20
                x[-n15:, i][mask] = np.nan
        return x, nm, un
    raise ValueError(f"Unknown perturbation mode: {mode!r}")
