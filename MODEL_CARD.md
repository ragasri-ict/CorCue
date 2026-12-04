# MODEL_CARD.md — Corcue Secondary Arrhythmia Evidence Model (`corcue-hybrid-rf-v1.2.0`)

## Model Overview
- **Model ID**: `corcue-hybrid-rf-v1.2.0` (`C3b` Hybrid Quality-Gated Random Forest)
- **Intended Role**: Vendor-neutral secondary physiological evidence verification for critical ICU arrhythmia alarms (`Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular_Tachycardia`, `Ventricular_Flutter_Fib`).
- **Safety Mandate**: **Research prototype ONLY — NOT a clinically validated medical device.** Corcue **NEVER suppresses, dismisses, or overrides bedside alarms**. Output states are strictly:
  1. `Corroborating evidence`
  2. `Discordant evidence — manual review`
  3. `Insufficient evidence — manual review`
- **Development Date**: 2026-12-04 (frozen prior to holdout evaluation; pre-holdout Git commit `a678f73eced3e3576814737e65574881daf271d5`).

## Architecture & Inputs
- **Preprocessing (`sklearn.pipeline.Pipeline`)**:
  - Numeric/boolean features (`74` raw signal features, explicit missing-channel booleans `pleth_present`, `abp_present`): `SimpleImputer(strategy="median", add_indicator=True)` + `StandardScaler()`
  - Categorical alarm category (`5` fixed categories): `OneHotEncoder(handle_unknown="ignore")`
  - Fitted exclusively on `dev_short_manifest.csv` (`375` `*s` records).
- **Classifier**: `RandomForestClassifier(n_estimators=250, max_depth=8, min_samples_leaf=4, class_weight={0: 1.0, 1: 3.0}, random_state=42)`
- **Decision Policy (`corcue/policy.py`)**:
  - Frozen operating threshold: `0.3736` (median of 5 nested-CV outer thresholds targeting >= 99% genuine-alarm retention on dev ONLY). Random Forest outputs (`Brier = 0.1434`) are **uncalibrated operating scores**, not calibrated clinical probabilities.
  - Explicit quality/sufficiency gating (`Insufficient evidence — manual review` when both modalities are low quality or pulsatile evidence is unusable).
  - Physiological safety guard for `Asystole`: >= 3.5 s pause across both ECG leads or independent pulsatile signal in `[285, 300]s` forces `Corroborating evidence`.
  - Deterministic measured-feature rationale generated directly from extracted physiological quantities.

## Training & Evaluation Data
- **Dataset**: PhysioNet/CinC Challenge 2015 v1.0.0 (`10.13026/c9fg-a467`, ODC-By v1.0), `250 Hz`, strictly bounded to `[0, 300.0) s` (`<= 75,000` samples; all post-alarm samples excluded).
- **Development Split (`*s`)**: `375` recordings (`153` true alarms, `222` false alarms).
- **Locked Holdout Split (`*l`)**: `375` recordings (`141` true alarms, `234` false alarms), drawn from a mutually exclusive patient population per PhysioNet documentation.

## Performance Summary (Locked Holdout, `n = 375`, Single Run After Freeze)
- **Sensitivity (True Alarm Retention)**: `97.16%` (`137/141`, 95% Wilson CI: `92.93%–98.89%`; `4` FN = `2.84` per 100 true alarms)
- **Specificity (False Alarms Flagged)**: `50.43%` (`118/234`, 95% Wilson CI: `44.07%–56.77%`; `50.43` per 100 false alarms)
- **PPV / NPV**: `54.15%` (`47.99%–60.18%`) / `96.72%` (`91.87%–98.72%`)
- **Challenge 2015 Score**: `0.6522` (95% bootstrap CI: `0.5955–0.7054`)
- **AUROC / Brier Score**: `0.9260` (`0.9014–0.9503`) / `0.1434`
- **Abstention / Coverage**: `3.20%` abstained (`12/375`, `1.84%–5.51%`); `96.80%` coverage (`363/375`)

## Ethical & Clinical Considerations
- AI-assisted software development disclosed openly.
- Signal discordance does not establish that an alarm is false (e.g., hemodynamically tolerated VT can preserve pulsatile waveforms).
- See [LIMITATIONS.md](file:///c:/Users/Lenovo/Projects/CorCue/LIMITATIONS.md) for rare-class (`Ventricular_Flutter_Fib`) failure modes and patient-grouping limits.
