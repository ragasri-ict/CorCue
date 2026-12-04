"""Physiological signal-processing pipeline for Corcue (v1.2.0).

Strictly enforces the Challenge 2015 pre-alarm boundary: only samples in
[0, 300.0) seconds (first 75,000 samples at 250 Hz) are accessed.

Extracts alarm-centered multi-window features over trailing 10s ([290, 300]s),
15s ([285, 300]s boundary-spanning onset), 30s ([270, 300]s), and 60s ([240, 300]s),
plus baseline hemodynamic comparison ([240, 270]s vs [285, 300]s).

Missing physiological channels are represented explicitly as None / False and
are never imputed or fabricated.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy import signal
import wfdb


PRE_ALARM_SECONDS = 300.0
WINDOW_10S = 10.0   # [290, 300]s — ANSI/AAMI EC13 alarm onset window
WINDOW_15S = 15.0   # [285, 300]s — captures 4s pauses straddling 290s
WINDOW_30S = 30.0   # [270, 300]s — immediate pre-alarm rhythm context
WINDOW_60S = 60.0   # [240, 300]s — short-term hemodynamic/rate baseline
FEATURE_SCHEMA_VERSION = "1.2.0"

PERMITTED_OUTPUT_STATES = (
    "Corroborating evidence",
    "Discordant evidence — manual review",
    "Insufficient evidence — manual review",
)


@dataclass
class WindowStats:
    sqi: float | None
    rate_bpm: float | None
    min_5beat_bpm: float | None
    max_17beat_bpm: float | None
    max_pause_sec: float | None
    rr_cv: float | None
    rmssd_ms: float | None
    flatline_frac: float | None
    clipping_frac: float | None
    nan_frac: float
    n_peaks: int
    abp_systolic_med_mmhg: float | None = None
    abp_diastolic_med_mmhg: float | None = None
    abp_pulse_pressure_mmhg: float | None = None
    vf_spectral_ratio: float | None = None
    qrs_width_ms: float | None = None
    hf_spike_ratio: float | None = None
    crest_factor: float | None = None


@dataclass
class RecordFeatures:
    record_id: str
    alarm_type: str
    fs: float
    samples_used: int
    duration_used_sec: float
    ecg_lead_count: int
    ecg_leads_present: str
    pleth_present: bool
    abp_present: bool
    usable_pulsatile_10s_count: int
    usable_pulsatile_30s_count: int
    # Best ECG across alarm-centered horizons (10s, 30s, 60s)
    best_ecg_sqi_10s: float | None
    best_ecg_sqi_30s: float | None
    best_ecg_sqi_60s: float | None
    best_ecg_rate_10s_bpm: float | None
    best_ecg_rate_30s_bpm: float | None
    best_ecg_rate_60s_bpm: float | None
    best_ecg_rate_delta_10v60_bpm: float | None
    best_ecg_min_5beat_10s_bpm: float | None
    best_ecg_min_5beat_30s_bpm: float | None
    best_ecg_max_17beat_30s_bpm: float | None
    best_ecg_max_17beat_60s_bpm: float | None
    best_ecg_max_pause_10s_sec: float | None
    best_ecg_max_pause_30s_sec: float | None
    best_ecg_rr_cv_30s: float | None
    best_ecg_rmssd_30s_ms: float | None
    best_ecg_vf_spectral_ratio_10s: float | None
    best_ecg_flatline_10s: float | None
    best_ecg_clipping_10s: float | None
    # Refined v1.2.0 ECG cross-lead, pause, QRS morphology, & artifact features
    ecg_min_lead_max_pause_15s_sec: float | None
    ecg_max_lead_max_pause_15s_sec: float | None
    ecg_lead_sqi_diff_15s: float | None
    ecg_lead_rate_diff_15s_bpm: float | None
    ecg_second_lead_max_17beat_30s_bpm: float | None
    best_ecg_qrs_width_15s_ms: float | None
    best_ecg_hf_spike_ratio_15s: float | None
    best_ecg_crest_factor_15s: float | None
    best_ecg_morph_shift_onset_vs_base: float | None
    best_ecg_nan_frac_15s: float | None
    # PLETH across 10s, 30s, 60s + transient collapse
    pleth_sqi_10s: float | None
    pleth_sqi_30s: float | None
    pleth_sqi_60s: float | None
    pleth_rate_10s_bpm: float | None
    pleth_rate_30s_bpm: float | None
    pleth_rate_60s_bpm: float | None
    pleth_max_pause_10s_sec: float | None
    pleth_max_pause_30s_sec: float | None
    pleth_flatline_10s: float | None
    pleth_clipping_10s: float | None
    pleth_min4s_amp_ratio_15vbase: float | None
    # ABP across 10s, 30s, 60s + transient collapse
    abp_sqi_10s: float | None
    abp_sqi_30s: float | None
    abp_sqi_60s: float | None
    abp_rate_10s_bpm: float | None
    abp_rate_30s_bpm: float | None
    abp_rate_60s_bpm: float | None
    abp_max_pause_10s_sec: float | None
    abp_max_pause_30s_sec: float | None
    abp_systolic_10s_mmhg: float | None
    abp_pulse_pressure_10s_mmhg: float | None
    abp_pulse_pressure_60s_mmhg: float | None
    abp_pp_ratio_10v60: float | None
    abp_min4s_pp_ratio_15vbase: float | None
    abp_flatline_10s: float | None
    abp_clipping_10s: float | None
    # Best pulsatile summary across horizons
    best_pulsatile_source: str | None
    best_pulsatile_sqi_10s: float | None
    best_pulsatile_sqi_30s: float | None
    best_pulsatile_rate_10s_bpm: float | None
    best_pulsatile_rate_30s_bpm: float | None
    best_pulsatile_rate_60s_bpm: float | None
    best_pulsatile_rate_delta_10v60_bpm: float | None
    best_pulsatile_max_pause_10s_sec: float | None
    best_pulsatile_max_pause_15s_sec: float | None
    best_pulsatile_max_pause_30s_sec: float | None
    best_pulsatile_flatline_10s: float | None
    best_pulsatile_nan_frac_15s: float | None
    # Cross-signal comparisons (explicitly None if unavailable)
    ecg_pulsatile_rate_diff_10s_bpm: float | None
    ecg_pulsatile_rate_diff_30s_bpm: float | None
    ecg_pulsatile_sqi_diff_15s: float | None
    abp_pleth_rate_diff_30s_bpm: float | None
    processing_ok: bool
    error_message: str | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _bandpass(x: np.ndarray, fs: float, low_hz: float, high_hz: float, order: int = 2) -> np.ndarray:
    if len(x) < 16 or fs <= 0:
        return x.copy()
    nyq = 0.5 * fs
    low = max(low_hz / nyq, 1e-4)
    high = min(high_hz / nyq, 0.99)
    if low >= high:
        return x.copy()
    sos = signal.butter(order, [low, high], btype="bandpass", output="sos")
    return signal.sosfiltfilt(sos, x)


def _flatline_and_clipping(x: np.ndarray, fs: float) -> tuple[float, float]:
    """Estimate flatline fraction (0.25s blocks) and rail-clipping fraction."""
    if len(x) < int(max(fs, 10)) or not np.isfinite(x).all():
        return 1.0, 0.0
    sig_std = float(np.std(x))
    if sig_std < 1e-7:
        return 1.0, 0.0

    win = max(int(0.25 * fs), 10)
    n_blocks = len(x) // win
    if n_blocks == 0:
        return 0.0, 0.0
    blocks = x[: n_blocks * win].reshape(n_blocks, win)
    ptp = np.ptp(blocks, axis=1)
    flat_thresh = max(1e-5, 0.01 * sig_std)
    flat_frac = float(np.mean(ptp < flat_thresh))

    dx = np.abs(np.diff(x, prepend=x[0]))
    xmin, xmax = float(np.min(x)), float(np.max(x))
    span = xmax - xmin
    if span < 1e-7:
        return 1.0, 0.0
    tol = 0.002 * span
    pinned = ((x <= xmin + tol) | (x >= xmax - tol)) & (dx <= 1e-5 * span)
    clip_frac = float(np.mean(pinned))
    return flat_frac, clip_frac


def _detect_ecg_peaks(x: np.ndarray, fs: float) -> np.ndarray:
    """Pan-Tompkins-inspired QRS detector (5-20 Hz bandpass, derivative, squaring, 120ms MWI)."""
    if len(x) < int(fs):
        return np.array([], dtype=int)
    clean = _bandpass(x, fs, 5.0, 20.0, order=2)
    diff = np.diff(clean, prepend=clean[0])
    sq = diff ** 2
    win = max(int(0.12 * fs), 5)
    mwi = np.convolve(sq, np.ones(win) / win, mode="same")
    robust_scale = float(np.percentile(mwi, 95))
    if robust_scale <= 1e-12:
        return np.array([], dtype=int)
    min_dist = max(int(0.22 * fs), 1)
    prominence = max(0.12 * robust_scale, 1e-10)
    peaks, _ = signal.find_peaks(mwi, distance=min_dist, prominence=prominence)
    return peaks


def _detect_pulsatile_peaks(x: np.ndarray, fs: float) -> np.ndarray:
    """Detect systolic peaks in PLETH or ABP waveform (0.5-8 Hz bandpass)."""
    if len(x) < int(fs):
        return np.array([], dtype=int)
    clean = _bandpass(x, fs, 0.5, 8.0, order=2)
    q75, q25 = np.percentile(clean, [75, 25])
    iqr = float(q75 - q25)
    if iqr <= 1e-9:
        return np.array([], dtype=int)
    min_dist = max(int(0.24 * fs), 1)
    prom = 0.35 * iqr
    peaks, _ = signal.find_peaks(clean, distance=min_dist, prominence=prom)
    return peaks


def _median_beat_template(x_filt: np.ndarray, peaks: np.ndarray, fs: float) -> tuple[np.ndarray | None, float]:
    """Return median beat template and median Pearson correlation SQI."""
    if len(peaks) < 3:
        return None, 0.0
    half_w = int(0.20 * fs)
    valid_peaks = [p for p in peaks if p - half_w >= 0 and p + half_w < len(x_filt)]
    if len(valid_peaks) < 3:
        return None, 0.0
    segments = np.array([x_filt[p - half_w : p + half_w] for p in valid_peaks])
    template = np.median(segments, axis=0)
    t_centered = template - np.mean(template)
    t_norm = float(np.linalg.norm(t_centered))
    if t_norm < 1e-9:
        return None, 0.0
    corrs = []
    for seg in segments:
        s_c = seg - np.mean(seg)
        s_n = float(np.linalg.norm(s_c))
        if s_n > 1e-9:
            corrs.append(float(np.dot(s_c, t_centered) / (s_n * t_norm)))
    if not corrs:
        return None, 0.0
    return template, float(np.clip(np.median(corrs), 0.0, 1.0))


def _beat_template_sqi(x_filt: np.ndarray, peaks: np.ndarray, fs: float) -> float:
    _, sqi = _median_beat_template(x_filt, peaks, fs)
    return sqi


def _estimate_qrs_width_ms(template: np.ndarray | None, fs: float) -> float | None:
    """Estimate QRS complex width (ms) from full-width at 30% peak amplitude of median template."""
    if template is None or len(template) < 5 or fs <= 0:
        return None
    centered = np.abs(template - np.median(template))
    peak_amp = float(np.max(centered))
    if peak_amp < 1e-6:
        return None
    above = np.where(centered >= 0.30 * peak_amp)[0]
    if len(above) == 0:
        return None
    width_samples = int(above[-1] - above[0] + 1)
    return float(width_samples * 1000.0 / fs)


def _vf_spectral_ratio(x: np.ndarray, fs: float) -> float:
    """Ratio of power in 3-9 Hz band (typical VF/flutter) to 0.5-30 Hz band."""
    if len(x) < int(3 * fs) or not np.isfinite(x).all():
        return 0.0
    freqs, psd = signal.welch(x, fs=fs, nperseg=min(len(x), int(4 * fs)))
    tot = float(np.sum(psd[(freqs >= 0.5) & (freqs <= 30.0)]))
    if tot <= 1e-12:
        return 0.0
    vf_band = float(np.sum(psd[(freqs >= 3.0) & (freqs <= 9.0)]))
    return float(np.clip(vf_band / tot, 0.0, 1.0))


def _hf_spike_and_crest(x: np.ndarray, fs: float) -> tuple[float, float]:
    """Estimate high-frequency spike power ratio (25-45 Hz) and crest factor (max |x| / RMS)."""
    if len(x) < int(2 * fs) or not np.isfinite(x).all():
        return 0.0, 0.0
    xc = x - np.median(x)
    rms = float(np.sqrt(np.mean(xc ** 2)))
    crest = float(np.max(np.abs(xc)) / rms) if rms > 1e-9 else 0.0
    freqs, psd = signal.welch(xc, fs=fs, nperseg=min(len(xc), int(4 * fs)))
    tot = float(np.sum(psd[(freqs >= 0.5) & (freqs <= 45.0)]))
    if tot <= 1e-12:
        return 0.0, crest
    hf = float(np.sum(psd[(freqs >= 25.0) & (freqs <= 45.0)]))
    return float(np.clip(hf / tot, 0.0, 1.0)), crest


def _rate_stats_from_peaks(
    peaks: np.ndarray, fs: float, window_len_samples: int
) -> tuple[float | None, float | None, float | None, float | None, float | None, float | None]:
    """Compute median HR, min 5-beat HR, max 17-beat HR, max pause, RR CV, RMSSD."""
    if window_len_samples <= 0 or fs <= 0:
        return None, None, None, None, None, None
    if len(peaks) < 2:
        max_pause = float(window_len_samples) / fs
        return None, None, None, max_pause, None, None

    rr_sec = np.diff(peaks) / fs
    leading_gap = float(peaks[0]) / fs
    trailing_gap = float(window_len_samples - peaks[-1]) / fs
    max_pause = float(max(np.max(rr_sec), leading_gap, trailing_gap))

    plausible_rr = rr_sec[(rr_sec >= 0.22) & (rr_sec <= 3.5)]
    if len(plausible_rr) == 0:
        return None, None, None, max_pause, None, None

    hr_beats = 60.0 / plausible_rr
    med_hr = float(np.median(hr_beats))

    if len(plausible_rr) >= 4:
        win5 = np.convolve(plausible_rr, np.ones(4) / 4.0, mode="valid")
        min_5beat_hr = float(np.min(60.0 / win5))
    else:
        min_5beat_hr = float(np.mean(hr_beats))

    if len(plausible_rr) >= 16:
        win17 = np.convolve(plausible_rr, np.ones(16) / 16.0, mode="valid")
        max_17beat_hr = float(np.max(60.0 / win17))
    else:
        max_17beat_hr = float(np.max(hr_beats)) if len(plausible_rr) >= 4 else med_hr

    rr_mean = float(np.mean(plausible_rr))
    rr_cv = float(np.std(plausible_rr) / rr_mean) if rr_mean > 0 else None
    if len(plausible_rr) >= 2:
        diffs_ms = np.diff(plausible_rr) * 1000.0
        rmssd_ms = float(np.sqrt(np.mean(diffs_ms ** 2)))
    else:
        rmssd_ms = None

    return med_hr, min_5beat_hr, max_17beat_hr, max_pause, rr_cv, rmssd_ms


def _analyze_window(sig_win: np.ndarray, name: str, fs: float) -> WindowStats:
    """Extract physiological stats from one trailing alarm-centered window."""
    if len(sig_win) < int(max(fs, 10)):
        return WindowStats(
            sqi=0.0,
            rate_bpm=None,
            min_5beat_bpm=None,
            max_17beat_bpm=None,
            max_pause_sec=None,
            rr_cv=None,
            rmssd_ms=None,
            flatline_frac=1.0,
            clipping_frac=0.0,
            nan_frac=1.0,
            n_peaks=0,
        )

    finite_mask = np.isfinite(sig_win)
    finite_frac = float(np.mean(finite_mask))
    nan_frac = 1.0 - finite_frac
    if finite_frac < 0.90:
        return WindowStats(
            sqi=0.0,
            rate_bpm=None,
            min_5beat_bpm=None,
            max_17beat_bpm=None,
            max_pause_sec=None,
            rr_cv=None,
            rmssd_ms=None,
            flatline_frac=1.0,
            clipping_frac=0.0,
            nan_frac=nan_frac,
            n_peaks=0,
        )

    if finite_frac < 1.0:
        idx = np.arange(len(sig_win))
        sig_clean = np.interp(idx, idx[finite_mask], sig_win[finite_mask])
    else:
        sig_clean = sig_win

    flat_frac, clip_frac = _flatline_and_clipping(sig_clean, fs)
    flat_frac = float(np.clip(max(flat_frac, nan_frac), 0.0, 1.0))
    upper = name.upper()
    is_abp = upper == "ABP"
    is_pulsatile = is_abp or upper == "PLETH"

    if is_pulsatile:
        peaks = _detect_pulsatile_peaks(sig_clean, fs)
        sig_filt = _bandpass(sig_clean, fs, 0.5, 8.0, order=2)
    else:
        peaks = _detect_ecg_peaks(sig_clean, fs)
        sig_filt = _bandpass(sig_clean, fs, 0.5, 35.0, order=2)

    template, sqi = _median_beat_template(sig_filt, peaks, fs)
    sqi = float(np.clip(sqi * (1.0 - max(flat_frac, clip_frac)), 0.0, 1.0))

    rate, min5, max17, max_pause, rr_cv, rmssd = _rate_stats_from_peaks(peaks, fs, len(sig_clean))

    abp_sys = abp_dia = abp_pp = None
    if is_abp and len(peaks) >= 2 and flat_frac < 0.8:
        sys_vals = sig_clean[peaks]
        dia_vals = [float(np.min(sig_clean[a:b])) for a, b in zip(peaks[:-1], peaks[1:])]
        abp_sys = float(np.median(sys_vals))
        abp_dia = float(np.median(dia_vals)) if dia_vals else None
        abp_pp = float(abp_sys - abp_dia) if abp_dia is not None else None
        if abp_pp is not None and abp_pp < 8.0:
            sqi = min(sqi, 0.15)

    vf_ratio = _vf_spectral_ratio(sig_clean, fs) if not is_pulsatile else None
    qrs_width = _estimate_qrs_width_ms(template, fs) if not is_pulsatile else None
    hf_ratio, crest = _hf_spike_and_crest(sig_clean, fs) if not is_pulsatile else (None, None)

    return WindowStats(
        sqi=sqi,
        rate_bpm=rate,
        min_5beat_bpm=min5,
        max_17beat_bpm=max17,
        max_pause_sec=max_pause,
        rr_cv=rr_cv,
        rmssd_ms=rmssd,
        flatline_frac=flat_frac,
        clipping_frac=clip_frac,
        nan_frac=nan_frac,
        n_peaks=int(len(peaks)),
        abp_systolic_med_mmhg=abp_sys,
        abp_diastolic_med_mmhg=abp_dia,
        abp_pulse_pressure_mmhg=abp_pp,
        vf_spectral_ratio=vf_ratio,
        qrs_width_ms=qrs_width,
        hf_spike_ratio=hf_ratio,
        crest_factor=crest,
    )


def _analyze_channel_multiwindow(sig: np.ndarray, name: str, fs: float) -> dict[int, WindowStats]:
    """Analyze trailing 10s, 15s, 30s, and 60s windows strictly ending at pre-alarm boundary."""
    out: dict[int, WindowStats] = {}
    for sec in (10, 15, 30, 60):
        n_win = min(len(sig), int(round(sec * fs)))
        out[sec] = _analyze_window(sig[-n_win:] if n_win > 0 else sig, name, fs)
    return out


def _transient_pulsatile_collapse_ratio(sig: np.ndarray, fs: float) -> float | None:
    """Compute min 4s pulse-amplitude (IQR/ptp) in [285, 300]s vs median in [240, 270]s."""
    n_base_start = max(0, len(sig) - int(round(60.0 * fs)))
    n_base_end = max(0, len(sig) - int(round(30.0 * fs)))
    n_onset_start = max(0, len(sig) - int(round(15.0 * fs)))
    if n_base_end - n_base_start < int(10 * fs) or len(sig) - n_onset_start < int(6 * fs):
        return None
    base_seg = sig[n_base_start:n_base_end]
    onset_seg = sig[n_onset_start:]
    if np.mean(np.isfinite(base_seg)) < 0.90 or np.mean(np.isfinite(onset_seg)) < 0.90:
        return None
    base_clean = base_seg[np.isfinite(base_seg)]
    base_amp = float(np.percentile(base_clean, 95) - np.percentile(base_clean, 5))
    if base_amp < 1e-4:
        return None

    # Slide 4s window with 1s stride across the final 15s
    win_4s = int(round(4.0 * fs))
    step_1s = max(int(round(1.0 * fs)), 1)
    onset_amps = []
    for start in range(0, len(onset_seg) - win_4s + 1, step_1s):
        sub = onset_seg[start : start + win_4s]
        if np.all(np.isfinite(sub)):
            onset_amps.append(float(np.percentile(sub, 95) - np.percentile(sub, 5)))
    if not onset_amps:
        return None
    return float(np.clip(min(onset_amps) / base_amp, 0.0, 3.0))


def _ecg_onset_vs_baseline_morph_corr(sig: np.ndarray, fs: float) -> float | None:
    """Compare median QRS template in [285, 300]s vs [240, 270]s baseline."""
    n_base_start = max(0, len(sig) - int(round(60.0 * fs)))
    n_base_end = max(0, len(sig) - int(round(30.0 * fs)))
    n_onset_start = max(0, len(sig) - int(round(15.0 * fs)))
    if n_base_end - n_base_start < int(10 * fs) or len(sig) - n_onset_start < int(6 * fs):
        return None
    base_seg = sig[n_base_start:n_base_end]
    onset_seg = sig[n_onset_start:]
    if np.mean(np.isfinite(base_seg)) < 0.95 or np.mean(np.isfinite(onset_seg)) < 0.95:
        return None
    b_peaks = _detect_ecg_peaks(base_seg, fs)
    o_peaks = _detect_ecg_peaks(onset_seg, fs)
    b_filt = _bandpass(base_seg, fs, 0.5, 35.0, order=2)
    o_filt = _bandpass(onset_seg, fs, 0.5, 35.0, order=2)
    t_base, _ = _median_beat_template(b_filt, b_peaks, fs)
    t_onset, _ = _median_beat_template(o_filt, o_peaks, fs)
    if t_base is None or t_onset is None or len(t_base) != len(t_onset):
        return None
    tb = t_base - np.mean(t_base)
    to = t_onset - np.mean(t_onset)
    denom = float(np.linalg.norm(tb) * np.linalg.norm(to))
    if denom < 1e-9:
        return None
    return float(np.clip(np.dot(tb, to) / denom, -1.0, 1.0))


def _safe_diff(a: float | None, b: float | None, abs_val: bool = False) -> float | None:
    if a is None or b is None:
        return None
    d = float(a - b)
    return abs(d) if abs_val else d


def extract_features_from_array(
    sig_matrix: np.ndarray,
    sig_names: list[str],
    fs: float,
    record_id: str,
    alarm_type: str,
) -> RecordFeatures:
    """Extract alarm-centered multi-window features from an in-memory array.

    Truncates strictly to the first 300.0 seconds (PRE_ALARM_SECONDS) so any
    post-alarm samples passed in are never inspected.
    """
    if fs <= 0 or sig_matrix.ndim != 2 or sig_matrix.shape[0] < int(2 * fs):
        return _failed_record(record_id, alarm_type, "Invalid signal array or sampling rate")

    max_samples = min(int(round(PRE_ALARM_SECONDS * fs)), int(sig_matrix.shape[0]))
    sig_pre = sig_matrix[:max_samples, :]

    ecg_channels: list[tuple[str, int, dict[int, WindowStats]]] = []
    pleth_w: dict[int, WindowStats] | None = None
    pleth_idx: int | None = None
    abp_w: dict[int, WindowStats] | None = None
    abp_idx: int | None = None

    for idx, ch_name in enumerate(sig_names):
        if idx >= sig_pre.shape[1]:
            break
        w = _analyze_channel_multiwindow(sig_pre[:, idx], ch_name, fs)
        upper = ch_name.upper()
        if upper == "PLETH":
            pleth_w = w
            pleth_idx = idx
        elif upper == "ABP":
            abp_w = w
            abp_idx = idx
        elif upper != "RESP":
            ecg_channels.append((ch_name, idx, w))

    ecg_sorted = sorted(ecg_channels, key=lambda item: (item[2][30].sqi or 0.0), reverse=True)
    best_ecg_idx, best_ecg_w = (ecg_sorted[0][1], ecg_sorted[0][2]) if ecg_sorted else (None, None)
    second_ecg_w = ecg_sorted[1][2] if len(ecg_sorted) > 1 else None

    # Cross-lead ECG pause agreement & discrepancy in 15s onset window
    valid_pauses_15s = [
        item[2][15].max_pause_sec
        for item in ecg_channels
        if item[2][15].max_pause_sec is not None and item[2][15].nan_frac < 0.10
    ]
    min_lead_pause_15s = min(valid_pauses_15s) if valid_pauses_15s else None
    max_lead_pause_15s = max(valid_pauses_15s) if valid_pauses_15s else None

    ecg_sqi_diff_15s = (
        abs((best_ecg_w[15].sqi or 0.0) - (second_ecg_w[15].sqi or 0.0))
        if (best_ecg_w is not None and second_ecg_w is not None)
        else None
    )
    ecg_rate_diff_15s = _safe_diff(
        best_ecg_w[15].rate_bpm if best_ecg_w else None,
        second_ecg_w[15].rate_bpm if second_ecg_w else None,
        abs_val=True,
    )

    best_ecg_morph_corr = (
        _ecg_onset_vs_baseline_morph_corr(sig_pre[:, best_ecg_idx], fs)
        if best_ecg_idx is not None
        else None
    )
    pleth_collapse = _transient_pulsatile_collapse_ratio(sig_pre[:, pleth_idx], fs) if pleth_idx is not None else None
    abp_collapse = _transient_pulsatile_collapse_ratio(sig_pre[:, abp_idx], fs) if abp_idx is not None else None

    puls_candidates: list[tuple[str, dict[int, WindowStats]]] = []
    if abp_w is not None:
        puls_candidates.append(("ABP", abp_w))
    if pleth_w is not None:
        puls_candidates.append(("PLETH", pleth_w))

    def _is_usable(ws: WindowStats) -> bool:
        sqi_val = 0.0 if ws.sqi is None else ws.sqi
        flat_val = 1.0 if ws.flatline_frac is None else ws.flatline_frac
        return sqi_val >= 0.40 and flat_val < 0.50

    usable_10s = sum(1 for _, w in puls_candidates if _is_usable(w[10]))
    usable_30s = sum(1 for _, w in puls_candidates if _is_usable(w[30]))

    best_puls_src, best_puls_w = (
        max(
            puls_candidates,
            key=lambda item: (item[1][30].sqi or 0.0) + (0.05 if item[0] == "ABP" else 0.0),
        )
        if puls_candidates
        else (None, None)
    )

    abp_pp_10 = abp_w[10].abp_pulse_pressure_mmhg if abp_w else None
    abp_pp_60 = abp_w[60].abp_pulse_pressure_mmhg if abp_w else None
    abp_pp_ratio = (
        float(abp_pp_10 / abp_pp_60)
        if (abp_pp_10 is not None and abp_pp_60 is not None and abp_pp_60 > 1.0)
        else None
    )

    return RecordFeatures(
        record_id=record_id,
        alarm_type=alarm_type,
        fs=float(fs),
        samples_used=int(max_samples),
        duration_used_sec=float(max_samples) / float(fs),
        ecg_lead_count=len(ecg_channels),
        ecg_leads_present="|".join(name for name, _, _ in ecg_channels),
        pleth_present=pleth_w is not None,
        abp_present=abp_w is not None,
        usable_pulsatile_10s_count=int(usable_10s),
        usable_pulsatile_30s_count=int(usable_30s),
        best_ecg_sqi_10s=best_ecg_w[10].sqi if best_ecg_w else None,
        best_ecg_sqi_30s=best_ecg_w[30].sqi if best_ecg_w else None,
        best_ecg_sqi_60s=best_ecg_w[60].sqi if best_ecg_w else None,
        best_ecg_rate_10s_bpm=best_ecg_w[10].rate_bpm if best_ecg_w else None,
        best_ecg_rate_30s_bpm=best_ecg_w[30].rate_bpm if best_ecg_w else None,
        best_ecg_rate_60s_bpm=best_ecg_w[60].rate_bpm if best_ecg_w else None,
        best_ecg_rate_delta_10v60_bpm=_safe_diff(
            best_ecg_w[10].rate_bpm if best_ecg_w else None,
            best_ecg_w[60].rate_bpm if best_ecg_w else None,
        ),
        best_ecg_min_5beat_10s_bpm=best_ecg_w[10].min_5beat_bpm if best_ecg_w else None,
        best_ecg_min_5beat_30s_bpm=best_ecg_w[30].min_5beat_bpm if best_ecg_w else None,
        best_ecg_max_17beat_30s_bpm=best_ecg_w[30].max_17beat_bpm if best_ecg_w else None,
        best_ecg_max_17beat_60s_bpm=best_ecg_w[60].max_17beat_bpm if best_ecg_w else None,
        best_ecg_max_pause_10s_sec=best_ecg_w[10].max_pause_sec if best_ecg_w else None,
        best_ecg_max_pause_30s_sec=best_ecg_w[30].max_pause_sec if best_ecg_w else None,
        best_ecg_rr_cv_30s=best_ecg_w[30].rr_cv if best_ecg_w else None,
        best_ecg_rmssd_30s_ms=best_ecg_w[30].rmssd_ms if best_ecg_w else None,
        best_ecg_vf_spectral_ratio_10s=best_ecg_w[10].vf_spectral_ratio if best_ecg_w else None,
        best_ecg_flatline_10s=best_ecg_w[10].flatline_frac if best_ecg_w else None,
        best_ecg_clipping_10s=best_ecg_w[10].clipping_frac if best_ecg_w else None,
        ecg_min_lead_max_pause_15s_sec=min_lead_pause_15s,
        ecg_max_lead_max_pause_15s_sec=max_lead_pause_15s,
        ecg_lead_sqi_diff_15s=ecg_sqi_diff_15s,
        ecg_lead_rate_diff_15s_bpm=ecg_rate_diff_15s,
        ecg_second_lead_max_17beat_30s_bpm=second_ecg_w[30].max_17beat_bpm if second_ecg_w else None,
        best_ecg_qrs_width_15s_ms=best_ecg_w[15].qrs_width_ms if best_ecg_w else None,
        best_ecg_hf_spike_ratio_15s=best_ecg_w[15].hf_spike_ratio if best_ecg_w else None,
        best_ecg_crest_factor_15s=best_ecg_w[15].crest_factor if best_ecg_w else None,
        best_ecg_morph_shift_onset_vs_base=best_ecg_morph_corr,
        best_ecg_nan_frac_15s=best_ecg_w[15].nan_frac if best_ecg_w else None,
        pleth_sqi_10s=pleth_w[10].sqi if pleth_w else None,
        pleth_sqi_30s=pleth_w[30].sqi if pleth_w else None,
        pleth_sqi_60s=pleth_w[60].sqi if pleth_w else None,
        pleth_rate_10s_bpm=pleth_w[10].rate_bpm if pleth_w else None,
        pleth_rate_30s_bpm=pleth_w[30].rate_bpm if pleth_w else None,
        pleth_rate_60s_bpm=pleth_w[60].rate_bpm if pleth_w else None,
        pleth_max_pause_10s_sec=pleth_w[10].max_pause_sec if pleth_w else None,
        pleth_max_pause_30s_sec=pleth_w[30].max_pause_sec if pleth_w else None,
        pleth_flatline_10s=pleth_w[10].flatline_frac if pleth_w else None,
        pleth_clipping_10s=pleth_w[10].clipping_frac if pleth_w else None,
        pleth_min4s_amp_ratio_15vbase=pleth_collapse,
        abp_sqi_10s=abp_w[10].sqi if abp_w else None,
        abp_sqi_30s=abp_w[30].sqi if abp_w else None,
        abp_sqi_60s=abp_w[60].sqi if abp_w else None,
        abp_rate_10s_bpm=abp_w[10].rate_bpm if abp_w else None,
        abp_rate_30s_bpm=abp_w[30].rate_bpm if abp_w else None,
        abp_rate_60s_bpm=abp_w[60].rate_bpm if abp_w else None,
        abp_max_pause_10s_sec=abp_w[10].max_pause_sec if abp_w else None,
        abp_max_pause_30s_sec=abp_w[30].max_pause_sec if abp_w else None,
        abp_systolic_10s_mmhg=abp_w[10].abp_systolic_med_mmhg if abp_w else None,
        abp_pulse_pressure_10s_mmhg=abp_pp_10,
        abp_pulse_pressure_60s_mmhg=abp_pp_60,
        abp_pp_ratio_10v60=abp_pp_ratio,
        abp_min4s_pp_ratio_15vbase=abp_collapse,
        abp_flatline_10s=abp_w[10].flatline_frac if abp_w else None,
        abp_clipping_10s=abp_w[10].clipping_frac if abp_w else None,
        best_pulsatile_source=best_puls_src,
        best_pulsatile_sqi_10s=best_puls_w[10].sqi if best_puls_w else None,
        best_pulsatile_sqi_30s=best_puls_w[30].sqi if best_puls_w else None,
        best_pulsatile_rate_10s_bpm=best_puls_w[10].rate_bpm if best_puls_w else None,
        best_pulsatile_rate_30s_bpm=best_puls_w[30].rate_bpm if best_puls_w else None,
        best_pulsatile_rate_60s_bpm=best_puls_w[60].rate_bpm if best_puls_w else None,
        best_pulsatile_rate_delta_10v60_bpm=_safe_diff(
            best_puls_w[10].rate_bpm if best_puls_w else None,
            best_puls_w[60].rate_bpm if best_puls_w else None,
        ),
        best_pulsatile_max_pause_10s_sec=best_puls_w[10].max_pause_sec if best_puls_w else None,
        best_pulsatile_max_pause_15s_sec=best_puls_w[15].max_pause_sec if best_puls_w else None,
        best_pulsatile_max_pause_30s_sec=best_puls_w[30].max_pause_sec if best_puls_w else None,
        best_pulsatile_flatline_10s=best_puls_w[10].flatline_frac if best_puls_w else None,
        best_pulsatile_nan_frac_15s=best_puls_w[15].nan_frac if best_puls_w else None,
        ecg_pulsatile_rate_diff_10s_bpm=_safe_diff(
            best_ecg_w[10].rate_bpm if best_ecg_w else None,
            best_puls_w[10].rate_bpm if best_puls_w else None,
            abs_val=True,
        ),
        ecg_pulsatile_rate_diff_30s_bpm=_safe_diff(
            best_ecg_w[30].rate_bpm if best_ecg_w else None,
            best_puls_w[30].rate_bpm if best_puls_w else None,
            abs_val=True,
        ),
        ecg_pulsatile_sqi_diff_15s=(
            abs((best_ecg_w[15].sqi or 0.0) - (best_puls_w[15].sqi or 0.0))
            if (best_ecg_w is not None and best_puls_w is not None)
            else None
        ),
        abp_pleth_rate_diff_30s_bpm=_safe_diff(
            abp_w[30].rate_bpm if abp_w else None,
            pleth_w[30].rate_bpm if pleth_w else None,
            abs_val=True,
        ),
        processing_ok=True,
        error_message=None,
    )


def _failed_record(record_id: str, alarm_type: str, err: str) -> RecordFeatures:
    return RecordFeatures(
        record_id=record_id,
        alarm_type=alarm_type,
        fs=0.0,
        samples_used=0,
        duration_used_sec=0.0,
        ecg_lead_count=0,
        ecg_leads_present="",
        pleth_present=False,
        abp_present=False,
        usable_pulsatile_10s_count=0,
        usable_pulsatile_30s_count=0,
        best_ecg_sqi_10s=None,
        best_ecg_sqi_30s=None,
        best_ecg_sqi_60s=None,
        best_ecg_rate_10s_bpm=None,
        best_ecg_rate_30s_bpm=None,
        best_ecg_rate_60s_bpm=None,
        best_ecg_rate_delta_10v60_bpm=None,
        best_ecg_min_5beat_10s_bpm=None,
        best_ecg_min_5beat_30s_bpm=None,
        best_ecg_max_17beat_30s_bpm=None,
        best_ecg_max_17beat_60s_bpm=None,
        best_ecg_max_pause_10s_sec=None,
        best_ecg_max_pause_30s_sec=None,
        best_ecg_rr_cv_30s=None,
        best_ecg_rmssd_30s_ms=None,
        best_ecg_vf_spectral_ratio_10s=None,
        best_ecg_flatline_10s=None,
        best_ecg_clipping_10s=None,
        ecg_min_lead_max_pause_15s_sec=None,
        ecg_max_lead_max_pause_15s_sec=None,
        ecg_lead_sqi_diff_15s=None,
        ecg_lead_rate_diff_15s_bpm=None,
        ecg_second_lead_max_17beat_30s_bpm=None,
        best_ecg_qrs_width_15s_ms=None,
        best_ecg_hf_spike_ratio_15s=None,
        best_ecg_crest_factor_15s=None,
        best_ecg_morph_shift_onset_vs_base=None,
        best_ecg_nan_frac_15s=None,
        pleth_sqi_10s=None,
        pleth_sqi_30s=None,
        pleth_sqi_60s=None,
        pleth_rate_10s_bpm=None,
        pleth_rate_30s_bpm=None,
        pleth_rate_60s_bpm=None,
        pleth_max_pause_10s_sec=None,
        pleth_max_pause_30s_sec=None,
        pleth_flatline_10s=None,
        pleth_clipping_10s=None,
        pleth_min4s_amp_ratio_15vbase=None,
        abp_sqi_10s=None,
        abp_sqi_30s=None,
        abp_sqi_60s=None,
        abp_rate_10s_bpm=None,
        abp_rate_30s_bpm=None,
        abp_rate_60s_bpm=None,
        abp_max_pause_10s_sec=None,
        abp_max_pause_30s_sec=None,
        abp_systolic_10s_mmhg=None,
        abp_pulse_pressure_10s_mmhg=None,
        abp_pulse_pressure_60s_mmhg=None,
        abp_pp_ratio_10v60=None,
        abp_min4s_pp_ratio_15vbase=None,
        abp_flatline_10s=None,
        abp_clipping_10s=None,
        best_pulsatile_source=None,
        best_pulsatile_sqi_10s=None,
        best_pulsatile_sqi_30s=None,
        best_pulsatile_rate_10s_bpm=None,
        best_pulsatile_rate_30s_bpm=None,
        best_pulsatile_rate_60s_bpm=None,
        best_pulsatile_rate_delta_10v60_bpm=None,
        best_pulsatile_max_pause_10s_sec=None,
        best_pulsatile_max_pause_15s_sec=None,
        best_pulsatile_max_pause_30s_sec=None,
        best_pulsatile_flatline_10s=None,
        best_pulsatile_nan_frac_15s=None,
        ecg_pulsatile_rate_diff_10s_bpm=None,
        ecg_pulsatile_rate_diff_30s_bpm=None,
        ecg_pulsatile_sqi_diff_15s=None,
        abp_pleth_rate_diff_30s_bpm=None,
        processing_ok=False,
        error_message=err,
    )


def extract_record_features(record_dir: Path, record_id: str, alarm_type: str) -> RecordFeatures:
    """Load WFDB record and extract pre-alarm features strictly within [0, 300s)."""
    try:
        rec = wfdb.rdrecord(str(record_dir / record_id))
        fs = float(rec.fs)
        max_samples = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
        return extract_features_from_array(
            sig_matrix=sig_pre,
            sig_names=list(rec.sig_name),
            fs=fs,
            record_id=record_id,
            alarm_type=alarm_type,
        )
    except Exception as exc:  # noqa: BLE001
        return _failed_record(record_id, alarm_type, str(exc))
