# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 G Ragasri (ragasri-ict) — Research prototype; see LICENSE.

"""Lightweight FastAPI backend service implementing Corcue's inference contract.

Loads ONLY the frozen model artifact from models/final_corcue_v1/ without
modifying model weights, preprocessing, or thresholds.

Provides:
- GET /api/v1/health
- POST /api/v1/verify-recorded-case  (full 75,000-sample pre-alarm replay by manifest-validated record_id)
- POST /api/v1/verify-alarm          (strictly validated 250 Hz, 300s raw pre-alarm waveform payload)
"""

from __future__ import annotations

from collections import defaultdict, deque
import csv
import json
import math
import os
from pathlib import Path
import re
import time
from typing import Any, Literal
import urllib.error
import urllib.request

import joblib
import numpy as np
import pandas as pd
import wfdb
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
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
from corcue.experimental_policy import apply_experimental_policy
from corcue.perturbations import PERTURBATION_META, apply_synthetic_perturbation
from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array


ROOT_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT_DIR / "models" / "final_corcue_v1"
MANIFESTS_DIR = ROOT_DIR / "data" / "manifests"
RAW_DIR = ROOT_DIR / "data" / "raw" / "training"
TMP_WFDB_DIR = Path(os.environ.get("TMPDIR", "/tmp")) / "corcue_wfdb"
PHYSIONET_TRAINING_BASE_URL = "https://physionet.org/files/challenge-2015/1.0.0/training"
MAX_PHYSIONET_FILE_BYTES = 8 * 1024 * 1024  # 8 MiB per WFDB record guard

EXPECTED_FS_HZ = 250.0
EXPECTED_PRE_ALARM_SAMPLES = 75000
MAX_INPUT_SAMPLES = 85000
MAX_REQUEST_BODY_BYTES = 14 * 1024 * 1024  # 14 MiB local cap for 4ch x 75k JSON
VERCEL_SERVERLESS_MAX_BODY_BYTES = 4_500_000  # 4.5 MB platform ceiling on Vercel Functions


def _runtime_max_request_body_bytes() -> int:
    return VERCEL_SERVERLESS_MAX_BODY_BYTES if os.environ.get("VERCEL") else MAX_REQUEST_BODY_BYTES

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

_cors_origins_raw = os.environ.get("CORCUE_CORS_ORIGINS", "").strip()
if _cors_origins_raw:
    _origins = [o.strip() for o in _cors_origins_raw.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

_RATE_LIMIT_PER_MIN = int(os.environ.get("CORCUE_RATE_LIMIT_PER_MIN", "60"))
_RATE_WINDOW: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def enforce_bounds_and_rate_limit(request: Request, call_next):
    if request.method == "POST" and _RATE_LIMIT_PER_MIN > 0:
        client_host = request.client.host if request.client else "local"
        now = time.monotonic()
        q = _RATE_WINDOW[client_host]
        while q and (now - q[0]) > 60.0:
            q.popleft()
        if len(q) >= _RATE_LIMIT_PER_MIN:
            return JSONResponse(
                status_code=429,
                content={"detail": f"Inference rate limit exceeded ({_RATE_LIMIT_PER_MIN} requests / 60s)."},
            )
        q.append(now)

    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            max_bytes = _runtime_max_request_body_bytes()
            if int(content_length) > max_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": f"Request payload exceeds maximum runtime limit ({max_bytes} bytes)."},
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


class ChallengeCorcueRequest(BaseModel):
    record_id: str
    perturbation_mode: Literal[
        "clean",
        "ppg_removed",
        "abp_removed",
        "all_pulsatile_removed",
        "primary_ecg_lead_removed",
        "ecg_gaussian_noise_30s",
        "ecg_adc_clipping_15s",
        "pulsatile_flatline_onset_10s",
        "nan_burst_dropout_20pct_15s",
    ]
    policy_mode: Literal["frozen_v1_2_0", "experimental_bilateral_v1_3"] = "frozen_v1_2_0"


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
    use_experimental_policy: bool = False,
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
    if use_experimental_policy:
        decision = apply_experimental_policy(row_dict, prob, threshold)
    else:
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


def _remote_fetch_enabled() -> bool:
    return os.environ.get("CORCUE_ENABLE_PHYSIONET_FETCH", "1").strip() not in ("0", "false", "False", "no")


def _load_wfdb_record(rec_id: str) -> wfdb.Record:
    """Load validated Challenge 2015 WFDB record from local raw dir or /tmp PhysioNet cache."""
    if not RECORD_ID_PATTERN.match(rec_id):
        raise HTTPException(status_code=422, detail="Invalid record_id format.")
    manifests = _get_manifest_index()
    if rec_id not in manifests:
        raise HTTPException(status_code=404, detail=f"record_id {rec_id!r} not found in frozen manifests.")

    local_hea = RAW_DIR / f"{rec_id}.hea"
    local_mat = RAW_DIR / f"{rec_id}.mat"
    if local_hea.exists() and local_mat.exists():
        return wfdb.rdrecord(str(RAW_DIR / rec_id))

    if not _remote_fetch_enabled():
        raise HTTPException(
            status_code=503,
            detail="Full local PhysioNet recordings (data/raw/training) are not present on this host.",
        )

    TMP_WFDB_DIR.mkdir(parents=True, exist_ok=True)
    tmp_hea = TMP_WFDB_DIR / f"{rec_id}.hea"
    tmp_mat = TMP_WFDB_DIR / f"{rec_id}.mat"
    if not (tmp_hea.exists() and tmp_mat.exists() and tmp_hea.stat().st_size > 0 and tmp_mat.stat().st_size > 0):
        for ext, dest in (("hea", tmp_hea), ("mat", tmp_mat)):
            url = f"{PHYSIONET_TRAINING_BASE_URL}/{rec_id}.{ext}"
            part = TMP_WFDB_DIR / f".{rec_id}.{ext}.part"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "CorCue-Research-Runtime/1.2"})
                with urllib.request.urlopen(req, timeout=15) as resp:
                    payload = resp.read(MAX_PHYSIONET_FILE_BYTES + 1)
                if not payload or len(payload) > MAX_PHYSIONET_FILE_BYTES:
                    raise ValueError(f"Unexpected payload size for {rec_id}.{ext}")
                part.write_bytes(payload)
                os.replace(part, dest)
            except Exception as exc:
                if part.exists():
                    part.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=503,
                    detail=f"Public PhysioNet record fetch unavailable for {rec_id}.",
                ) from exc

    return wfdb.rdrecord(str(TMP_WFDB_DIR / rec_id))


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    bundle = _get_bundle()
    cfg = bundle["config"]
    manifests = _get_manifest_index()
    raw_available = RAW_DIR.exists()
    remote_fetch = _remote_fetch_enabled()
    return {
        "status": "ok",
        "model_id": cfg["model_id"],
        "feature_schema_version": cfg["feature_schema_version"],
        "evaluated_sampling_rate_hz": EXPECTED_FS_HZ,
        "pre_alarm_boundary_seconds": cfg["pre_alarm_boundary_seconds"],
        "manifest_records_indexed": len(manifests),
        "raw_physionet_dir_available": raw_available,
        "physionet_remote_fetch_enabled": remote_fetch,
        "recorded_case_inference_available": raw_available or remote_fetch,
        "runtime_environment": "vercel-serverless" if os.environ.get("VERCEL") else "local-host",
        "max_verify_alarm_body_bytes": _runtime_max_request_body_bytes(),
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

    rec = _load_wfdb_record(rec_id)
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
        for sample_v in ch.samples[:EXPECTED_PRE_ALARM_SAMPLES]:
            if sample_v is not None and (not math.isfinite(float(sample_v)) or abs(float(sample_v)) > 1e6):
                raise HTTPException(
                    status_code=422,
                    detail=f"Channel {ch.name!r} contains non-finite or extreme magnitude sample outside [-1e6, 1e6].",
                )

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


@app.post("/api/v1/challenge-corcue")
def challenge_corcue(req: ChallengeCorcueRequest) -> dict[str, Any]:
    """Run live 300s (75,000-sample) baseline + in-memory corrupted Challenge CorCue inference."""
    rec_id = req.record_id.strip()
    if not RECORD_ID_PATTERN.match(rec_id):
        raise HTTPException(status_code=422, detail="Invalid record_id format.")

    manifests = _get_manifest_index()
    meta = manifests.get(rec_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=f"record_id {rec_id!r} not found in frozen manifests.")

    t0 = time.perf_counter()
    rec = _load_wfdb_record(rec_id)
    fs = float(rec.fs)
    max_samples = min(EXPECTED_PRE_ALARM_SAMPLES, int(rec.sig_len))
    if abs(fs - EXPECTED_FS_HZ) > 1e-6 or max_samples < EXPECTED_PRE_ALARM_SAMPLES:
        raise HTTPException(status_code=422, detail="Record does not meet 250 Hz / 300.0s protocol.")

    sig_pre = np.asarray(rec.p_signal[:max_samples, :], dtype=float)
    orig_names = list(rec.sig_name)
    orig_units = list(rec.units)
    use_exp = req.policy_mode == "experimental_bilateral_v1_3"

    orig_resp = _run_frozen_inference(
        record_id=rec_id,
        alarm_type=meta["alarm_type"],  # type: ignore[arg-type]
        sig_matrix=sig_pre,
        sig_names=orig_names,
        units=orig_units,
        fs=fs,
        extra_warnings=["Live runtime clean 75,000-sample baseline."],
        use_experimental_policy=use_exp,
    )

    sig_mod, mod_names, mod_units = apply_synthetic_perturbation(
        sig_pre, orig_names, orig_units, fs, req.perturbation_mode, seed=1337
    )
    mod_resp = _run_frozen_inference(
        record_id=rec_id,
        alarm_type=meta["alarm_type"],  # type: ignore[arg-type]
        sig_matrix=sig_mod,
        sig_names=mod_names,
        units=mod_units,
        fs=fs,
        extra_warnings=[
            f"Live runtime synthetic perturbation ({req.perturbation_mode}) executed on full 75,000 samples.",
            f"Policy mode: {req.policy_mode}.",
        ],
        use_experimental_policy=use_exp,
    )

    n30 = int(round(30.0 * fs))
    def _channels_30s(mat: np.ndarray, chs: list[str]) -> list[dict[str, Any]]:
        out = []
        for ci, cn in enumerate(chs):
            if cn.upper() == "RESP":
                continue
            arr = mat[-n30:, ci]
            out.append({"name": cn, "samples": [None if not np.isfinite(v) else round(float(v), 4) for v in arr]})
        return out

    title, desc = PERTURBATION_META[req.perturbation_mode]
    return {
        "execution_mode": "LIVE_RUNTIME_CPU_INFERENCE",
        "runtime_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "record_id": rec_id,
        "alarm_type": meta["alarm_type"],
        "historical_label": int(meta["label"]),
        "policy_mode": req.policy_mode,
        "perturbation_mode": req.perturbation_mode,
        "perturbation_title": title,
        "perturbation_description": desc,
        "fs": fs,
        "window_start_sec": 270.0,
        "window_end_sec": 300.0,
        "original": {
            "response": orig_resp,
            "channels_30s": _channels_30s(sig_pre, orig_names),
        },
        "perturbed": {
            "response": mod_resp,
            "channels_30s": _channels_30s(sig_mod, mod_names),
        },
    }
