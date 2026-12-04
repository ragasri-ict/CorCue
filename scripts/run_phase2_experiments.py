"""Controlled Phase 2 experiments & ECG-only vs multisignal ablation (dev-only).

Strictly evaluates ONLY data/manifests/dev_short_manifest.csv (375 '*s' records)
using identical 5-fold Stratified CV splits (random_state=42) and nested 4-fold
inner CV threshold selection targeting >=99% genuine-alarm retention.

Candidates:
- C0: Preserved Milestone 1 HistGradientBoosting (v1.1.0 features, loaded from cache)
- C1: HistGradientBoosting with refined v1.2.0 physiological features
- C2: RandomForest with refined v1.2.0 physiological features
- C3: Hybrid Quality-Gated Policy + best calibrated ML model (with 3-state abstention)

Ablation (on identical splits):
- ECG-only (v1.2.0 ECG features + alarm_type) vs
- Multisignal (v1.2.0 ECG + PLETH + ABP + cross-signal features)
"""

from __future__ import annotations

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
from sklearn.metrics import brier_score_loss, confusion_matrix, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from corcue.policy import apply_hybrid_policy
from corcue.signals import FEATURE_SCHEMA_VERSION, extract_record_features


RAW_DIR = Path("data/raw/training")
DEV_MANIFEST = Path("data/manifests/dev_short_manifest.csv")
CACHE_DIR = Path("data/cache")
OUT_DIR = Path("reports")
C0_FEATURES_CSV = Path("models/candidates/c0_baseline/dev_short_features_1.1.0.csv")

ALARM_CATEGORIES = [
    "Asystole",
    "Bradycardia",
    "Tachycardia",
    "Ventricular_Flutter_Fib",
    "Ventricular_Tachycardia",
]

ECG_ONLY_NUMERIC_COLS = [
    "ecg_lead_count",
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
    "ecg_min_lead_max_pause_15s_sec",
    "ecg_max_lead_max_pause_15s_sec",
    "ecg_lead_sqi_diff_15s",
    "ecg_lead_rate_diff_15s_bpm",
    "ecg_second_lead_max_17beat_30s_bpm",
    "best_ecg_qrs_width_15s_ms",
    "best_ecg_hf_spike_ratio_15s",
    "best_ecg_crest_factor_15s",
    "best_ecg_morph_shift_onset_vs_base",
    "best_ecg_nan_frac_15s",
]

PULSATILE_AND_CROSS_NUMERIC_COLS = [
    "usable_pulsatile_10s_count",
    "usable_pulsatile_30s_count",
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
    "pleth_min4s_amp_ratio_15vbase",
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
    "abp_min4s_pp_ratio_15vbase",
    "abp_flatline_10s",
    "abp_clipping_10s",
    "best_pulsatile_sqi_10s",
    "best_pulsatile_sqi_30s",
    "best_pulsatile_rate_10s_bpm",
    "best_pulsatile_rate_30s_bpm",
    "best_pulsatile_rate_60s_bpm",
    "best_pulsatile_rate_delta_10v60_bpm",
    "best_pulsatile_max_pause_10s_sec",
    "best_pulsatile_max_pause_15s_sec",
    "best_pulsatile_max_pause_30s_sec",
    "best_pulsatile_flatline_10s",
    "best_pulsatile_nan_frac_15s",
    "ecg_pulsatile_rate_diff_10s_bpm",
    "ecg_pulsatile_rate_diff_30s_bpm",
    "ecg_pulsatile_sqi_diff_15s",
    "abp_pleth_rate_diff_30s_bpm",
]
MULTISIGNAL_BOOL_COLS = ["pleth_present", "abp_present"]
CATEGORICAL_COLS = ["alarm_type"]
FORBIDDEN_INPUT_COLUMNS = {"record_id", "label", "subset_suffix", "processing_ok", "error_message"}


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_or_extract_v12_dev_features(force: bool = False) -> tuple[pd.DataFrame, float, bool]:
    dev_df = pd.read_csv(DEV_MANIFEST)
    assert (dev_df["subset_suffix"] == "s").all(), "Safety check: dev manifest must contain only 's' records!"
    manifest_sha = _sha256_file(DEV_MANIFEST)

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_csv = CACHE_DIR / f"dev_short_features_{FEATURE_SCHEMA_VERSION}.csv"
    cache_meta = CACHE_DIR / f"dev_short_features_{FEATURE_SCHEMA_VERSION}.meta.json"

    if not force and cache_csv.exists() and cache_meta.exists():
        meta = json.loads(cache_meta.read_text(encoding="utf-8"))
        if meta.get("manifest_sha256") == manifest_sha and meta.get("schema_version") == FEATURE_SCHEMA_VERSION:
            t0 = time.time()
            return pd.read_csv(cache_csv), time.time() - t0, True

    t0 = time.time()
    rows = []
    for i, row in dev_df.iterrows():
        rf = extract_record_features(RAW_DIR, row["record_id"], row["alarm_type"])
        d = rf.to_dict()
        d["label"] = int(row["label"])
        rows.append(d)
        if (i + 1) % 75 == 0 or (i + 1) == len(dev_df):
            print(f"Extracted v1.2.0 dev features: {i + 1}/{len(dev_df)} ({time.time() - t0:.1f}s)", flush=True)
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


def build_feature_matrix(feat_df: pd.DataFrame, num_cols: list[str], bool_cols: list[str]) -> pd.DataFrame:
    used = set(num_cols) | set(bool_cols) | set(CATEGORICAL_COLS)
    assert not (used & FORBIDDEN_INPUT_COLUMNS), "Leakage guard triggered!"
    X = feat_df[num_cols + bool_cols + CATEGORICAL_COLS].copy()
    for c in num_cols + bool_cols:
        X[c] = X[c].astype(float)
    X["alarm_type"] = X["alarm_type"].astype(str)
    return X


def make_preprocessor(num_cols: list[str], bool_cols: list[str], impute: bool) -> ColumnTransformer:
    numeric = num_cols + bool_cols
    if impute:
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
        [("num", num_pipe, numeric), ("cat", cat_pipe, CATEGORICAL_COLS)],
        remainder="drop",
    )


def select_threshold_for_retention(y_true_train: np.ndarray, proba_train: np.ndarray, target_sens: float = 0.99) -> float:
    pos_scores = proba_train[y_true_train == 1]
    if len(pos_scores) == 0:
        return 0.50
    candidates = np.unique(np.concatenate([np.linspace(0.01, 0.50, 120), pos_scores - 1e-6]))
    candidates = candidates[candidates <= 0.50]
    for tau in sorted(candidates, reverse=True):
        if float(np.mean(pos_scores >= tau)) >= target_sens:
            return float(np.clip(tau, 0.01, 0.50))
    return 0.01


def compute_full_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_prob: np.ndarray | None = None,
    abstention_mask: np.ndarray | None = None,
) -> dict:
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    sens = float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0
    spec = float(tn / (tn + fp)) if (tn + fp) > 0 else 0.0
    ppv = float(tp / (tp + fp)) if (tp + fp) > 0 else 0.0
    npv = float(tn / (tn + fn)) if (tn + fn) > 0 else 0.0
    denom = tp + tn + fp + 5 * fn
    score = float((tp + tn) / denom) if denom > 0 else 0.0
    out = {
        "records": int(len(y_true)),
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "sensitivity": round(sens, 4),
        "specificity": round(spec, 4),
        "ppv": round(ppv, 4),
        "npv": round(npv, 4),
        "challenge_2015_score": round(score, 4),
    }
    if y_prob is not None:
        out["auroc"] = round(float(roc_auc_score(y_true, y_prob)), 4)
        out["brier_score"] = round(float(brier_score_loss(y_true, y_prob)), 4)
    if abstention_mask is not None:
        n_abs = int(np.sum(abstention_mask))
        out["abstention_count"] = n_abs
        out["abstention_rate"] = round(float(n_abs / len(y_true)), 4)
        out["coverage_rate"] = round(float((len(y_true) - n_abs) / len(y_true)), 4)
    return out


def run_nested_cv(
    make_pipe_fn,
    feat_df: pd.DataFrame,
    X: pd.DataFrame,
    y: np.ndarray,
    outer_cv: StratifiedKFold,
    apply_gate: bool = False,
    target_sens: float = 0.99,
) -> dict:
    oof_proba = np.zeros(len(y), dtype=float)
    oof_pred_raw = np.zeros(len(y), dtype=int)
    oof_pred_gated = np.zeros(len(y), dtype=int)
    oof_abstain = np.zeros(len(y), dtype=bool)
    oof_states: list[str] = [""] * len(y)
    fold_taus: list[float] = []

    for tr_idx, te_idx in outer_cv.split(X, y):
        X_tr, y_tr = X.iloc[tr_idx], y[tr_idx]
        X_te = X.iloc[te_idx]

        inner_cv = StratifiedKFold(n_splits=4, shuffle=True, random_state=42)
        inner_proba = cross_val_predict(make_pipe_fn(), X_tr, y_tr, cv=inner_cv, method="predict_proba")[:, 1]
        tau = select_threshold_for_retention(y_tr, inner_proba, target_sens=target_sens)
        fold_taus.append(round(tau, 4))

        pipe = make_pipe_fn()
        pipe.fit(X_tr, y_tr)
        te_proba = pipe.predict_proba(X_te)[:, 1]
        oof_proba[te_idx] = te_proba
        oof_pred_raw[te_idx] = (te_proba >= tau).astype(int)

        if apply_gate:
            for pos, row_idx in enumerate(te_idx):
                row_dict = feat_df.iloc[row_idx].to_dict()
                dec = apply_hybrid_policy(row_dict, float(te_proba[pos]), tau, enable_quality_gate=True)
                oof_pred_gated[row_idx] = dec.binary_for_eval
                oof_abstain[row_idx] = not dec.evidence_sufficient
                oof_states[row_idx] = dec.status
        else:
            oof_pred_gated[te_idx] = oof_pred_raw[te_idx]
            oof_states = ["Corroborating evidence" if p == 1 else "Discordant evidence — manual review" for p in oof_pred_raw]

    pred_final = oof_pred_gated if apply_gate else oof_pred_raw
    overall = compute_full_metrics(y, pred_final, y_prob=oof_proba, abstention_mask=oof_abstain if apply_gate else None)
    by_alarm = {}
    for alarm, grp_idx in feat_df.groupby("alarm_type").groups.items():
        idx_arr = np.array(sorted(grp_idx), dtype=int)
        by_alarm[str(alarm)] = compute_full_metrics(
            y[idx_arr],
            pred_final[idx_arr],
            y_prob=oof_proba[idx_arr] if len(np.unique(y[idx_arr])) > 1 else None,
            abstention_mask=oof_abstain[idx_arr] if apply_gate else None,
        )

    return {
        "overall": overall,
        "at_0_50": compute_full_metrics(y, (oof_proba >= 0.50).astype(int), y_prob=oof_proba),
        "fold_thresholds": fold_taus,
        "median_threshold": round(float(np.median(fold_taus)), 4),
        "by_alarm_type": by_alarm,
        "state_counts": pd.Series(oof_states).value_counts().to_dict(),
        "oof_proba": oof_proba,
        "oof_pred": pred_final,
        "oof_states": oof_states,
    }


def main() -> int:
    t_start = time.time()
    feat_v12, ext_sec, from_cache = load_or_extract_v12_dev_features(force=False)
    feat_v11 = pd.read_csv(C0_FEATURES_CSV)

    assert list(feat_v12["record_id"]) == list(feat_v11["record_id"]), "Record alignment mismatch!"
    y = feat_v12["label"].to_numpy()
    outer_cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    # C0 feature columns (v1.1.0)
    c0_num_cols = [c for c in ECG_ONLY_NUMERIC_COLS + PULSATILE_AND_CROSS_NUMERIC_COLS if c in feat_v11.columns]
    X_c0 = build_feature_matrix(feat_v11, c0_num_cols, MULTISIGNAL_BOOL_COLS)

    # v1.2.0 feature matrices (multisignal vs ECG-only ablation)
    all_v12_num = ECG_ONLY_NUMERIC_COLS + PULSATILE_AND_CROSS_NUMERIC_COLS
    X_v12_multi = build_feature_matrix(feat_v12, all_v12_num, MULTISIGNAL_BOOL_COLS)
    X_v12_ecg = build_feature_matrix(feat_v12, ECG_ONLY_NUMERIC_COLS, [])

    def make_hgb(num_cols: list[str], bool_cols: list[str]) -> Pipeline:
        return Pipeline(
            [
                ("prep", make_preprocessor(num_cols, bool_cols, impute=False)),
                (
                    "clf",
                    HistGradientBoostingClassifier(
                        max_depth=4,
                        max_iter=120,
                        learning_rate=0.05,
                        min_samples_leaf=10,
                        l2_regularization=1.0,
                        class_weight={0: 1.0, 1: 3.0},
                        random_state=42,
                    ),
                ),
            ]
        )

    def make_hgb_c0() -> Pipeline:
        return Pipeline(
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

    def make_rf(num_cols: list[str], bool_cols: list[str]) -> Pipeline:
        return Pipeline(
            [
                ("prep", make_preprocessor(num_cols, bool_cols, impute=True)),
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

    res_c0 = run_nested_cv(make_hgb_c0, feat_v11, X_c0, y, outer_cv, apply_gate=False)
    res_c1 = run_nested_cv(lambda: make_hgb(all_v12_num, MULTISIGNAL_BOOL_COLS), feat_v12, X_v12_multi, y, outer_cv, apply_gate=False)
    res_c2 = run_nested_cv(lambda: make_rf(all_v12_num, MULTISIGNAL_BOOL_COLS), feat_v12, X_v12_multi, y, outer_cv, apply_gate=False)
    res_c3_hgb = run_nested_cv(lambda: make_hgb(all_v12_num, MULTISIGNAL_BOOL_COLS), feat_v12, X_v12_multi, y, outer_cv, apply_gate=True)
    res_c3_rf = run_nested_cv(lambda: make_rf(all_v12_num, MULTISIGNAL_BOOL_COLS), feat_v12, X_v12_multi, y, outer_cv, apply_gate=True)

    # Controlled Ablation: ECG-only vs ECG + Independent Pulsatile (identical CV splits)
    abl_hgb_ecg = run_nested_cv(lambda: make_hgb(ECG_ONLY_NUMERIC_COLS, []), feat_v12, X_v12_ecg, y, outer_cv, apply_gate=False)
    abl_rf_ecg = run_nested_cv(lambda: make_rf(ECG_ONLY_NUMERIC_COLS, []), feat_v12, X_v12_ecg, y, outer_cv, apply_gate=False)

    def _strip_arrays(d: dict) -> dict:
        return {k: v for k, v in d.items() if k not in ("oof_proba", "oof_pred", "oof_states")}

    summary = {
        "split": "development_only_short_375",
        "feature_schema_version": FEATURE_SCHEMA_VERSION,
        "loaded_from_cache": from_cache,
        "feature_extraction_elapsed_sec": round(ext_sec, 2),
        "total_experiment_elapsed_sec": round(time.time() - t_start, 2),
        "candidates": {
            "C0_frozen_histgb_v11": _strip_arrays(res_c0),
            "C1_refined_histgb_v12": _strip_arrays(res_c1),
            "C2_refined_rf_v12": _strip_arrays(res_c2),
            "C3_hybrid_gated_histgb_v12": _strip_arrays(res_c3_hgb),
            "C3b_hybrid_gated_rf_v12": _strip_arrays(res_c3_rf),
        },
        "ablation_ecg_only_vs_multisignal": {
            "histgb_ecg_only": _strip_arrays(abl_hgb_ecg),
            "histgb_multisignal": _strip_arrays(res_c1),
            "rf_ecg_only": _strip_arrays(abl_rf_ecg),
            "rf_multisignal": _strip_arrays(res_c2),
        },
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "phase2_dev_experiments.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(
        {
            k: {
                "overall": v["overall"],
                "at_0_50": v["at_0_50"],
                "median_threshold": v["median_threshold"],
                "state_counts": v["state_counts"],
            }
            for k, v in summary["candidates"].items()
        },
        indent=2,
    ))
    print("\n--- ABLATION (ECG-ONLY vs MULTISIGNAL) ---")
    print(json.dumps(
        {k: v["overall"] for k, v in summary["ablation_ecg_only_vs_multisignal"].items()},
        indent=2,
    ))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
