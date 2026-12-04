"""Lightweight FastAPI backend service implementing Corcue's inference contract.

Loads ONLY the frozen model artifact from models/final_corcue_v1/ without
modifying model weights, preprocessing, or thresholds.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from corcue.contract import (
    AlarmCategory,
    ChannelAssessment,
    ModelProvenance,
    PhysiologicalEvidenceSummary,
    SAFETY_MANDATE_NOTICE,
    VerificationResponse,
)
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array


MODEL_DIR = Path(__file__).resolve().parent.parent / "models" / "final_corcue_v1"

app = FastAPI(
    title="Corcue Secondary Alarm Evidence API",
    version="1.2.0",
    description="Research prototype for secondary ICU arrhythmia alarm evidence review. Never suppresses alarms.",
)


class ChannelPayload(BaseModel):
    name: str
    unit: str
    samples: list[float | None]


class VerifyAlarmRequest(BaseModel):
    record_id: str
    alarm_type: AlarmCategory
    sampling_rate_hz: float = Field(gt=0.0)
    channels: list[ChannelPayload]
    alarm_trigger_offset_sec: float = Field(default=PRE_ALARM_SECONDS, gt=0.0, le=PRE_ALARM_SECONDS)


_MODEL_BUNDLE: dict[str, Any] = {}


def _get_bundle() -> dict[str, Any]:
    if not _MODEL_BUNDLE:
        cfg_path = MODEL_DIR / "model_config.json"
        pipe_path = MODEL_DIR / "model_pipeline.joblib"
        if not cfg_path.exists() or not pipe_path.exists():
            raise RuntimeError("Frozen model artifacts not found in models/final_corcue_v1/")
        _MODEL_BUNDLE["config"] = json.loads(cfg_path.read_text(encoding="utf-8"))
        _MODEL_BUNDLE["pipeline"] = joblib.load(pipe_path)
    return _MODEL_BUNDLE


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    bundle = _get_bundle()
    cfg = bundle["config"]
    return {
        "status": "ok",
        "model_id": cfg["model_id"],
        "feature_schema_version": cfg["feature_schema_version"],
        "pre_alarm_boundary_seconds": cfg["pre_alarm_boundary_seconds"],
        "safety_notice": SAFETY_MANDATE_NOTICE,
    }


@app.post("/api/v1/verify-alarm")
def verify_alarm(req: VerifyAlarmRequest) -> dict[str, Any]:
    if not req.channels:
        raise HTTPException(status_code=400, detail="At least one signal channel is required.")

    bundle = _get_bundle()
    cfg = bundle["config"]
    pipe = bundle["pipeline"]

    fs = float(req.sampling_rate_hz)
    cutoff_samples = int(round(min(req.alarm_trigger_offset_sec, PRE_ALARM_SECONDS) * fs))
    min_len = min(len(ch.samples) for ch in req.channels)
    used_len = min(min_len, cutoff_samples)
    if used_len < int(2 * fs):
        raise HTTPException(status_code=400, detail="Insufficient pre-alarm signal duration (< 2 seconds).")

    sig_matrix = np.column_stack(
        [
            np.array([np.nan if v is None else float(v) for v in ch.samples[:used_len]], dtype=float)
            for ch in req.channels
        ]
    )
    sig_names = [ch.name for ch in req.channels]
    units_by_name = {ch.name.upper(): ch.unit for ch in req.channels}

    rf = extract_features_from_array(
        sig_matrix=sig_matrix,
        sig_names=sig_names,
        fs=fs,
        record_id=req.record_id,
        alarm_type=req.alarm_type,
    )
    row_dict = rf.to_dict()

    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]
    X_row = pd.DataFrame([{c: row_dict[c] for c in num_cols + bool_cols + cat_cols}])
    for c in num_cols + bool_cols:
        X_row[c] = X_row[c].astype(float)
    X_row["alarm_type"] = X_row["alarm_type"].astype(str)

    prob = float(pipe.predict_proba(X_row)[:, 1][0])
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
    decision = apply_hybrid_policy(row_dict, prob, threshold, enable_quality_gate=True)

    assessments: list[ChannelAssessment] = []
    for ch in req.channels:
        upper = ch.name.upper()
        if upper == "PLETH":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch.name,
                    present=rf.pleth_present,
                    unit=ch.unit,
                    sqi_10s=rf.pleth_sqi_10s,
                    sqi_30s=rf.pleth_sqi_30s,
                    rate_10s_bpm=rf.pleth_rate_10s_bpm,
                    rate_30s_bpm=rf.pleth_rate_30s_bpm,
                    rate_60s_bpm=rf.pleth_rate_60s_bpm,
                    max_pause_10s_sec=rf.pleth_max_pause_10s_sec,
                    flatline_frac_10s=rf.pleth_flatline_10s,
                    clipping_frac_10s=rf.pleth_clipping_10s,
                )
            )
        elif upper == "ABP":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch.name,
                    present=rf.abp_present,
                    unit=ch.unit,
                    sqi_10s=rf.abp_sqi_10s,
                    sqi_30s=rf.abp_sqi_30s,
                    rate_10s_bpm=rf.abp_rate_10s_bpm,
                    rate_30s_bpm=rf.abp_rate_30s_bpm,
                    rate_60s_bpm=rf.abp_rate_60s_bpm,
                    max_pause_10s_sec=rf.abp_max_pause_10s_sec,
                    flatline_frac_10s=rf.abp_flatline_10s,
                    clipping_frac_10s=rf.abp_clipping_10s,
                    abp_systolic_10s_mmhg=rf.abp_systolic_10s_mmhg,
                    abp_pulse_pressure_10s_mmhg=rf.abp_pulse_pressure_10s_mmhg,
                )
            )
        elif upper != "RESP":
            assessments.append(
                ChannelAssessment(
                    channel_name=ch.name,
                    present=True,
                    unit=ch.unit,
                    sqi_10s=rf.best_ecg_sqi_10s,
                    sqi_30s=rf.best_ecg_sqi_30s,
                    rate_10s_bpm=rf.best_ecg_rate_10s_bpm,
                    rate_30s_bpm=rf.best_ecg_rate_30s_bpm,
                    rate_60s_bpm=rf.best_ecg_rate_60s_bpm,
                    max_pause_10s_sec=rf.best_ecg_max_pause_10s_sec,
                    flatline_frac_10s=rf.best_ecg_flatline_10s,
                    clipping_frac_10s=rf.best_ecg_clipping_10s,
                )
            )

    if "PLETH" not in units_by_name:
        assessments.append(
            ChannelAssessment("PLETH", False, None, None, None, None, None, None, None, None, None)
        )
    if "ABP" not in units_by_name:
        assessments.append(
            ChannelAssessment("ABP", False, None, None, None, None, None, None, None, None, None, None, None)
        )

    evidence = PhysiologicalEvidenceSummary(
        ecg_lead_count=rf.ecg_lead_count,
        usable_pulsatile_10s_count=rf.usable_pulsatile_10s_count,
        best_pulsatile_source=rf.best_pulsatile_source,
        ecg_pulsatile_rate_diff_10s_bpm=rf.ecg_pulsatile_rate_diff_10s_bpm,
        ecg_rate_delta_10v60_bpm=rf.best_ecg_rate_delta_10v60_bpm,
        best_ecg_min_5beat_30s_bpm=rf.best_ecg_min_5beat_30s_bpm,
        best_ecg_max_17beat_30s_bpm=rf.best_ecg_max_17beat_30s_bpm,
        best_ecg_max_pause_10s_sec=rf.best_ecg_max_pause_10s_sec,
        best_ecg_vf_spectral_ratio_10s=rf.best_ecg_vf_spectral_ratio_10s,
        abp_pp_ratio_10v60=rf.abp_pp_ratio_10v60,
    )

    resp = VerificationResponse(
        record_id=req.record_id,
        alarm_type=req.alarm_type,
        status=decision.status,  # type: ignore[arg-type]
        corroboration_score=round(prob, 4),
        channel_assessments=assessments,
        physiological_evidence=evidence,
        rationale=decision.rationale,
        provenance=ModelProvenance(
            model_id=cfg["model_id"],
            protocol_version="1.0.0",
            feature_schema_version=cfg["feature_schema_version"],
            samples_used=rf.samples_used,
            duration_used_sec=rf.duration_used_sec,
            pre_alarm_boundary_enforced=True,
            calibrated_threshold=threshold,
        ),
        safety_notice=SAFETY_MANDATE_NOTICE,
        processing_warnings=decision.warnings,
    )
    return resp.to_dict()
