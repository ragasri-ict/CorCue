"""EXPERIMENTAL RESEARCH-ONLY SAFETY POLICY (v1.3.0-exp).

THIS MODULE IS NOT THE FROZEN v1.2.0 EVALUATION POLICY (`corcue/policy.py`).
Frozen `corcue/policy.py` remains untouched to preserve benchmark integrity.

Designed exclusively from physiological first principles + Development (*s, n=375)
observations to mitigate single-modality masking during severe ECG signal degradation.
"""

from __future__ import annotations

from typing import Any

from corcue.policy import PolicyDecision, _val, apply_hybrid_policy


def assess_bilateral_sufficiency_exp(row: dict[str, Any]) -> tuple[bool, str, list[str]]:
    """Experimental bilateral sufficiency gate: clean pulsatile channels CANNOT mask unreadable ECG."""
    from corcue.policy import assess_evidence_sufficiency

    base_ok, base_summary, warnings = assess_evidence_sufficiency(row)
    if not base_ok:
        return False, base_summary, warnings

    ecg_leads = int(row.get("ecg_lead_count") or 0)
    ecg_sqi_10 = _val(row, "best_ecg_sqi_10s") or 0.0
    ecg_sqi_30 = _val(row, "best_ecg_sqi_30s") or 0.0
    ecg_flat_10 = _val(row, "best_ecg_flatline_10s") or 0.0
    ecg_nan_15 = _val(row, "best_ecg_nan_frac_15s") or 0.0
    alarm_type = str(row.get("alarm_type", ""))

    if ecg_leads == 0:
        warnings.append("Experimental bilateral gate: zero ECG leads available.")
        return False, "Experimental gate: no electrical (ECG) lead available for arrhythmia verification.", warnings

    if ecg_nan_15 >= 0.15:
        warnings.append(f"Experimental bilateral gate: excessive ECG NaN dropout ({ecg_nan_15:.2f}).")
        return False, f"Experimental gate: onset ECG NaN dropout ({ecg_nan_15:.2f} >= 0.15).", warnings

    # Non-Asystole arrhythmias require readable electrical QRS morphology/rhythm;
    # clean pulsatile perfusion alone cannot disprove VT, VF, Bradycardia, or Tachycardia.
    if alarm_type != "Asystole":
        if ecg_sqi_10 < 0.50 and ecg_sqi_30 < 0.40:
            warnings.append(
                f"Experimental bilateral gate: unreadable ECG onset despite usable pulsatile channel (ECG 10s SQI {ecg_sqi_10:.2f}, 30s SQI {ecg_sqi_30:.2f})."
            )
            return (
                False,
                f"Experimental bilateral gate: corrupted electrical evidence (ECG 10s SQI {ecg_sqi_10:.2f} < 0.50, 30s {ecg_sqi_30:.2f} < 0.40).",
                warnings,
            )
    else:
        # For Asystole, distinguish true/detached flatline (allowed if pulse clean) from non-flatline noise corruption
        if ecg_flat_10 < 0.50 and ecg_sqi_10 < 0.35 and ecg_sqi_30 < 0.35:
            warnings.append(
                f"Experimental bilateral gate: non-flatline noisy Asystole ECG (SQI 10s {ecg_sqi_10:.2f}, 30s {ecg_sqi_30:.2f})."
            )
            return (
                False,
                f"Experimental bilateral gate: noisy non-flatline ECG during Asystole (10s SQI {ecg_sqi_10:.2f}, 30s {ecg_sqi_30:.2f}).",
                warnings,
            )

    return True, f"Experimental bilateral quality adequate ({base_summary}).", warnings


def apply_experimental_policy(
    row: dict[str, Any],
    model_prob: float,
    threshold: float,
) -> PolicyDecision:
    """Apply EXPERIMENTAL research-only bilateral gate on top of frozen RF output."""
    exp_ok, exp_summary, warnings = assess_bilateral_sufficiency_exp(row)
    frozen_dec = apply_hybrid_policy(row, model_prob=model_prob, threshold=threshold, enable_quality_gate=True)
    if not frozen_dec.evidence_sufficient:
        return frozen_dec
    if not exp_ok:
        return PolicyDecision(
            status="Insufficient evidence — manual review",
            binary_for_eval=1,
            evidence_sufficient=False,
            quality_summary=exp_summary,
            rationale=list(frozen_dec.rationale)
            + [
                "EXPERIMENTAL MITIGATION (v1.3.0-exp, Dev-designed): Abstained because ECG electrical evidence degraded below bilateral usability floor despite clean pulsatile signals."
            ],
            warnings=warnings,
        )
    return PolicyDecision(
        status=frozen_dec.status,
        binary_for_eval=frozen_dec.binary_for_eval,
        evidence_sufficient=True,
        quality_summary=exp_summary,
        rationale=frozen_dec.rationale,
        warnings=frozen_dec.warnings,
    )
