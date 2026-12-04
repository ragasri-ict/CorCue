# Corcue — Milestone 1 Go/No-Go Validation Report

**Date**: 2026-12-04  
**Decision**: **GO** (Conditional on disciplined scope for remaining ~4–5 hours; see Section 9)  
**Scope**: Milestone 1 validation on **development data only** (`375` short `*s` records). Held-out long (`*l`) records were **never** used for feature selection, hyperparameter tuning, threshold selection, or model selection, and final held-out evaluation has **not** been run.

---

## 1. Environment & Dataset Availability

### Inspected Compute Environment
- **OS**: Microsoft Windows 10 Pro (`10.0.19045`, 64-bit)
- **CPU**: Intel(R) Core(TM) i5-7300U @ 2.60 GHz (2 physical cores, 4 logical processors)
- **RAM**: 15.84 GB
- **Disk**: 104.27 GB free / 323.2 GB used on `C:`
- **Python**: `3.11.9` (isolated `.venv` with `wfdb==5.17.0`, `scipy==1.17.1`, `numpy==2.4.6`, `pandas==3.1.2`, `scikit-learn==1.9.1`, `matplotlib==3.11.2`, `neurokit2==0.3.0`, `requests==2.34.2`)
- **Node.js**: `v24.21.0` | **Git**: `2.55.0.windows.3`

### Official Dataset Verification & Download
- **Source**: PhysioNet/Computing in Cardiology Challenge 2015 v1.0.0 (`https://physionet.org/content/challenge-2015/1.0.0/`, DOI `10.13026/c9fg-a467`)
- **License**: Open Data Commons Attribution License v1.0 (`ODC-By v1.0`) for data; root `LICENSE.txt` is GNU GPL v3 for challenge sample entry code.
- **Archive**: `data/raw/training.zip` (`338,623,761` bytes / `322.94 MiB`), downloaded via resumable parallel HTTP Range requests (`scripts/parallel_download.py`).
  - `training.zip` SHA-256: `1f191ca45f555f05ae23be67c34923e2e1624051669bd24a0e49bdad7e5ef686`
  - `zipfile.testzip()`: passed (`1506` members).
  - Official `data/raw/training/SHA256SUMS` verification: **`1502 / 1502` entries verified with `0` mismatches**.
- **Git hygiene**: Raw waveform data (`data/raw/`, `*.hea`, `*.mat`, `*.dat`) and `.venv/` are excluded in `.gitignore`.

---

## 2. Data Audit Results

Executed via `scripts/audit_dataset.py` across all 750 public records (`reports/dataset_audit_summary.json`, `reports/dataset_audit.csv`):

- **Successfully loaded records**: **750 / 750** (`load_error_count: 0`, `duplicate_record_ids: 0`)
- **Sampling rate**: `250.0 Hz` across all `750` records
- **Subset counts & exact durations**:
  - Short (`*s`): **375** records, all exactly `300.0 s` (`75,000` samples; `153` true alarms, `222` false alarms)
  - Long (`*l`): **375** records, all exactly `330.0 s` (`82,500` samples; `141` true alarms, `234` false alarms)
- **Alarm category distribution (`*s` dev / `*l` holdout)**:
  - `Ventricular_Tachycardia`: `169` (`45` true, `124` false) / `172` (`44` true, `128` false) — total `341`
  - `Tachycardia`: `72` (`68` true, `4` false) / `68` (`63` true, `5` false) — total `140`
  - `Asystole`: `59` (`12` true, `47` false) / `63` (`10` true, `53` false) — total `122`
  - `Bradycardia`: `45` (`26` true, `19` false) / `44` (`20` true, `24` false) — total `89`
  - `Ventricular_Flutter_Fib`: `30` (`2` true, `28` false) / `28` (`4` true, `24` false) — total `58`
- **Channel availability (all 750 records)**:
  - Every record contains 2 ECG leads (`mV`) and at least 1 pulsatile channel (`has_neither_pleth_nor_abp: 0`):
    - `PLETH (NU)`: `627 / 750` (`83.6%`)
    - `ABP (mmHg)`: `343 / 750` (`45.7%`)
    - Both `PLETH` and `ABP`: `220 / 750` (`29.3%`)
    - `RESP (NU)`: `278 / 750` (`37.1%`)
- **Signal anomalies observed**:
  - `112 / 750` records (`56 / 375` in dev `*s`) contain `NaN` segments (either whole-channel disconnects such as `v148s` `ABP=100% NaN` or brief lead-off segments).
  - `31 / 750` records contain a zero-variance channel over `[0, 300) s`.
- **Waveform verification plots**: Generated **24** multi-channel PNG plots (`reports/figures/audit_waveforms/*.png`) covering all 5 alarm types and both true/false classes, visually inspected (`a104s`, `b216s`, `v100s`, `v254s`).

---

## 3. Verified Split Protocol & Leakage Controls

Frozen in [protocol.json](file:///c:/Users/Lenovo/Projects/CorCue/protocol.json) by `scripts/freeze_protocol.py`:

| Split | Suffix | Records | True | False | Duration Used | Manifest SHA-256 |
|---|---|---:|---:|---:|---|---|
| Development | `s` | 375 | 153 | 222 | `300.0 s` | `c8d84d5fe207bcd346d886d7e15ba2d4830dd577041b5f643a69af6922194631` |
| Locked Holdout | `l` | 375 | 141 | 234 | `300.0 s` max (post-alarm prohibited) | `7d5e17de6f742de3e63789894619cd215ce48c29c02220c87e6e1f9e6962fad9` |

- **Patient-level grouping limitation**: Official PhysioNet Challenge 2015 documentation confirms that the short (`s`) and long (`l`) subsets come from **mutually exclusive patient populations** (zero cross-split patient leakage). However, WFDB `.hea` comments contain only `[alarm_type, "True/False alarm"]` and no patient IDs, while up to 3 alarms per category (>= 5 min apart) may come from the same patient. Therefore, internal CV within `dev_short_manifest.csv` cannot group by patient ID and may exhibit minor within-patient correlation.
- **Leakage guards verified**:
  - `corcue/signals.py` slices `rec.p_signal[:min(round(300.0 * fs), sig_len), :]` at load time and never reads `rec.comments`.
  - `scripts/run_baselines.py` enforces an explicit feature allowlist (`FORBIDDEN_INPUT_COLUMNS = {"record_id", "label", "subset_suffix", "processing_ok", "error_message"}`) and fits all imputation/scaling inside CV `Pipeline` folds.

---

## 4. Signal Processing Pipeline & Unit Tests

Implemented in [corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py) (v`1.1.0`):
- **Multi-window alarm-centered horizons**: Trailing **10s** (`[290, 300]s` ANSI/AAMI EC13 onset), **30s** (`[270, 300]s` rhythm context), and **60s** (`[240, 300]s` hemodynamic baseline) plus `10s - 60s` rate deltas and ABP pulse-pressure ratios.
- **Features**: Pan-Tompkins-inspired QRS rate/min-5-beat/max-17-beat/max-pause/RR-CV/RMSSD, PLETH & ABP systolic pulse rates, beat-template Pearson correlation SQI, ABP systolic/diastolic/pulse pressure (`mmHg`), 3–9 Hz Welch VF spectral power ratio, flatline/clipping fractions, cross-signal rate differences, and explicit channel presence flags.
- **Inference contract defined** (no UI built): [corcue/contract.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/contract.py) and [docs/INFERENCE_CONTRACT.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/INFERENCE_CONTRACT.md).
- **Test suite (`unittest discover -s tests -v`)**: **13 / 13 tests passed in `0.968 s`** (covering missing channels, invalid/all-NaN signals, post-alarm leakage immutability, split/protocol SHA-256 integrity, exact metrics, deterministic extraction, and rate-disagreement safety guard).

---

## 5. Preliminary Development-Only Baseline Results (`n = 375`, `*s` ONLY)

> **Disclaimer**: Development-only 5-fold Stratified CV (with 4-fold inner CV for threshold calibration). **NOT** independent clinical validation; held-out `*l` records were untouched. Note: Challenge 2015 score = `(TP + TN) / (TP + TN + FP + 5 * FN)`.

- **Missing data & failures across 375 dev records**:
  - `pleth_missing_records`: `57` | `abp_missing_records`: `211` | `both_pulsatile_missing_records`: `0`
  - `usable_pulsatile_10s_zero_records`: `18` (357/375 have >= 1 usable pulsatile channel in final 10s)
  - `processing_failures`: **`0`** (`failed_record_ids: []`)

### Summary Table (Development `*s`, `153` True / `222` False)

| Model | Operating Point | TP | FP | TN | FN | Sensitivity | Specificity | Challenge Score |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline 0**: All Genuine | Always `Corroborating` | 153 | 222 | 0 | 0 | **1.0000** | **0.0000** | **0.4080** |
| **Baseline 1**: Deterministic Rule | Multi-window SQI + guard | 146 | 119 | 103 | 7 | **0.9542** | **0.4640** | **0.6179** |
| **Baseline 2**: Logistic Regression (5-fold CV) | `p >= 0.50` | 133 | 56 | 166 | 20 | **0.8693** | **0.7477** | **0.6571** |
| **Baseline 2**: Logistic Regression | Nested CV target >=99% sens | 150 | 143 | 79 | 3 | **0.9804** | **0.3559** | **0.5917** |
| **Baseline 3**: HistGradientBoosting (5-fold CV) | `p >= 0.50` | 126 | 34 | 188 | 27 | **0.8235** | **0.8468** | **0.6501** |
| **Baseline 3**: HistGradientBoosting | Nested CV target >=99% sens | 153 | 153 | 69 | 0 | **1.0000** | **0.3108** | **0.5920** |
| **Baseline 4**: Random Forest (5-fold CV) | `p >= 0.50` | 139 | 62 | 160 | 14 | **0.9085** | **0.7207** | **0.6937** |
| **Baseline 4**: Random Forest | Nested CV target >=99% sens | 150 | 129 | 93 | 3 | **0.9804** | **0.4189** | **0.6279** |

**Baseline 1 Three-State Distribution**: `Corroborating evidence`: `223` | `Discordant evidence — manual review`: `110` | `Insufficient evidence — manual review`: `42`.

**Baseline 1 Per-Alarm Breakdown**:
- `Asystole` (`n=59`): TP `7`, FP `1`, TN `46`, FN `5` — Sens `0.5833`, Spec `0.9787`, Score `0.6709`
- `Bradycardia` (`n=45`): TP `25`, FP `6`, TN `13`, FN `1` — Sens `0.9615`, Spec `0.6842`, Score `0.7755`
- `Tachycardia` (`n=72`): TP `68`, FP `2`, TN `2`, FN `0` — Sens `1.0000`, Spec `0.5000`, Score `0.9722`
- `Ventricular_Flutter_Fib` (`n=30`): TP `2`, FP `3`, TN `25`, FN `0` — Sens `1.0000`, Spec `0.8929`, Score `0.9000`
- `Ventricular_Tachycardia` (`n=169`): TP `44`, FP `107`, TN `17`, FN `1` — Sens `0.9778`, Spec `0.1371`, Score `0.3526`

---

## 6. Technical Blockers & Implementation Limitations

1. **No critical infrastructure blockers**: Data downloaded, verified, audited, and cached cleanly on CPU.
2. **Baseline 1 Asystole sensitivity (`7/12 = 0.5833`)**: Requiring `puls_pause < 3.5 s` across the entire 10s window misses true 4s arrests when normal beats occupy the other 6s or a PLETH artifact breaks the pause. Needs transient-pause alignment and ECG-pause confirmation.
3. **Baseline 1 VT specificity (`17/124 = 0.1371`)**: False VT alarms are `45%` of all dev records (`169/375`). Current features lack QRS-width/morphology similarity, pacemaker-spike detection, and fine 2–4s transient sliding windows.
4. **High-retention threshold trade-off**: Nested-CV targeting >= 99% genuine-alarm retention achieved `98.04%–100%` sensitivity with `31.1%–41.9%` specificity on initial features; richer ECG-morphology & transient pulsatile-drop features are needed to push specificity higher without losing true alarms.
5. **Sample size in rare categories**: Only `2` true `Ventricular_Flutter_Fib` and `4` false `Tachycardia` alarms exist in `dev_short`, requiring careful regularization and rule+ML hybrid safeguards.

---

## 7. Computational Requirements

Measured on Intel Core i5-7300U (2 cores / 4 logical), 15.84 GB RAM, CPU-only:
- **Feature extraction (`375` dev records, `75,000` samples each)**: `57.61 s` (~`0.154 s/record`)
- **Cached feature reload**: `< 0.1 s` (`data/cache/dev_short_features_1.1.0.csv`)
- **5-fold outer + 4-fold inner CV across LR + HGB + RF**: `63.84 s`
- **Single-record runtime feasibility**: ~`0.15 s` per 5-min multi-channel alarm on modest laptop CPU — well within real-time clinical review requirements with zero GPU or external API dependencies.

---

## 8. Recommended Next Implementation Steps

1. **Signal intelligence upgrade (dev-only)**: Add sub-window (2s–4s sliding) QRS/pulse dropout & pulse-pressure collapse detection for Asystole/VT, QRS width / ventricular-beat morphology consistency (`lead II` vs `lead V` cross-lead agreement), and pacemaker/noise spike filtering.
2. **Hybrid calibrated verification engine**: Combine deterministic physiological safety guards (for rare `VF`/`Tachycardia`) with calibrated ML (`HistGradientBoosting` / `RandomForest` / ensemble) mapped cleanly into Corcue's 3 permitted output states with per-channel rationale.
3. **Backend service**: Implement `POST /api/v1/verify-alarm` matching `corcue/contract.py` + `docs/INFERENCE_CONTRACT.md` over pre-extracted dev/demo waveforms.
4. **Clinical UI**: Build a focused, non-generic ICU secondary-review workstation (synchronized ECG/PLETH/ABP waveform strip, 10s/30s/60s evidence timeline, SQI & missing-channel badges, explicit non-suppression banner).
5. **Final locked evaluation**: Run ONE untouched evaluation on `holdout_long_manifest.csv` (`375` `*l` records truncated strictly to `300.0 s`) only after model, features, and thresholds are completely frozen.

---

## 9. Honest Go/No-Go Assessment

**VERDICT: GO.**  
Completing Corcue within the remaining ~4–5 hours is realistic because:
- All 750 PhysioNet records are locally verified (`0` checksum mismatches, `0` load errors) and protocol isolation is locked.
- CPU feature extraction takes `< 1 minute` for the entire dev split and `< 0.2 s` per record, enabling fast, disciplined iteration.
- Even simple Milestone 1 baselines improved Challenge 2015 score from `0.4080` (Baseline 0) to `0.6937` (RF @ 0.50) / `0.6279` (RF @ nested-CV high-retention), proving real physiological signal exists in the data.
- Primary execution risk is scope creep or overfitting VT/Asystole; staying tightly focused on transient-window + cross-lead ECG/pulsatile features before building the clinical review UI keeps the timeline realistic and scientifically rigorous.

---

## Generated Artifacts Index
- [protocol.json](file:///c:/Users/Lenovo/Projects/CorCue/protocol.json)
- [data/manifests/dev_short_manifest.csv](file:///c:/Users/Lenovo/Projects/CorCue/data/manifests/dev_short_manifest.csv)
- [data/manifests/holdout_long_manifest.csv](file:///c:/Users/Lenovo/Projects/CorCue/data/manifests/holdout_long_manifest.csv)
- [data/cache/dev_short_features_1.1.0.csv](file:///c:/Users/Lenovo/Projects/CorCue/data/cache/dev_short_features_1.1.0.csv)
- [reports/dataset_audit_summary.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/dataset_audit_summary.json)
- [reports/dataset_audit.csv](file:///c:/Users/Lenovo/Projects/CorCue/reports/dataset_audit.csv)
- [reports/dev_baselines_summary.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/dev_baselines_summary.json)
- [reports/dev_baseline_predictions.csv](file:///c:/Users/Lenovo/Projects/CorCue/reports/dev_baseline_predictions.csv)
- `reports/figures/audit_waveforms/*.png` (24 real PhysioNet waveform plots)
- [corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py), [corcue/contract.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/contract.py), [docs/INFERENCE_CONTRACT.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/INFERENCE_CONTRACT.md)
- [tests/test_signals.py](file:///c:/Users/Lenovo/Projects/CorCue/tests/test_signals.py), [tests/test_integrity.py](file:///c:/Users/Lenovo/Projects/CorCue/tests/test_integrity.py)
