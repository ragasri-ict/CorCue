"""Transparent three-state uncertainty and evidence-gating policy for Corcue.

Distinguishes:
- Measured physiological observations
- Model-estimated alarm probability (never presented alone as clinical truth)
- Signal quality & missingness
- Evidence sufficiency (explicit abstention when evidence is poor)
- Final research classification (strict 3-state enum)

Operational mapping for Challenge-style evaluation:
- 'Corroborating evidence' -> 1 (retained)
- 'Insufficient evidence — manual review' -> 1 (retained conservatively)
- 'Discordant evidence — manual review' -> 0 (flagged for manual review)
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd


PERMITTED_STATES = (
    "Corroborating evidence",
    "Discordant evidence — manual review",
    "Insufficient evidence — manual review",
)


@dataclass(frozen=True)
class PolicyDecision:
    status: str
    binary_for_eval: int
    evidence_sufficient: bool
    quality_summary: str
    rationale: list[str]
    warnings: list[str]


def _val(row: dict[str, Any], key: str) -> float | None:
    v = row.get(key)
    if v is None:
        return None
    try:
        f = float(v)
        return None if np.isnan(f) or np.isinf(f) else f
    except (TypeError, ValueError):
        return None


def assess_evidence_sufficiency(row: dict[str, Any]) -> tuple[bool, str, list[str]]:
    """Determine whether physiological evidence is sufficient to even consider discordance."""
    warnings: list[str] = []
    if not bool(row.get("processing_ok", False)):
        return False, "Processing failed; insufficient physiological evidence.", ["Waveform processing failed."]

    ecg_sqi_10 = _val(row, "best_ecg_sqi_10s") or 0.0
    ecg_sqi_30 = _val(row, "best_ecg_sqi_30s") or 0.0
    puls_sqi_10 = _val(row, "best_pulsatile_sqi_10s") or 0.0
    usable_puls_10 = int(row.get("usable_pulsatile_10s_count") or 0)
    alarm_type = str(row.get("alarm_type", ""))

    if not bool(row.get("abp_present", False)):
        warnings.append("ABP channel not recorded; missingness represented explicitly.")
    elif (_val(row, "abp_sqi_10s") or 0.0) == 0.0:
        warnings.append("ABP channel disconnected or unusable in final 10s.")
    if not bool(row.get("pleth_present", False)):
        warnings.append("PLETH channel not recorded; missingness represented explicitly.")

    # Poor quality across both ECG and pulsatile modalities -> abstain conservatively
    if usable_puls_10 == 0 and ecg_sqi_10 < 0.35 and ecg_sqi_30 < 0.35:
        return (
            False,
            f"Poor signal quality across ECG (10s SQI {ecg_sqi_10:.2f}) and pulsatile channels (0 usable).",
            warnings,
        )

    # Rare/high-risk VF: require clear pulsatile perfusion quality to avoid false-negative abstention risk
    if alarm_type == "Ventricular_Flutter_Fib" and usable_puls_10 == 0 and ecg_sqi_10 < 0.45:
        return (
            False,
            f"Rare VF/flutter category with low signal quality (ECG SQI {ecg_sqi_10:.2f}, no usable pulse).",
            warnings,
        )

    if usable_puls_10 == 0 and puls_sqi_10 < 0.35:
        return (
            False,
            f"Independent pulsatile evidence unusable in onset window (pulsatile SQI {puls_sqi_10:.2f}).",
            warnings,
        )

    return (
        True,
        f"Adequate quality ({usable_puls_10} usable pulsatile channel(s), ECG 10s SQI {ecg_sqi_10:.2f}, pulsatile 10s SQI {puls_sqi_10:.2f}).",
        warnings,
    )


def generate_measured_rationale(row: dict[str, Any], model_prob: float | None, threshold: float | None) -> list[str]:
    """Deterministic clinician-facing observations built strictly from measured features."""
    lines: list[str] = []
    alarm = str(row.get("alarm_type", ""))
    src = row.get("best_pulsatile_source")
    if isinstance(src, float) and np.isnan(src):
        src = None

    ecg_r10 = _val(row, "best_ecg_rate_10s_bpm")
    ecg_r60 = _val(row, "best_ecg_rate_60s_bpm")
    ecg_sqi = _val(row, "best_ecg_sqi_10s")
    puls_r10 = _val(row, "best_pulsatile_rate_10s_bpm")
    puls_sqi = _val(row, "best_pulsatile_sqi_10s")

    if ecg_r10 is not None:
        base_str = f" vs {ecg_r60:.1f} bpm (60s)" if ecg_r60 is not None else ""
        lines.append(f"Best ECG lead rate (10s onset): {ecg_r10:.1f} bpm{base_str}; SQI {ecg_sqi or 0.0:.2f}.")
    else:
        lines.append(f"Best ECG rate unavailable in 10s onset window (SQI {ecg_sqi or 0.0:.2f}).")

    if src and puls_r10 is not None:
        lines.append(f"Independent {src} rate (10s): {puls_r10:.1f} bpm; SQI {puls_sqi or 0.0:.2f}.")
    elif src:
        lines.append(f"Independent {src} pulse rate unavailable in 10s window (SQI {puls_sqi or 0.0:.2f}).")
    else:
        lines.append("No usable independent pulsatile rate measured in 10s window.")

    if alarm == "Asystole":
        min_p = _val(row, "ecg_min_lead_max_pause_15s_sec")
        max_p = _val(row, "ecg_max_lead_max_pause_15s_sec")
        pp_p = _val(row, "best_pulsatile_max_pause_15s_sec")
        lines.append(
            f"15s onset max pauses — ECG cross-lead min/max: "
            f"{min_p:.2f}s / {max_p:.2f}s" if (min_p is not None and max_p is not None) else "15s ECG pause unavailable"
        )
        if pp_p is not None:
            lines.append(f"Independent pulsatile max pause (15s): {pp_p:.2f}s.")

    elif alarm == "Bradycardia":
        min5 = _val(row, "best_ecg_min_5beat_30s_bpm")
        if min5 is not None:
            lines.append(f"Lowest 5-beat ECG sliding HR (30s): {min5:.1f} bpm (threshold < 40 bpm).")

    elif alarm == "Tachycardia":
        max17 = _val(row, "best_ecg_max_17beat_30s_bpm")
        if max17 is not None:
            lines.append(f"Highest 17-beat ECG sliding HR (30s): {max17:.1f} bpm (threshold > 140 bpm).")

    elif alarm == "Ventricular_Tachycardia":
        qrs_w = _val(row, "best_ecg_qrs_width_15s_ms")
        m_corr = _val(row, "best_ecg_morph_shift_onset_vs_base")
        abp_drop = _val(row, "abp_min4s_pp_ratio_15vbase")
        rate_diff = _val(row, "ecg_pulsatile_rate_diff_10s_bpm")
        if qrs_w is not None:
            lines.append(f"Estimated ECG QRS width (15s template): {qrs_w:.0f} ms.")
        if m_corr is not None:
            lines.append(f"Onset vs baseline ECG QRS morphology correlation: {m_corr:.2f}.")
        if abp_drop is not None:
            lines.append(f"Minimum 4s ABP pulse-pressure ratio vs baseline: {abp_drop:.2f}.")
        if rate_diff is not None:
            lines.append(
                f"ECG vs {src or 'pulsatile'} rate difference: {rate_diff:.1f} bpm "
                "(rate disagreement alone does not exclude VT)."
            )

    elif alarm == "Ventricular_Flutter_Fib":
        vf_r = _val(row, "best_ecg_vf_spectral_ratio_10s")
        if vf_r is not None:
            lines.append(f"ECG 3–9 Hz fibrillatory spectral power ratio (10s): {vf_r:.2f}.")

    if model_prob is not None and threshold is not None:
        lines.append(
            f"Uncalibrated RF model score: {model_prob:.3f} "
            f"(dev-CV operating threshold {threshold:.3f}; not calibrated clinical probability or physiological proof)."
        )

    return lines


def apply_hybrid_policy(
    row: dict[str, Any],
    model_prob: float,
    threshold: float,
    enable_quality_gate: bool = True,
) -> PolicyDecision:
    """Combine measured signal quality, physiological safety guards, and model probability."""
    sufficient, qual_summary, warnings = assess_evidence_sufficiency(row)
    alarm = str(row.get("alarm_type", ""))
    rationale = generate_measured_rationale(row, model_prob=model_prob, threshold=threshold)

    if enable_quality_gate and not sufficient:
        return PolicyDecision(
            status="Insufficient evidence — manual review",
            binary_for_eval=1,
            evidence_sufficient=False,
            quality_summary=qual_summary,
            rationale=rationale,
            warnings=warnings,
        )

    # Physiological safety guard for Asystole: if both ECG leads or independent pulse show >= 3.5s pause,
    # always retain as Corroborating evidence regardless of borderline ML score.
    if enable_quality_gate and alarm == "Asystole":
        min_ecg_pause = _val(row, "ecg_min_lead_max_pause_15s_sec")
        puls_pause = _val(row, "best_pulsatile_max_pause_15s_sec")
        if (min_ecg_pause is not None and min_ecg_pause >= 3.5) or (puls_pause is not None and puls_pause >= 3.5):
            rationale.append("Safety guard: >=3.5s pause observed across ECG/pulsatile 15s onset window.")
            return PolicyDecision(
                status="Corroborating evidence",
                binary_for_eval=1,
                evidence_sufficient=True,
                quality_summary=qual_summary,
                rationale=rationale,
                warnings=warnings,
            )

    if model_prob >= threshold:
        return PolicyDecision(
            status="Corroborating evidence",
            binary_for_eval=1,
            evidence_sufficient=True,
            quality_summary=qual_summary,
            rationale=rationale,
            warnings=warnings,
        )

    return PolicyDecision(
        status="Discordant evidence — manual review",
        binary_for_eval=0,
        evidence_sufficient=True,
        quality_summary=qual_summary,
        rationale=rationale,
        warnings=warnings,
    )
