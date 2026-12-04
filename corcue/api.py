"""Lightweight FastAPI backend service implementing Corcue's inference contract.

Loads ONLY the frozen model artifact from models/final_corcue_v1/ without
modifying model weights, preprocessing, or thresholds.

Provides:
- GET /api/v1/health
- POST /api/v1/verify-recorded-case  (full 75,000-sample pre-alarm replay by manifest-validated record_id)
- POST /api/v1/verify-alarm          (strictly validated 250 Hz, 300s raw pre-alarm waveform payload)
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
import re
from typing import Any

import joblib
import numpy as np
import pandas as pd
import wfdb
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from corcue.contract import (
    AlarmCategory,
    ModelProvenance,
    PhysiologicalEvidenceSummary,
    SAFETY_MANDATE_NOTICE,
    VerificationResponse,
)
from corcue.display_metrics import compute_per_channel_assessments
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array


ROOT_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT_DIR / "models" / "final_corcue_v1"
MANIFESTS_DIR = ROOT_DIR / "data" / "manifests"
RAW_DIR = ROOT_DIR / "data" / "raw" / "training"

EXPECTED_FS_HZ = 250.0
EXPECTED_PRE_ALARM_SAMPLES = 75000
MAX_INPUT_SAMPLES = 85000
MAX_REQUEST_BODY_BYTES = 14 * 1024 * 1024  # 14 MiB safety cap for 4ch x 75k JSON

ALLOWED_ECG_CHANNELS = {"I", "II", "III", "AVR", "AVL", "AVF", "V", "V1", "V2", "V3", "V4", "V5", "V6", "MCL"}
ALLOWED_ALL_CHANNELS = ALLOWED_ECG_CHANNELS | {"PLETH", "ABP", "RESP"}
COMPATIBLE_UNITS = {
    "PLETH": {"NU", "A.U.", "AU"},
    "RESP": {"NU", "A.U.", "AU"},
    "ABP": {"MMHG"},
}
RECORD_ID_PATTERN = re.compile(r"^[abftv]\d+[sl]$")

app = FastAPI(
    title="Corcue Secondary Alarm Evidence API",
    version="1.2.1",
    description="Research prototype for secondary ICU arrhythmia alarm evidence review. Never suppresses alarms.",
)


@app.middleware("http")
async def limit_request_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > MAX_REQUEST_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"detail": f"Request payload exceeds maximum limit ({MAX_REQUEST_BODY_BYTES} bytes)."},
                )
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})
    return await call_next(request)


class ChannelPayload(BaseModel):
    name: str
    unit: str
    samples: list[float | None]


class VerifyAlarmRequest(BaseModel):
    record_id: str
    alarm_type: AlarmCategory
    sampling_rate_hz: float = Field(gt=0.0)
    channels: list[ChannelPayload]
    alarm_trigger_offset_sec: float = Field(default=PRE_ALARM_SECONDS)


class VerifyRecordedCaseRequest(BaseModel):
    record_id: str


_MODEL_BUNDLE: dict[str, Any] = {}
_MANIFEST_INDEX: dict[str, dict[str, str]] = {}


def _get_bundle() -> dict[str, Any]:
    if not _MODEL_BUNDLE:
        cfg_path = MODEL_DIR / "model_config.json"
        pipe_path = MODEL_DIR / "model_pipeline.joblib"
        if not cfg_path.exists() or not pipe_path.exists():
            raise RuntimeError("Frozen model artifacts not found in models/final_corcue_v1/")
        _MODEL_BUNDLE["config"] = json.loads(cfg_path.read_text(encoding="utf-8"))
        _MODEL_BUNDLE["pipeline"] = joblib.load(pipe_path)
    return _MODEL_BUNDLE


def _get_manifest_index() -> dict[str, dict[str, str]]:
    if not _MANIFEST_INDEX:
        for fname in ("dev_short_manifest.csv", "holdout_long_manifest.csv"):
            mpath = MANIFESTS_DIR / fname
            if not mpath.exists():
                continue
            with mpath.open("r", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    _MANIFEST_INDEX[row["record_id"]] = row
    return _MANIFEST_INDEX


def _run_frozen_inference(
    record_id: str,
    alarm_type: AlarmCategory,
    sig_matrix: np.ndarray,
    sig_names: list[str],
    units: list[str],
    fs: float,
    extra_warnings: list[str] | None = None,
) -> dict[str, Any]:
    bundle = _get_bundle()
    cfg = bundle["config"]
    pipe = bundle["pipeline"]

    rf = extract_features_from_array(
        sig_matrix=sig_matrix,
        sig_names=sig_names,
        fs=fs,
        record_id=record_id,
        alarm_type=alarm_type,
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

    assessments = compute_per_channel_assessments(sig_matrix, sig_names, units, fs)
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

    warnings = list(decision.warnings)
    if extra_warnings:
        warnings.extend(extra_warnings)

    resp = VerificationResponse(
        record_id=record_id,
        alarm_type=alarm_type,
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
        processing_warnings=warnings,
    )
    return resp.to_dict()


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    bundle = _get_bundle()
    cfg = bundle["config"]
    manifests = _get_manifest_index()
    raw_available = RAW_DIR.exists()
    return {
        "status": "ok",
        "model_id": cfg["model_id"],
        "feature_schema_version": cfg["feature_schema_version"],
        "evaluated_sampling_rate_hz": EXPECTED_FS_HZ,
        "pre_alarm_boundary_seconds": cfg["pre_alarm_boundary_seconds"],
        "manifest_records_indexed": len(manifests),
        "raw_physionet_dir_available": raw_available,
        "safety_notice": SAFETY_MANDATE_NOTICE,
    }


@app.post("/api/v1/verify-recorded-case")
def verify_recorded_case(req: VerifyRecordedCaseRequest) -> dict[str, Any]:
    """Load the full 300s (75,000-sample @ 250 Hz) recording by manifest-validated record_id."""
    rec_id = req.record_id.strip()
    if not RECORD_ID_PATTERN.match(rec_id):
        raise HTTPException(status_code=422, detail="Invalid record_id format.")

    manifests = _get_manifest_index()
    meta = manifests.get(rec_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=f"record_id {rec_id!r} not found in frozen manifests.")

    hea_path = RAW_DIR / f"{rec_id}.hea"
    if not hea_path.exists():
        raise HTTPException(
            status_code=503,
            detail="Full local PhysioNet recordings (data/raw/training) are not present on this host.",
        )

    rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
    fs = float(rec.fs)
    if abs(fs - EXPECTED_FS_HZ) > 1e-6:
        raise HTTPException(status_code=422, detail=f"Unsupported sampling rate {fs} Hz; evaluated rate is 250.0 Hz.")

    max_samples = min(EXPECTED_PRE_ALARM_SAMPLES, int(rec.sig_len))
    if max_samples < EXPECTED_PRE_ALARM_SAMPLES:
        raise HTTPException(
            status_code=422,
            detail=f"Recording shorter than evaluated 300.0s window ({max_samples} < {EXPECTED_PRE_ALARM_SAMPLES}).",
        )

    sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
    split_note = (
        "In-sample development replay (300.0s, 75,000 samples @ 250 Hz) — not held-out validation."
        if meta["subset_suffix"] == "s"
        else "Locked holdout full-record replay (300.0s pre-alarm slice, 75,000 samples @ 250 Hz)."
    )
    return _run_frozen_inference(
        record_id=rec_id,
        alarm_type=meta["alarm_type"],  # type: ignore[arg-type]
        sig_matrix=sig_pre,
        sig_names=list(rec.sig_name),
        units=list(rec.units),
        fs=fs,
        extra_warnings=[split_note],
    )


@app.post("/api/v1/verify-alarm")
def verify_alarm(req: VerifyAlarmRequest) -> dict[str, Any]:
    """Validate and run frozen inference on a raw 250 Hz, >=300s pre-alarm waveform payload."""
    if not req.channels:
        raise HTTPException(status_code=422, detail="At least one signal channel is required.")

    if abs(float(req.sampling_rate_hz) - EXPECTED_FS_HZ) > 1e-6:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported sampling_rate_hz={req.sampling_rate_hz}. Model evaluated strictly at 250.0 Hz.",
        )

    if abs(float(req.alarm_trigger_offset_sec) - PRE_ALARM_SECONDS) > 1e-6:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported alarm_trigger_offset_sec={req.alarm_trigger_offset_sec}. Evaluated protocol requires 300.0 s.",
        )

    seen_names: set[str] = set()
    ecg_count = 0
    pulsatile_count = 0
    lengths: list[int] = []

    for ch in req.channels:
        upper = ch.name.strip().upper()
        if upper in seen_names:
            raise HTTPException(status_code=422, detail=f"Duplicate channel name: {ch.name!r}.")
        seen_names.add(upper)

        if upper not in ALLOWED_ALL_CHANNELS:
            raise HTTPException(
                status_code=422,
                detail=f"Unexpected channel {ch.name!r}. Allowed WFDB Challenge 2015 channels: {sorted(ALLOWED_ALL_CHANNELS)}.",
            )

        unit_upper = ch.unit.strip().upper()
        if upper in ALLOWED_ECG_CHANNELS:
            ecg_count += 1
            if unit_upper != "MV":
                raise HTTPException(
                    status_code=422,
                    detail=f"Incompatible physical unit {ch.unit!r} for ECG channel {ch.name!r}; expected 'mV'.",
                )
        else:
            if upper in ("PLETH", "ABP"):
                pulsatile_count += 1
            allowed_units = COMPATIBLE_UNITS.get(upper, set())
            if unit_upper not in allowed_units:
                raise HTTPException(
                    status_code=422,
                    detail=f"Incompatible physical unit {ch.unit!r} for {ch.name!r}; expected one of {sorted(allowed_units)}.",
                )

        n_samples = len(ch.samples)
        if n_samples < EXPECTED_PRE_ALARM_SAMPLES:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Channel {ch.name!r} has {n_samples} samples (< {EXPECTED_PRE_ALARM_SAMPLES} required for 300.0s @ 250 Hz). "
                    "Use /api/v1/verify-recorded-case for manifest recordings."
                ),
            )
        if n_samples > MAX_INPUT_SAMPLES:
            raise HTTPException(
                status_code=422,
                detail=f"Channel {ch.name!r} exceeds maximum length ({n_samples} > {MAX_INPUT_SAMPLES} samples).",
            )
        lengths.append(n_samples)

    if ecg_count < 1 or pulsatile_count < 1:
        raise HTTPException(
            status_code=422,
            detail="Input must include at least one ECG lead and at least one pulsatile channel (PLETH or ABP).",
        )

    if len(set(lengths)) > 1:
        raise HTTPException(status_code=422, detail="All channels must have identical sample counts.")

    sig_matrix = np.column_stack(
        [
            np.array([np.nan if v is None else float(v) for v in ch.samples[:EXPECTED_PRE_ALARM_SAMPLES]], dtype=float)
            for ch in req.channels
        ]
    )
    return _run_frozen_inference(
        record_id=req.record_id,
        alarm_type=req.alarm_type,
        sig_matrix=sig_matrix,
        sig_names=[ch.name.strip() for ch in req.channels],
        units=[ch.unit.strip() for ch in req.channels],
        fs=EXPECTED_FS_HZ,
    )
