"""True per-channel display assessments without altering frozen model features.

Computes independent per-lead metrics for every ECG, PLETH, and ABP channel
so individual ECG leads (e.g., II vs. V) never display duplicated best-lead values.
"""

from __future__ import annotations

import numpy as np

from corcue.contract import ChannelAssessment
from corcue.signals import _analyze_channel_multiwindow


def _r(val: float | None, digits: int = 3) -> float | None:
    if val is None or not np.isfinite(val):
        return None
    return round(float(val), digits)


def compute_per_channel_assessments(
    sig_matrix: np.ndarray,
    sig_names: list[str],
    units: list[str],
    fs: float,
) -> list[ChannelAssessment]:
    """Compute true per-channel measurements across trailing 10s, 30s, and 60s windows."""
    assessments: list[ChannelAssessment] = []
    seen_upper: set[str] = set()

    for idx, ch_name in enumerate(sig_names):
        if idx >= sig_matrix.shape[1]:
            break
        upper = ch_name.upper()
        seen_upper.add(upper)
        if upper == "RESP":
            continue

        unit = units[idx] if idx < len(units) else None
        windows = _analyze_channel_multiwindow(sig_matrix[:, idx], ch_name, fs)
        w10, w30, w60 = windows[10], windows[30], windows[60]

        if upper == "ABP":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch_name,
                    present=True,
                    unit=unit,
                    sqi_10s=_r(w10.sqi, 3),
                    sqi_30s=_r(w30.sqi, 3),
                    rate_10s_bpm=_r(w10.rate_bpm, 1),
                    rate_30s_bpm=_r(w30.rate_bpm, 1),
                    rate_60s_bpm=_r(w60.rate_bpm, 1),
                    max_pause_10s_sec=_r(w10.max_pause_sec, 2),
                    flatline_frac_10s=_r(w10.flatline_frac, 3),
                    clipping_frac_10s=_r(w10.clipping_frac, 3),
                    abp_systolic_10s_mmhg=_r(w10.abp_systolic_med_mmhg, 1),
                    abp_pulse_pressure_10s_mmhg=_r(w10.abp_pulse_pressure_mmhg, 1),
                )
            )
        else:
            assessments.append(
                ChannelAssessment(
                    channel_name=ch_name,
                    present=True,
                    unit=unit,
                    sqi_10s=_r(w10.sqi, 3),
                    sqi_30s=_r(w30.sqi, 3),
                    rate_10s_bpm=_r(w10.rate_bpm, 1),
                    rate_30s_bpm=_r(w30.rate_bpm, 1),
                    rate_60s_bpm=_r(w60.rate_bpm, 1),
                    max_pause_10s_sec=_r(w10.max_pause_sec, 2),
                    flatline_frac_10s=_r(w10.flatline_frac, 3),
                    clipping_frac_10s=_r(w10.clipping_frac, 3),
                )
            )

    if "PLETH" not in seen_upper:
        assessments.append(
            ChannelAssessment("PLETH", False, None, None, None, None, None, None, None, None, None)
        )
    if "ABP" not in seen_upper:
        assessments.append(
            ChannelAssessment("ABP", False, None, None, None, None, None, None, None, None, None, None, None)
        )

    return assessments
