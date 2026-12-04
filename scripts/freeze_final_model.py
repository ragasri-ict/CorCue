"""Freeze final selected model (C3b Hybrid Quality-Gated Random Forest v1.2.0).

Strictly uses development data ONLY (data/manifests/dev_short_manifest.csv, 375 '*s' records)
and freezes model pipeline, fitted preprocessing, feature definitions, nested-CV threshold,
evidence-gating policy metadata, random seeds, dependency versions, manifest hashes, and Git commit.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
import platform
import subprocess
import sys

import joblib
import numpy as np
import pandas as pd
import scipy
import sklearn
import wfdb
from sklearn.ensemble import RandomForestClassifier
from sklearn.pipeline import Pipeline

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corcue.signals import FEATURE_SCHEMA_VERSION, PRE_ALARM_SECONDS
from scripts.run_phase2_experiments import (
    ALARM_CATEGORIES,
    CATEGORICAL_COLS,
    ECG_ONLY_NUMERIC_COLS,
    MULTISIGNAL_BOOL_COLS,
    PULSATILE_AND_CROSS_NUMERIC_COLS,
    build_feature_matrix,
    make_preprocessor,
)


DEV_MANIFEST = Path("data/manifests/dev_short_manifest.csv")
HOLDOUT_MANIFEST = Path("data/manifests/holdout_long_manifest.csv")
PROTOCOL_PATH = Path("protocol.json")
DEV_CACHE_CSV = Path(f"data/cache/dev_short_features_{FEATURE_SCHEMA_VERSION}.csv")
EXP_SUMMARY_JSON = Path("reports/phase2_dev_experiments.json")
FINAL_DIR = Path("models/final_corcue_v1")


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def git_commit_hash() -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            check=False,
        )
        return res.stdout.strip() or "uncommitted"
    except Exception:  # noqa: BLE001
        return "unknown"


def main() -> int:
    if not DEV_CACHE_CSV.exists() or not EXP_SUMMARY_JSON.exists():
        print("ERROR: Run scripts/run_phase2_experiments.py first.", file=sys.stderr)
        return 1

    dev_manifest = pd.read_csv(DEV_MANIFEST)
    assert (dev_manifest["subset_suffix"] == "s").all(), "Safety guard: non-dev records in dev manifest!"
    feat_df = pd.read_csv(DEV_CACHE_CSV)
    assert len(feat_df) == 375 and list(feat_df["record_id"]) == list(dev_manifest["record_id"])

    exp = json.loads(EXP_SUMMARY_JSON.read_text(encoding="utf-8"))
    c3b_info = exp["candidates"]["C3b_hybrid_gated_rf_v12"]
    frozen_threshold = float(c3b_info["median_threshold"])

    all_num_cols = ECG_ONLY_NUMERIC_COLS + PULSATILE_AND_CROSS_NUMERIC_COLS
    X_dev = build_feature_matrix(feat_df, all_num_cols, MULTISIGNAL_BOOL_COLS)
    y_dev = feat_df["label"].to_numpy()

    final_pipe = Pipeline(
        [
            ("prep", make_preprocessor(all_num_cols, MULTISIGNAL_BOOL_COLS, impute=True)),
            (
                "clf",
                RandomForestClassifier(
                    n_estimators=250,
                    max_depth=8,
                    min_samples_leaf=4,
                    class_weight={0: 1.0, 1: 3.0},
                    n_jobs=-1,
                    random_state=42,
                ),
            ),
        ]
    )
    final_pipe.fit(X_dev, y_dev)

    # Also fit C0 comparator pipeline strictly on dev v1.1.0 features for locked holdout benchmark
    c0_df = pd.read_csv("models/candidates/c0_baseline/dev_short_features_1.1.0.csv")
    c0_num_cols = [c for c in all_num_cols if c in c0_df.columns]
    X_c0 = build_feature_matrix(c0_df, c0_num_cols, MULTISIGNAL_BOOL_COLS)
    from sklearn.ensemble import HistGradientBoostingClassifier

    c0_pipe = Pipeline(
        [
            ("prep", make_preprocessor(c0_num_cols, MULTISIGNAL_BOOL_COLS, impute=False)),
            (
                "clf",
                HistGradientBoostingClassifier(
                    max_depth=4,
                    max_iter=100,
                    learning_rate=0.05,
                    min_samples_leaf=10,
                    class_weight={0: 1.0, 1: 3.0},
                    random_state=42,
                ),
            ),
        ]
    )
    c0_pipe.fit(X_c0, c0_df["label"].to_numpy())
    c0_threshold = float(exp["candidates"]["C0_frozen_histgb_v11"]["median_threshold"])

    FINAL_DIR.mkdir(parents=True, exist_ok=True)
    pipe_path = FINAL_DIR / "model_pipeline.joblib"
    c0_pipe_path = FINAL_DIR / "c0_comparator_pipeline.joblib"
    joblib.dump(final_pipe, pipe_path)
    joblib.dump(c0_pipe, c0_pipe_path)

    config = {
        "model_id": "corcue-hybrid-rf-v1.2.0",
        "selected_candidate": "C3b_hybrid_gated_rf_v12",
        "frozen_at_utc": datetime.now(timezone.utc).isoformat(),
        "pre_alarm_boundary_seconds": PRE_ALARM_SECONDS,
        "feature_schema_version": FEATURE_SCHEMA_VERSION,
        "feature_definitions": {
            "numeric_columns": all_num_cols,
            "bool_columns": MULTISIGNAL_BOOL_COLS,
            "categorical_columns": CATEGORICAL_COLS,
            "alarm_categories": ALARM_CATEGORIES,
            "total_raw_features": len(all_num_cols) + len(MULTISIGNAL_BOOL_COLS) + len(CATEGORICAL_COLS),
        },
        "decision_policy": {
            "policy_module": "corcue.policy.apply_hybrid_policy",
            "enable_quality_gate": True,
            "frozen_probability_threshold": frozen_threshold,
            "threshold_selection_method": "Median of 5 outer nested-CV folds targeting >=99% genuine-alarm retention on dev_short_manifest ONLY",
            "nested_fold_thresholds": c3b_info["fold_thresholds"],
            "asystole_pause_safety_guard_sec": 3.5,
            "permitted_output_states": [
                "Corroborating evidence",
                "Discordant evidence — manual review",
                "Insufficient evidence — manual review",
            ],
            "operational_eval_mapping": {
                "Corroborating evidence": 1,
                "Insufficient evidence — manual review": 1,
                "Discordant evidence — manual review": 0,
            },
        },
        "hyperparameters": {
            "classifier": "RandomForestClassifier",
            "n_estimators": 250,
            "max_depth": 8,
            "min_samples_leaf": 4,
            "class_weight": {"0": 1.0, "1": 3.0},
            "random_state": 42,
            "imputer": "SimpleImputer(strategy='median', add_indicator=True)",
            "scaler": "StandardScaler()",
            "encoder": "OneHotEncoder(fixed_categories=ALARM_CATEGORIES)",
        },
        "c0_comparator": {
            "model_id": "c0-histgb-v1.1.0",
            "frozen_threshold": c0_threshold,
            "numeric_columns": c0_num_cols,
            "pipeline_sha256": sha256_file(c0_pipe_path),
        },
        "provenance": {
            "git_commit_before_freeze": git_commit_hash(),
            "protocol_sha256": sha256_file(PROTOCOL_PATH),
            "dev_manifest_sha256": sha256_file(DEV_MANIFEST),
            "holdout_manifest_sha256": sha256_file(HOLDOUT_MANIFEST),
            "pipeline_sha256": sha256_file(pipe_path),
            "python_version": platform.python_version(),
            "platform": platform.platform(),
            "library_versions": {
                "numpy": np.__version__,
                "pandas": pd.__version__,
                "scipy": scipy.__version__,
                "scikit_learn": sklearn.__version__,
                "wfdb": wfdb.__version__,
                "joblib": joblib.__version__,
            },
        },
    }

    cfg_path = FINAL_DIR / "model_config.json"
    cfg_path.write_text(json.dumps(config, indent=2), encoding="utf-8")
    print(f"Frozen model saved to {FINAL_DIR}")
    print(f"Selected threshold: {frozen_threshold} (from nested dev CV folds {c3b_info['fold_thresholds']})")
    print(f"Pipeline SHA-256: {config['provenance']['pipeline_sha256']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
