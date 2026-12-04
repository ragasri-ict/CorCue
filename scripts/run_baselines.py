"""Cached feature extraction and development-only baseline evaluation (Steps 5 & 6).

Strictly loads ONLY data/manifests/dev_short_manifest.csv (375 short 's' records)
and enforces the 300.0s pre-alarm boundary. Never accesses held-out 'l' records.

Models evaluated (5-fold Stratified CV on dev ONLY):
- Baseline 0: Treat every alarm as genuine ('Corroborating evidence').
- Baseline 1: Deterministic alarm-specific SQI & multi-window (10s/30s/60s) rule.
- Baseline 2: LogisticRegression (cost-weighted, pipeline inside CV).
- Baseline 3: HistGradientBoostingClassifier (native NaN handling, inside CV).
- Baseline 4: RandomForestClassifier (lightweight CPU, inside CV).

Also performs nested-CV development-only threshold selection targeting >= 99%
genuine-alarm retention (reported strictly as a development-only target).
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corcue.signals import FEATURE_SCHEMA_VERSION, extract_record_features


RAW_DIR = Path("data/raw/training")
DEV_MANIFEST = Path("data/manifests/dev_short_manifest.csv")
PROTOCOL_PATH = Path("protocol.json")
CACHE_DIR = Path("data/cache")
OUT_DIR = Path("reports")

ALARM_CATEGORIES = [
    "Asystole",
    "Bradycardia",
    "Tachycardia",
    "Ventricular_Flutter_Fib",
    "Ventricular_Tachycardia",
]

# Explicit feature allowlist (auditable: never includes record_id, label, subset_suffix, or error fields)
NUMERIC_FEATURE_COLUMNS = [
    "ecg_lead_count",
    "usable_pulsatile_10s_count",
    "usable_pulsatile_30s_count",
    "best_ecg_sqi_10s",
    "best_ecg_sqi_30s",
    "best_ecg_sqi_60s",
    "best_ecg_rate_10s_bpm",
    "best_ecg_rate_30s_bpm",
    "best_ecg_rate_60s_bpm",
    "best_ecg_rate_delta_10v60_bpm",
    "best_ecg_min_5beat_10s_bpm",
    "best_ecg_min_5beat_30s_bpm",
    "best_ecg_max_17beat_30s_bpm",
    "best_ecg_max_17beat_60s_bpm",
    "best_ecg_max_pause_10s_sec",
    "best_ecg_max_pause_30s_sec",
    "best_ecg_rr_cv_30s",
    "best_ecg_rmssd_30s_ms",
    "best_ecg_vf_spectral_ratio_10s",
    "best_ecg_flatline_10s",
    "best_ecg_clipping_10s",
    "pleth_sqi_10s",
    "pleth_sqi_30s",
    "pleth_sqi_60s",
    "pleth_rate_10s_bpm",
    "pleth_rate_30s_bpm",
    "pleth_rate_60s_bpm",
    "pleth_max_pause_10s_sec",
    "pleth_max_pause_30s_sec",
    "pleth_flatline_10s",
    "pleth_clipping_10s",
    "abp_sqi_10s",
    "abp_sqi_30s",
    "abp_sqi_60s",
    "abp_rate_10s_bpm",
    "abp_rate_30s_bpm",
    "abp_rate_60s_bpm",
    "abp_max_pause_10s_sec",
    "abp_max_pause_30s_sec",
    "abp_systolic_10s_mmhg",
    "abp_pulse_pressure_10s_mmhg",
    "abp_pulse_pressure_60s_mmhg",
    "abp_pp_ratio_10v60",
    "abp_flatline_10s",
    "abp_clipping_10s",
    "best_pulsatile_sqi_10s",
    "best_pulsatile_sqi_30s",
    "best_pulsatile_rate_10s_bpm",
    "best_pulsatile_rate_30s_bpm",
    "best_pulsatile_rate_60s_bpm",
    "best_pulsatile_rate_delta_10v60_bpm",
    "best_pulsatile_max_pause_10s_sec",
    "best_pulsatile_max_pause_30s_sec",
    "best_pulsatile_flatline_10s",
    "ecg_pulsatile_rate_diff_10s_bpm",
    "ecg_pulsatile_rate_diff_30s_bpm",
    "abp_pleth_rate_diff_30s_bpm",
]
BOOL_FEATURE_COLUMNS = ["pleth_present", "abp_present"]
CATEGORICAL_FEATURE_COLUMNS = ["alarm_type"]
FORBIDDEN_INPUT_COLUMNS = {"record_id", "label", "subset_suffix", "processing_ok", "error_message"}


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_or_extract_dev_features(force: bool = False) -> tuple[pd.DataFrame, float, bool]:
    """Load cached dev features if valid for current manifest & schema, else extract."""
    dev_df = pd.read_csv(DEV_MANIFEST)
    assert (dev_df["subset_suffix"] == "s").all(), "Safety violation: non-'s' record in dev manifest!"
    manifest_sha = _sha256_file(DEV_MANIFEST)

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_csv = CACHE_DIR / f"dev_short_features_{FEATURE_SCHEMA_VERSION}.csv"
    cache_meta = CACHE_DIR / f"dev_short_features_{FEATURE_SCHEMA_VERSION}.meta.json"

    if not force and cache_csv.exists() and cache_meta.exists():
        meta = json.loads(cache_meta.read_text(encoding="utf-8"))
        if meta.get("manifest_sha256") == manifest_sha and meta.get("schema_version") == FEATURE_SCHEMA_VERSION:
            t0 = time.time()
            feat_df = pd.read_csv(cache_csv)
            return feat_df, time.time() - t0, True

    t0 = time.time()
    rows = []
    for i, row in dev_df.iterrows():
        rf = extract_record_features(RAW_DIR, row["record_id"], row["alarm_type"])
        d = rf.to_dict()
        d["label"] = int(row["label"])
        rows.append(d)
        if (i + 1) % 75 == 0 or (i + 1) == len(dev_df):
            print(f"Extracted dev features: {i + 1}/{len(dev_df)} ({time.time() - t0:.1f}s)", flush=True)
    elapsed = time.time() - t0
    feat_df = pd.DataFrame(rows)
    feat_df.to_csv(cache_csv, index=False)
    cache_meta.write_text(
        json.dumps(
            {
                "schema_version": FEATURE_SCHEMA_VERSION,
                "manifest_sha256": manifest_sha,
                "record_count": int(len(feat_df)),
                "extraction_elapsed_sec": round(elapsed, 3),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    return feat_df, elapsed, False


def classify_baseline1_rule(row: pd.Series) -> tuple[str, int, str]:
    """Deterministic multi-window (10s/30s/60s) alarm-specific physiological rule.

    Safety invariants:
    - Rate disagreement alone NEVER triggers 'Discordant evidence — manual review'.
    - Both 'Corroborating evidence' and 'Insufficient evidence — manual review'
      map to binary 1 in safety evaluation so uncertain alarms are never discounted.
    """
    if not bool(row["processing_ok"]):
        return "Insufficient evidence — manual review", 1, "Signal processing failed"

    alarm = str(row["alarm_type"])
    ecg_sqi_10 = row["best_ecg_sqi_10s"] if pd.notna(row["best_ecg_sqi_10s"]) else 0.0
    ecg_sqi_30 = row["best_ecg_sqi_30s"] if pd.notna(row["best_ecg_sqi_30s"]) else 0.0
    ecg_min5_10 = row["best_ecg_min_5beat_10s_bpm"]
    ecg_min5_30 = row["best_ecg_min_5beat_30s_bpm"]
    ecg_max17_30 = row["best_ecg_max_17beat_30s_bpm"]
    ecg_pause_10 = row["best_ecg_max_pause_10s_sec"]
    ecg_cv_30 = row["best_ecg_rr_cv_30s"]
    vf_ratio_10 = row["best_ecg_vf_spectral_ratio_10s"]

    puls_sqi_10 = row["best_pulsatile_sqi_10s"] if pd.notna(row["best_pulsatile_sqi_10s"]) else 0.0
    puls_sqi_30 = row["best_pulsatile_sqi_30s"] if pd.notna(row["best_pulsatile_sqi_30s"]) else 0.0
    puls_rate_10 = row["best_pulsatile_rate_10s_bpm"]
    puls_rate_30 = row["best_pulsatile_rate_30s_bpm"]
    puls_pause_10 = row["best_pulsatile_max_pause_10s_sec"]
    puls_flat_10 = row["best_pulsatile_flatline_10s"] if pd.notna(row["best_pulsatile_flatline_10s"]) else 1.0
    puls_src = row["best_pulsatile_source"]
    abp_pp_10 = row["abp_pulse_pressure_10s_mmhg"]

    good_puls_10 = puls_sqi_10 >= 0.50 and puls_flat_10 < 0.35 and pd.notna(puls_rate_10)
    good_puls_30 = puls_sqi_30 >= 0.50 and puls_flat_10 < 0.45 and pd.notna(puls_rate_30)

    if alarm == "Asystole":
        if good_puls_10 and pd.notna(puls_pause_10) and puls_pause_10 < 3.5 and puls_rate_10 >= 35.0:
            return (
                "Discordant evidence — manual review",
                0,
                f"Continuous {puls_src} perfusion in 10s onset window ({puls_rate_10:.1f} bpm, pause {puls_pause_10:.2f}s, SQI {puls_sqi_10:.2f})",
            )
        if pd.notna(ecg_pause_10) and ecg_pause_10 >= 3.8:
            return "Corroborating evidence", 1, f"ECG pause {ecg_pause_10:.2f}s in final 10s without regular pulse"
        if not good_puls_10 and ecg_sqi_10 < 0.35:
            return "Insufficient evidence — manual review", 1, "Low ECG and pulsatile quality in 10s onset window"
        return "Corroborating evidence", 1, "No affirmative continuous pulse excluding asystole"

    if alarm == "Bradycardia":
        ecg_min5 = ecg_min5_10 if pd.notna(ecg_min5_10) else ecg_min5_30
        if (
            good_puls_10
            and puls_rate_10 > 50.0
            and (not good_puls_30 or puls_rate_30 > 48.0)
            and (ecg_sqi_10 < 0.40 or (pd.notna(ecg_min5) and ecg_min5 > 48.0))
        ):
            return (
                "Discordant evidence — manual review",
                0,
                f"{puls_src} 10s rate {puls_rate_10:.1f} bpm (>50) and no ECG <48 bpm bradycardia",
            )
        if (good_puls_10 and puls_rate_10 <= 48.0) or (ecg_sqi_10 >= 0.40 and pd.notna(ecg_min5) and ecg_min5 <= 45.0):
            return "Corroborating evidence", 1, "Bradycardic rate observed in ECG and/or pulsatile signal"
        return "Insufficient evidence — manual review", 1, "Insufficient signal quality to exclude bradycardia"

    if alarm == "Tachycardia":
        if (
            good_puls_10
            and puls_rate_10 < 120.0
            and (not good_puls_30 or puls_rate_30 < 125.0)
            and (ecg_sqi_30 < 0.40 or (pd.notna(ecg_max17_30) and ecg_max17_30 < 128.0))
        ):
            return (
                "Discordant evidence — manual review",
                0,
                f"{puls_src} 10s rate {puls_rate_10:.1f} bpm (<120) without sustained ECG tachycardia",
            )
        if (ecg_sqi_30 >= 0.35 and pd.notna(ecg_max17_30) and ecg_max17_30 >= 130.0) or (
            good_puls_10 and puls_rate_10 >= 125.0
        ):
            return "Corroborating evidence", 1, "Elevated rate consistent with tachycardia"
        return "Insufficient evidence — manual review", 1, "Insufficient signal quality to exclude tachycardia"

    if alarm == "Ventricular_Tachycardia":
        # Guard: only flag discordant when BOTH clean pulsatile AND clean ECG show regular normocardia
        if (
            good_puls_10
            and puls_sqi_10 >= 0.60
            and puls_rate_10 < 95.0
            and ecg_sqi_30 >= 0.55
            and pd.notna(ecg_max17_30)
            and ecg_max17_30 < 105.0
            and pd.notna(ecg_cv_30)
            and ecg_cv_30 < 0.12
        ):
            return (
                "Discordant evidence — manual review",
                0,
                f"Regular {puls_src} ({puls_rate_10:.1f} bpm) and stable ECG ({ecg_max17_30:.1f} bpm, CV {ecg_cv_30:.2f})",
            )
        if (pd.notna(ecg_max17_30) and ecg_max17_30 >= 100.0) or (good_puls_10 and puls_rate_10 >= 100.0):
            return "Corroborating evidence", 1, "Rate >= 100 bpm observed in pre-alarm window"
        return "Insufficient evidence — manual review", 1, "Indeterminate VT evidence; manual review required"

    if alarm == "Ventricular_Flutter_Fib":
        abp_ok = (puls_src != "ABP") or (pd.notna(abp_pp_10) and abp_pp_10 >= 15.0)
        if good_puls_10 and puls_sqi_10 >= 0.55 and abp_ok and pd.notna(puls_pause_10) and puls_pause_10 < 2.5:
            return (
                "Discordant evidence — manual review",
                0,
                f"Organized {puls_src} perfusion in final 10s ({puls_rate_10:.1f} bpm, SQI {puls_sqi_10:.2f})",
            )
        if (pd.notna(vf_ratio_10) and vf_ratio_10 >= 0.40) or not good_puls_10:
            return "Corroborating evidence", 1, "Loss of organized pulse or elevated 3-9 Hz oscillatory power"
        return "Insufficient evidence — manual review", 1, "Indeterminate VF evidence; manual review required"

    return "Insufficient evidence — manual review", 1, "Unknown alarm category"


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    sens = float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0
    spec = float(tn / (tn + fp)) if (tn + fp) > 0 else 0.0
    denom = tp + tn + fp + 5 * fn
    challenge_score = float((tp + tn) / denom) if denom > 0 else 0.0
    return {
        "records": int(len(y_true)),
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "sensitivity": round(sens, 4),
        "specificity": round(spec, 4),
        "challenge_2015_score": round(challenge_score, 4),
    }


def build_feature_matrix(feat_df: pd.DataFrame) -> pd.DataFrame:
    """Construct leakage-audited model input DataFrame from explicit allowlist."""
    all_cols = NUMERIC_FEATURE_COLUMNS + BOOL_FEATURE_COLUMNS + CATEGORICAL_FEATURE_COLUMNS
    assert not (set(all_cols) & FORBIDDEN_INPUT_COLUMNS), "Forbidden column leaked into feature matrix!"
    X = feat_df[all_cols].copy()
    for c in NUMERIC_FEATURE_COLUMNS + BOOL_FEATURE_COLUMNS:
        X[c] = X[c].astype(float)
    X["alarm_type"] = X["alarm_type"].astype(str)
    return X


def select_threshold_for_retention(y_true_train: np.ndarray, proba_train: np.ndarray, target_sens: float = 0.99) -> float:
    """Find highest threshold <= 0.50 achieving target_sens on training-fold probabilities."""
    pos_scores = proba_train[y_true_train == 1]
    if len(pos_scores) == 0:
        return 0.50
    # Candidate thresholds just below each positive probability (plus standard grid)
    candidates = np.unique(np.concatenate([np.linspace(0.01, 0.50, 100), pos_scores - 1e-6]))
    candidates = candidates[candidates <= 0.50]
    best_tau = 0.01
    for tau in sorted(candidates, reverse=True):
        sens = float(np.mean(pos_scores >= tau))
        if sens >= target_sens:
            best_tau = float(tau)
            break
    return float(np.clip(best_tau, 0.01, 0.50))


def nested_cv_threshold_eval(
    make_pipeline_fn, X: pd.DataFrame, y: np.ndarray, outer_cv: StratifiedKFold, target_sens: float = 0.99
) -> tuple[np.ndarray, np.ndarray, list[float]]:
    """Evaluate fixed-0.50 and nested-CV retention-calibrated predictions with zero leakage."""
    oof_proba = np.zeros(len(y), dtype=float)
    oof_pred_calibrated = np.zeros(len(y), dtype=int)
    fold_taus: list[float] = []

    for train_idx, test_idx in outer_cv.split(X, y):
        X_tr, y_tr = X.iloc[train_idx], y[train_idx]
        X_te = X.iloc[test_idx]

        # Inner CV on training fold ONLY to select threshold without leakage
        inner_cv = StratifiedKFold(n_splits=4, shuffle=True, random_state=42)
        inner_proba = cross_val_predict(make_pipeline_fn(), X_tr, y_tr, cv=inner_cv, method="predict_proba")[:, 1]
        tau = select_threshold_for_retention(y_tr, inner_proba, target_sens=target_sens)
        fold_taus.append(round(tau, 4))

        pipe = make_pipeline_fn()
        pipe.fit(X_tr, y_tr)
        te_proba = pipe.predict_proba(X_te)[:, 1]
        oof_proba[test_idx] = te_proba
        oof_pred_calibrated[test_idx] = (te_proba >= tau).astype(int)

    return oof_proba, oof_pred_calibrated, fold_taus


def _preprocessor(impute_numeric: bool) -> ColumnTransformer:
    num_cols = NUMERIC_FEATURE_COLUMNS + BOOL_FEATURE_COLUMNS
    if impute_numeric:
        num_pipe = Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median", add_indicator=True)),
                ("scaler", StandardScaler()),
            ]
        )
    else:
        num_pipe = "passthrough"
    cat_pipe = OneHotEncoder(categories=[ALARM_CATEGORIES], handle_unknown="ignore", sparse_output=False)
    return ColumnTransformer(
        [("num", num_pipe, num_cols), ("cat", cat_pipe, CATEGORICAL_FEATURE_COLUMNS)],
        remainder="drop",
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force-extract", action="store_true", help="Recompute cached dev features.")
    args = parser.parse_args()

    if not DEV_MANIFEST.exists():
        print(f"ERROR: {DEV_MANIFEST} not found.", file=sys.stderr)
        return 1

    feat_df, extract_sec, from_cache = load_or_extract_dev_features(force=args.force_extract)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    y_true = feat_df["label"].to_numpy()
    X_df = build_feature_matrix(feat_df)

    # Baseline 0: All alarms treated as genuine
    b0_metrics = compute_metrics(y_true, np.ones_like(y_true))

    # Baseline 1: Deterministic multi-window rule
    b1_out = feat_df.apply(classify_baseline1_rule, axis=1)
    feat_df["b1_state"] = [x[0] for x in b1_out]
    feat_df["b1_pred"] = [x[1] for x in b1_out]
    feat_df["b1_rationale"] = [x[2] for x in b1_out]
    b1_metrics = compute_metrics(y_true, feat_df["b1_pred"].to_numpy())
    b1_by_alarm = {
        alarm: {
            **compute_metrics(grp["label"].to_numpy(), grp["b1_pred"].to_numpy()),
            "states": grp["b1_state"].value_counts().to_dict(),
        }
        for alarm, grp in feat_df.groupby("alarm_type")
    }

    outer_cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    def make_lr() -> Pipeline:
        return Pipeline(
            [
                ("prep", _preprocessor(impute_numeric=True)),
                ("clf", LogisticRegression(max_iter=1000, class_weight={0: 1.0, 1: 3.0}, random_state=42)),
            ]
        )

    def make_hgb() -> Pipeline:
        return Pipeline(
            [
                ("prep", _preprocessor(impute_numeric=False)),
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

    def make_rf() -> Pipeline:
        return Pipeline(
            [
                ("prep", _preprocessor(impute_numeric=True)),
                (
                    "clf",
                    RandomForestClassifier(
                        n_estimators=200,
                        max_depth=8,
                        min_samples_leaf=4,
                        class_weight={0: 1.0, 1: 3.0},
                        n_jobs=-1,
                        random_state=42,
                    ),
                ),
            ]
        )

    t_models = time.time()
    lr_proba, lr_cal_pred, lr_taus = nested_cv_threshold_eval(make_lr, X_df, y_true, outer_cv)
    hgb_proba, hgb_cal_pred, hgb_taus = nested_cv_threshold_eval(make_hgb, X_df, y_true, outer_cv)
    rf_proba, rf_cal_pred, rf_taus = nested_cv_threshold_eval(make_rf, X_df, y_true, outer_cv)
    models_sec = time.time() - t_models

    missing_summary = {
        "pleth_missing_records": int((~feat_df["pleth_present"]).sum()),
        "abp_missing_records": int((~feat_df["abp_present"]).sum()),
        "both_pulsatile_missing_records": int((~feat_df["pleth_present"] & ~feat_df["abp_present"]).sum()),
        "usable_pulsatile_10s_zero_records": int((feat_df["usable_pulsatile_10s_count"] == 0).sum()),
        "processing_failures": int((~feat_df["processing_ok"]).sum()),
        "failed_record_ids": feat_df.loc[~feat_df["processing_ok"], "record_id"].tolist(),
    }

    report = {
        "split": "development_only_short_375",
        "feature_schema_version": FEATURE_SCHEMA_VERSION,
        "loaded_from_cache": from_cache,
        "feature_extraction_elapsed_sec": round(extract_sec, 2),
        "model_cv_elapsed_sec": round(models_sec, 2),
        "missing_and_failures": missing_summary,
        "baseline_0_all_genuine": b0_metrics,
        "baseline_1_deterministic_rule": {
            "overall": b1_metrics,
            "state_distribution": feat_df["b1_state"].value_counts().to_dict(),
            "by_alarm_type": b1_by_alarm,
        },
        "baseline_2_logistic_regression_5fold_cv": {
            "at_threshold_0_50": compute_metrics(y_true, (lr_proba >= 0.50).astype(int)),
            "at_nested_cv_target_99_retention": compute_metrics(y_true, lr_cal_pred),
            "nested_fold_thresholds": lr_taus,
        },
        "baseline_3_hist_gradient_boosting_5fold_cv": {
            "at_threshold_0_50": compute_metrics(y_true, (hgb_proba >= 0.50).astype(int)),
            "at_nested_cv_target_99_retention": compute_metrics(y_true, hgb_cal_pred),
            "nested_fold_thresholds": hgb_taus,
        },
        "baseline_4_random_forest_5fold_cv": {
            "at_threshold_0_50": compute_metrics(y_true, (rf_proba >= 0.50).astype(int)),
            "at_nested_cv_target_99_retention": compute_metrics(y_true, rf_cal_pred),
            "nested_fold_thresholds": rf_taus,
        },
        "disclaimer": (
            "Development-only 5-fold Stratified CV (and nested CV for threshold target >=99% genuine-alarm "
            "retention). NOT independent clinical validation; held-out 'l' records were not accessed."
        ),
    }

    (OUT_DIR / "dev_baselines_summary.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    feat_df["lr_oof_proba"] = lr_proba
    feat_df["hgb_oof_proba"] = hgb_proba
    feat_df["rf_oof_proba"] = rf_proba
    feat_df.to_csv(OUT_DIR / "dev_baseline_predictions.csv", index=False)
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
