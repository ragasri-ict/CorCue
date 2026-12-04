# MODEL_SELECTION.md — Development-Only Model Selection Rationale

**Date**: 2026-12-04  
**Scope**: Selected strictly using **development data only** (`data/manifests/dev_short_manifest.csv`, `n = 375` `*s` records) prior to locked holdout evaluation.  
**Selected Model**: **`C3b` — Hybrid Quality-Gated Random Forest (`corcue-hybrid-rf-v1.2.0`)**

---

## 1. Candidate Comparison (Identical 5-Fold Stratified Dev CV + 4-Fold Inner Threshold Calibration)

All ML models used nested 4-fold inner CV threshold calibration targeting `>= 99%` genuine-alarm retention (`Sensitivity`) on training folds only.

| Candidate | Description | TP | FP | TN | FN | Sens | Spec | Challenge Score | AUROC | Brier | Abstention |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **C0** | Frozen Milestone 1 HistGB (`v1.1.0`) | 153 | 153 | 69 | 0 | 1.0000 | 0.3108 | 0.5920 | 0.9343 | 0.1052 | 0.0000 |
| **C1** | Refined HistGB (`v1.2.0`) | 153 | 140 | 82 | 0 | 1.0000 | 0.3694 | 0.6267 | **0.9543** | **0.0878** | 0.0000 |
| **C2** | Refined Random Forest (`v1.2.0`) | 153 | 112 | 110 | 0 | 1.0000 | **0.4955** | **0.7013** | 0.9356 | 0.1394 | 0.0000 |
| **C3** | Hybrid Quality-Gated HistGB (`v1.2.0`) | 153 | 146 | 76 | 0 | 1.0000 | 0.3423 | 0.6107 | 0.9543 | 0.0878 | 0.0453 |
| **C3b (Selected)** | **Hybrid Quality-Gated RF (`v1.2.0`)** | **153** | **118** | **104** | **0** | **1.0000** | **0.4685** | **0.6853** | 0.9356 | 0.1394 | **0.0453** |

---

## 2. Controlled Ablation: ECG-Only vs. ECG + Independent Pulsatile Signals

Evaluated on identical 5-fold Stratified CV splits using `v1.2.0` features:

- **HistGradientBoosting**:
  - ECG-only: `Sens = 0.9869` (`FN=2`), `Spec = 0.2883`, `Challenge Score = 0.5614`, `AUROC = 0.9207`, `Brier = 0.1185`
  - ECG + Independent Pulsatile (`PLETH`/`ABP`): `Sens = 1.0000` (`FN=0`), `Spec = 0.3694` (`+8.11 pp`), `Challenge Score = 0.6267` (`+0.0653`), `AUROC = 0.9543` (`+0.0336`), `Brier = 0.0878` (`-0.0307`)
- **Random Forest**:
  - ECG-only: `Sens = 0.9935` (`FN=1`), `Spec = 0.3829`, `Challenge Score = 0.6253`, `AUROC = 0.9221`
  - ECG + Independent Pulsatile (`PLETH`/`ABP`): `Sens = 1.0000` (`FN=0`), `Spec = 0.4955` (`+11.26 pp`), `Challenge Score = 0.7013` (`+0.0760`), `AUROC = 0.9356` (`+0.0135`)

**Ablation Conclusion**: Across both model families, adding independent pulsatile (`PLETH`/`ABP`) and cross-signal features improved both genuine-alarm retention (eliminating all false negatives in dev CV) and false-alarm identification (`+8.1` to `+11.3` percentage points specificity), supporting Corcue's core multisignal hypothesis on development data.

---

## 3. Selection Rationale & Preserved Trade-Offs

1. **Why `C3b` over `C0` and `C1`**: At the high-retention safety operating point, `C3b` increased false-alarm specificity from `31.08%` (`C0`) and `36.94%` (`C1`) to `46.85%` (`+15.77 pp` over `C0`), raising Challenge Score from `0.5920` to `0.6853` while retaining `153/153` (`100.0%`) genuine alarms in dev CV.
2. **Why `C3b` (Quality-Gated) over `C2` (Raw RF)**: While raw `C2` reached `49.55%` specificity, `C3b` explicitly enforces conservative abstention (`Insufficient evidence — manual review`, `17/375 = 4.53%`, `95.47%` coverage) when independent signal quality is poor and adds the Asystole `>= 3.5s` onset-pause safety guard, satisfying Corcue's 3-state clinical safety mandate.
3. **Preserved negative findings**:
   - `C1` (HistGB) achieved higher AUROC (`0.9543` vs `0.9356`) and lower Brier score (`0.0878` vs `0.1394`) than `C3b`; Random Forest's class-weighted probabilities are less calibrated (`median threshold = 0.3736`), even though its high-retention rank ordering near the safety boundary is stronger.
   - Rare `Ventricular_Flutter_Fib` (`2` true cases in dev) and low-false-count `Tachycardia` (`4` false cases in dev, `0%` dev specificity in `C3b`) remain weakly constrained by sample size.
   - Five-fold nested CV thresholds for `C3b` were `[0.3736, 0.3592, 0.3746, 0.3756, 0.3536]`; the frozen threshold `0.3736` (median) is locked in `models/final_corcue_v1/model_config.json`.
