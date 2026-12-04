# Corcue Frontend/Backend Inference Contract

> **Scope**: Contract specification only (Milestone 1). No frontend or API server is built in this milestone.

## Safety & Semantic Guarantees
- **No alarm suppression**: The API never returns a `suppress` or `dismiss` action.
- **Strict 3-state enum** (`status`):
  1. `Corroborating evidence`
  2. `Discordant evidence — manual review`
  3. `Insufficient evidence — manual review`
- **Pre-alarm boundary**: The backend truncates any waveform input strictly at `alarm_trigger_offset_sec` (default `300.0 s`, `75,000` samples at `250 Hz`), discarding any trailing samples before feature extraction.
- **Explicit missingness**: Missing channels (`ABP`, `PLETH`, secondary ECG lead) are serialized with `present: false` and `null` metrics — never imputed.
- **Rate disagreement guard**: High `ecg_pulsatile_rate_diff_10s_bpm` alone never triggers `Discordant evidence — manual review`.

## Endpoint Specification (Planned)
- `POST /api/v1/verify-alarm`

### Request JSON (`VerificationRequest`)
```json
{
  "record_id": "v100s",
  "alarm_type": "Ventricular_Tachycardia",
  "sampling_rate_hz": 250.0,
  "alarm_trigger_offset_sec": 300.0,
  "model_id": "baseline_1_rule",
  "channels": [
    {"name": "II", "unit": "mV", "samples": ["..."]},
    {"name": "V", "unit": "mV", "samples": ["..."]},
    {"name": "PLETH", "unit": "NU", "samples": ["..."]},
    {"name": "ABP", "unit": "mmHg", "samples": ["..."]}
  ]
}
```

### Response JSON (`VerificationResponse`)
Defined in [corcue/contract.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/contract.py):
- `status`: One of the three permitted output states.
- `corroboration_score`: Optional calibrated score in `[0.0, 1.0]` (never shown without uncertainty/threshold provenance).
- `channel_assessments`: Array of `ChannelAssessment` objects for ECG, PLETH, and ABP showing `present`, `sqi_10s`, `sqi_30s`, `rate_10s_bpm`, `rate_30s_bpm`, `rate_60s_bpm`, `max_pause_10s_sec`, `flatline_frac_10s`, `clipping_frac_10s`, and ABP pressure metrics (`abp_systolic_10s_mmhg`, `abp_pulse_pressure_10s_mmhg`).
- `physiological_evidence`: Multi-window alarm-specific metrics (`best_ecg_max_pause_10s_sec`, `best_ecg_min_5beat_30s_bpm`, `best_ecg_max_17beat_30s_bpm`, `best_ecg_vf_spectral_ratio_10s`, `abp_pp_ratio_10v60`, etc.).
- `rationale`: Ordered list of clinician-readable evidence statements citing physical units and windows.
- `provenance`: `model_id`, `protocol_version`, `feature_schema_version`, `samples_used`, `duration_used_sec`, `pre_alarm_boundary_enforced`, `calibrated_threshold`.
- `safety_notice`: Mandatory non-suppression and research-prototype disclaimer.
