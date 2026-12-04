"""Frontend/Backend Inference Contract for Corcue.

Defines the typed request/response schema for secondary physiological evidence
verification of critical ICU arrhythmia alarms.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Literal

PermittedStatus = Literal[
    "Corroborating evidence",
    "Discordant evidence — manual review",
    "Insufficient evidence — manual review",
]

AlarmCategory = Literal[
    "Asystole",
    "Bradycardia",
    "Tachycardia",
    "Ventricular_Tachycardia",
    "Ventricular_Flutter_Fib",
]

SAFETY_MANDATE_NOTICE = (
    "Corcue is a research prototype for secondary physiological evidence review. "
    "It NEVER suppresses, dismisses, or overrides bedside alarms. "
    "Signal discordance does not establish that an alarm is false."
)


@dataclass(frozen=True)
class SignalChannelInput:
    """Single physiological waveform channel strictly bounded to pre-alarm samples."""

    name: str
    unit: str
    samples: list[float]


@dataclass(frozen=True)
class VerificationRequest:
    """Backend inference input payload."""

    record_id: str
    alarm_type: AlarmCategory
    sampling_rate_hz: float
    channels: list[SignalChannelInput]
    alarm_trigger_offset_sec: float = 300.0
    model_id: str = "baseline_1_rule"


@dataclass(frozen=True)
class ChannelAssessment:
    """Per-channel quality, rate, and artifact assessment (missingness explicit)."""

    channel_name: str
    present: bool
    unit: str | None
    sqi_10s: float | None
    sqi_30s: float | None
    rate_10s_bpm: float | None
    rate_30s_bpm: float | None
    rate_60s_bpm: float | None
    max_pause_10s_sec: float | None
    flatline_frac_10s: float | None
    clipping_frac_10s: float | None
    abp_systolic_10s_mmhg: float | None = None
    abp_pulse_pressure_10s_mmhg: float | None = None


@dataclass(frozen=True)
class PhysiologicalEvidenceSummary:
    """Alarm-specific cross-signal physiological findings."""

    ecg_lead_count: int
    usable_pulsatile_10s_count: int
    best_pulsatile_source: str | None
    ecg_pulsatile_rate_diff_10s_bpm: float | None
    ecg_rate_delta_10v60_bpm: float | None
    best_ecg_min_5beat_30s_bpm: float | None
    best_ecg_max_17beat_30s_bpm: float | None
    best_ecg_max_pause_10s_sec: float | None
    best_ecg_vf_spectral_ratio_10s: float | None
    abp_pp_ratio_10v60: float | None


@dataclass(frozen=True)
class ModelProvenance:
    """Traceability metadata for reproducibility and clinical audit."""

    model_id: str
    protocol_version: str
    feature_schema_version: str
    samples_used: int
    duration_used_sec: float
    pre_alarm_boundary_enforced: bool
    calibrated_threshold: float | None


@dataclass(frozen=True)
class VerificationResponse:
    """Backend inference response contract returned to clinical UI consumers."""

    record_id: str
    alarm_type: AlarmCategory
    status: PermittedStatus
    corroboration_score: float | None
    channel_assessments: list[ChannelAssessment]
    physiological_evidence: PhysiologicalEvidenceSummary
    rationale: list[str]
    provenance: ModelProvenance
    safety_notice: str = SAFETY_MANDATE_NOTICE
    processing_warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
