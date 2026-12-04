# EVALUATION_REPORT.md — Corcue Phase 2 Scientific Evaluation

**Model**: `corcue-hybrid-rf-v1.2.0` (`C3b` Hybrid Quality-Gated Random Forest)  
**Pre-Holdout Freeze Git Commit**: `a678f73eced3e3576814737e65574881daf271d5`  
**Holdout Run Policy**: Executed **once** after model, preprocessing, threshold (`0.3736`), and gating policy were frozen. Zero retraining or threshold adjustment occurred after viewing holdout outcomes.

---

## 1. Leakage Audit Verification

Code-level inspection of `corcue/signals.py`, `scripts/run_phase2_experiments.py`, `scripts/freeze_final_model.py`, `scripts/evaluate_holdout.py`, and `scripts/audit_dataset.py` confirmed:
- Preprocessing (`SimpleImputer`, `StandardScaler`, `OneHotEncoder`) is fitted strictly inside training CV folds during dev and on `dev_short_manifest.csv` (`*s`) only for final freeze.
- `FORBIDDEN_INPUT_COLUMNS` (`record_id`, `label`, `subset_suffix`, `processing_ok`, `error_message`) are programmatically blocked from feature matrices; `rec.comments` is never read.
- Waveform loading truncates immediately at `[:min(round(300.0 * fs), sig_len)]` (`max_samples_verified = 75,000` at `250 Hz`); all `[300.0, 330.0]s` post-alarm samples in `*l` are excluded.
- Nested 4-fold inner CV threshold calibration (`[0.3736, 0.3592, 0.3746, 0.3756, 0.3536]`) never accesses outer-fold or holdout labels.
- Cache paths include schema version (`1.2.0`) and manifest SHA-256 verification.
- **Disclosure**: Milestone 1 integrity audit (`dataset_audit_summary.json`) recorded aggregate `*l` label counts (`141` true / `234` false) and 2 sample header comment strings (`v101l`, `a103l`), while zero `*l` waveforms were plotted or used in development.

---

## 2. Development CV Comparison & Controlled Ablation (`n = 375` `*s`)

### Candidate Comparison (Identical 5-Fold Stratified CV + 4-Fold Inner Threshold Calibration)
| Candidate | TP | FP | TN | FN | Sens | Spec | Challenge Score | AUROC | Brier | Abstention |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `C0` Frozen HistGB (`v1.1.0`) | 153 | 153 | 69 | 0 | 1.0000 | 0.3108 | 0.5920 | 0.9343 | 0.1052 | 0.0% |
| `C1` Refined HistGB (`v1.2.0`) | 153 | 140 | 82 | 0 | 1.0000 | 0.3694 | 0.6267 | **0.9543** | **0.0878** | 0.0% |
| `C2` Refined RF (`v1.2.0`) | 153 | 112 | 110 | 0 | 1.0000 | **0.4955** | **0.7013** | 0.9356 | 0.1394 | 0.0% |
| `C3` Hybrid Gated HistGB (`v1.2.0`) | 153 | 146 | 76 | 0 | 1.0000 | 0.3423 | 0.6107 | 0.9543 | 0.0878 | 4.53% |
| **`C3b` Hybrid Gated RF (`v1.2.0`)** | **153** | **118** | **104** | **0** | **1.0000** | **0.4685** | **0.6853** | 0.9356 | 0.1394 | **4.53%** |

### Ablation: ECG-Only vs. ECG + Independent Pulsatile Signals (`v1.2.0`, Identical Dev Splits)
| Model | Modality Set | TP | FP | TN | FN | Sens | Spec | Challenge Score | AUROC | Brier |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| HistGB | ECG-only | 151 | 158 | 64 | 2 | 0.9869 | 0.2883 | 0.5614 | 0.9207 | 0.1185 |
| HistGB | **ECG + Pulsatile** | **153** | **140** | **82** | **0** | **1.0000** | **0.3694** | **0.6267** | **0.9543** | **0.0878** |
| Random Forest | ECG-only | 152 | 137 | 85 | 1 | 0.9935 | 0.3829 | 0.6253 | 0.9221 | 0.1366 |
| Random Forest | **ECG + Pulsatile** | **153** | **112** | **110** | **0** | **1.0000** | **0.4955** | **0.7013** | **0.9356** | 0.1394 |

Adding independent pulsatile channels (`PLETH`/`ABP`) eliminated all dev false negatives and improved specificity (`+8.11 pp` HistGB, `+11.26 pp` RF) and Challenge Score (`+0.0653` HistGB, `+0.0760` RF).

---

## 3. Locked Held-Out Evaluation (`n = 375` `*l`, `141` True / `234` False, `0` Failures)

> Episode-level 95% Wilson CIs (proportions) and 2000-resample bootstrap CIs (Score/AUROC); repeated-patient clustering within holdout cannot be quantified without patient IDs.

| Model (Frozen Prior to Holdout) | TP | FP | TN | FN | Sens (95% CI) | Spec (95% CI) | PPV | NPV | Challenge Score (95% CI) | AUROC (95% CI) | Brier |
|---|---:|---:|---:|---:|---|---|---|---|---|---|---:|
| **Baseline 0**: All Genuine | 141 | 234 | 0 | 0 | 1.0000 | 0.0000 | 0.3760 | 0.0000 | 0.3760 | — | — |
| **Baseline 1**: Deterministic Rule | 127 | 130 | 104 | 14 | 0.9007 | 0.4444 | 0.4942 | 0.8814 | 0.5360 | — | — |
| **`C0`**: Frozen HistGB (`v1.1.0`) | 139 | 163 | 71 | 2 | 0.9858 (0.9498–0.9961) | 0.3034 (0.2481–0.3651) | 0.4603 | 0.9726 | 0.5483 (0.4935–0.6042) | 0.9146 (0.8840–0.9426) | **0.1230** |
| **Final (`C3b`)**: `corcue-hybrid-rf-v1.2.0` | **137** | **116** | **118** | **4** | **0.9716** (0.9293–0.9889) | **0.5043** (0.4407–0.5677) | **0.5415** | **0.9672** | **0.6522** (0.5955–0.7054) | **0.9260** (0.9014–0.9503) | 0.1434 |

- **Original `C0` (`v1.1.0`) vs `v1.2.0` Comparator Validity**: Differential comparison across all `375` development records (`models/candidates/c0_baseline/dev_short_features_1.1.0.csv` vs `data/cache/dev_short_features_1.2.0.csv`) verified `69` shared columns with `0` numerical differences (`atol=1e-12`). Feature schema `v1.2.0` extended `v1.1.0` strictly additively (adding multi-window ECG/pulsatile rates, pauses, and quality ratios); therefore comparing frozen `C0` (`v1.1.0`) against `C3b` (`v1.2.0`) evaluates identical shared features and identical split boundaries without retraining distortion.
- **Score Calibration Note**: `corcue-hybrid-rf-v1.2.0` (`C3b`) outputs are **uncalibrated Random Forest operating scores** (`Brier = 0.1434` vs `0.1230` for HistGB `C0`), and must not be interpreted as calibrated clinical probabilities.
- **Operational Rates (`corcue-hybrid-rf-v1.2.0`)**:
  - False alarms flagged per 100 false alarms: **`50.43`** (`118/234`)
  - Genuine alarms missed per 100 true alarms: **`2.84`** (`4/141`)
  - State distribution: `Corroborating evidence`: `241` | `Discordant evidence — manual review`: `122` | `Insufficient evidence — manual review`: `12`
  - **Abstention Rate**: `3.20%` (`12/375`, 95% CI `1.84%–5.51%`) | **Coverage**: `96.80%` (`363/375`)
  - **Selective Classification (covered only, `n=363`, `12` excluded)**: `TP=130, FP=111, TN=118, FN=4`, `Sens=97.01%`, `Spec=51.53%`
- **CPU Inference Latency**: Feature extraction mean `242.93 ms/episode` (p95 `339.88 ms`); batch RF inference `131.86 ms` across 375 episodes (`~0.35 ms/episode`).

### Per-Alarm Holdout Results (`corcue-hybrid-rf-v1.2.0`)
| Alarm Type | n | True / False | TP | FP | TN | FN | Sens | Spec | Score | AUROC | Abstain |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `Asystole` | 63 | 10 / 53 | 10 | 23 | 30 | 0 | 1.0000 | 0.5660 | 0.6349 | 0.9132 | 3 (4.76%) |
| `Bradycardia` | 44 | 20 / 24 | 20 | 14 | 10 | 0 | 1.0000 | 0.4167 | 0.6818 | 0.9500 | 1 (2.27%) |
| `Tachycardia` | 68 | 63 / 5 | 63 | 5 | 0 | 0 | 1.0000 | 0.0000 | 0.9265 | 0.9619 | 4 (5.88%) |
| `Ventricular_Flutter_Fib` | 28 | 4 / 24 | 2 | 9 | 15 | 2 | 0.5000 | 0.6250 | 0.4722 | 0.6042 | 0 (0.00%) |
| `Ventricular_Tachycardia` | 172 | 44 / 128 | 42 | 65 | 63 | 2 | 0.9545 | 0.4922 | 0.5833 | 0.8594 | 4 (2.33%) |

---

## 4. Failure Analysis (`4` Missed Genuine Alarms on Holdout)
1. **`f543l` (`Ventricular_Flutter_Fib`, `p=0.3032`)**: ECG showed poor SQI (`0.17`) and strong 3–9 Hz VF spectral power (`0.80`), while PLETH showed `200.0 bpm` at `SQI=1.00`. Insufficient VF training support (`2` true dev cases) caused under-weighting of VF spectral cues.
2. **`f545l` (`Ventricular_Flutter_Fib`, `p=0.3488`)**: ECG `180.7 bpm` (`SQI=0.35`) vs PLETH `150.0 bpm` (`SQI=0.99`).
3. **`v221l` (`Ventricular_Tachycardia`, `p=0.3219`)**: Short VT burst diluted in 10s ECG median rate (`82.0 bpm`) while ABP captured `142.4 bpm`.
4. **`v815l` (`Ventricular_Tachycardia`, `p=0.3651`)**: Just `0.0085` below frozen threshold `0.3736`; ECG showed `126.1 bpm`, `228 ms` wide QRS, and morphology shift (`-0.25`), while ABP maintained pulse pressure (`ratio 1.21`).
- **Missing/contaminated holdout channels**: PLETH absent in `66/375`, ABP absent in `196/375`, `usable_pulsatile_10s_count == 0` in `12/375` (all `12` cleanly routed to `Insufficient evidence — manual review`).

---

## 5. Reproducible Commands (Windows PowerShell)
```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe scripts\run_phase2_experiments.py
.\.venv\Scripts\python.exe scripts\freeze_final_model.py
.\.venv\Scripts\python.exe scripts\evaluate_holdout.py
.\.venv\Scripts\python.exe scripts\export_integration_artifacts.py
.\.venv\Scripts\uvicorn.exe corcue.api:app --host 127.0.0.1 --port 8000
```
