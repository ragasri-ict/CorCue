"""Measure genuine single-episode CPU latency across locked holdout (*l, n=375).

Records:
- Record WFDB loading time
- Signal feature extraction time
- Frozen pipeline predict_proba + policy execution time
- End-to-end single-episode median & p95 latency
- Exact host CPU, OS, Python, and library versions
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import platform
import sys
import time

import joblib
import numpy as np
import pandas as pd
import sklearn
import scipy
import wfdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from corcue.policy import apply_hybrid_policy
from corcue.signals import PRE_ALARM_SECONDS, extract_features_from_array

RAW_DIR = ROOT / "data" / "raw" / "training"
HOLDOUT_MANIFEST = ROOT / "data" / "manifests" / "holdout_long_manifest.csv"
FINAL_DIR = ROOT / "models" / "final_corcue_v1"
REPORTS_DIR = ROOT / "reports"


def main() -> int:
    cfg = json.loads((FINAL_DIR / "model_config.json").read_text(encoding="utf-8"))
    pipe = joblib.load(FINAL_DIR / "model_pipeline.joblib")
    threshold = float(cfg["decision_policy"]["frozen_probability_threshold"])
    num_cols = cfg["feature_definitions"]["numeric_columns"]
    bool_cols = cfg["feature_definitions"]["bool_columns"]
    cat_cols = cfg["feature_definitions"]["categorical_columns"]
    feature_cols = num_cols + bool_cols + cat_cols

    manifest = pd.read_csv(HOLDOUT_MANIFEST)
    load_ms, feat_ms, infer_ms, total_ms = [], [], [], []

    # Warmup 3 records outside timed distribution
    for _, row in manifest.head(3).iterrows():
        rec = wfdb.rdrecord(str(RAW_DIR / str(row["record_id"])))
        rf = extract_features_from_array(
            np.asarray(rec.p_signal[:75000, :], dtype=float),
            list(rec.sig_name),
            float(rec.fs),
            str(row["record_id"]),
            str(row["alarm_type"]),
        )
        d = rf.to_dict()
        X_row = pd.DataFrame([{c: d[c] for c in feature_cols}])
        for c in num_cols + bool_cols:
            X_row[c] = X_row[c].astype(float)
        X_row["alarm_type"] = X_row["alarm_type"].astype(str)
        _ = pipe.predict_proba(X_row)[:, 1]

    for _, row in manifest.iterrows():
        rec_id = str(row["record_id"])
        alarm_type = str(row["alarm_type"])

        t0 = time.perf_counter()
        rec = wfdb.rdrecord(str(RAW_DIR / rec_id))
        fs = float(rec.fs)
        max_n = min(int(round(PRE_ALARM_SECONDS * fs)), int(rec.sig_len))
        sig_pre = np.asarray(rec.p_signal[:max_n, :], dtype=float)
        t1 = time.perf_counter()

        rf = extract_features_from_array(sig_pre, list(rec.sig_name), fs, rec_id, alarm_type)
        d = rf.to_dict()
        t2 = time.perf_counter()

        X_row = pd.DataFrame([{c: d[c] for c in feature_cols}])
        for c in num_cols + bool_cols:
            X_row[c] = X_row[c].astype(float)
        X_row["alarm_type"] = X_row["alarm_type"].astype(str)
        prob = float(pipe.predict_proba(X_row)[:, 1][0])
        _ = apply_hybrid_policy(d, prob, threshold, enable_quality_gate=True)
        t3 = time.perf_counter()

        load_ms.append((t1 - t0) * 1000.0)
        feat_ms.append((t2 - t1) * 1000.0)
        infer_ms.append((t3 - t2) * 1000.0)
        total_ms.append((t3 - t0) * 1000.0)

    def _stats(arr: list[float]) -> dict[str, float]:
        a = np.asarray(arr, dtype=float)
        return {
            "mean_ms": round(float(np.mean(a)), 2),
            "median_ms": round(float(np.median(a)), 2),
            "p95_ms": round(float(np.percentile(a, 95)), 2),
        }

    profile = {
        "benchmark_scope": "Single-episode sequential CPU latency over n=375 locked holdout WFDB episodes (after 3 warmup records)",
        "measured_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "environment": {
            "os": platform.platform(),
            "processor": platform.processor() or platform.machine(),
            "logical_cpus": os.cpu_count(),
            "python_version": platform.python_version(),
            "numpy_version": np.__version__,
            "scipy_version": scipy.__version__,
            "sklearn_version": sklearn.__version__,
            "wfdb_version": wfdb.__version__,
        },
        "stages": {
            "record_loading": _stats(load_ms),
            "feature_extraction": _stats(feat_ms),
            "model_and_policy_inference": _stats(infer_ms),
            "end_to_end_single_episode": _stats(total_ms),
        },
    }
    (REPORTS_DIR / "cpu_latency_profile.json").write_text(json.dumps(profile, indent=2), encoding="utf-8")
    print(json.dumps(profile, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
