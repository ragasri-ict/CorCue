# FOUNDER_DEFENSE.md — Technical Oral Defense & Morning Revision Sheet

> **Human Ownership Rule:** Official AI for Medicine Devpost rules welcome AI coding tools with disclosure, **but penalize authors who cannot explain their method cleanly**. Read the 1-page revision sheet below first, then drill Q1–Q30.

---

## One-Page Morning Cheat Sheet (Memorize These Exact Anchors)
- **Product & Tagline:** **CorCue** — *Beyond the beep.* (*Critical Care Alarm Intelligence*).
- **Safety Mandate:** **NEVER suppresses, mutes, dismisses, or delays bedside ICU alarms.** Three states only: `Corroborating evidence`, `Discordant evidence — manual review`, `Insufficient evidence — manual review`.
- **Frozen Primary Engine:** `corcue-hybrid-rf-v1.2.0` (`RandomForestClassifier`, 250 trees, max_depth 8, class_weight `1:3`), threshold `0.3736` chosen via 4-fold nested CV inside 5-fold stratified CV on **Development `*s` (`n=375`) ONLY** (`models/final_corcue_v1/model_config.json`, `pipeline_sha256: e8f0edaa...cb9fc`).
- **Locked Challenge 2015 Holdout (`*l`, `n=375`, `[0, 300.0)s @ 250 Hz`):**
  - Sensitivity **`97.16%`** (`137/141`, 95% CI `92.9–98.9%`), **missed `4/141` (`f543l`, `f545l`, `v221l`, `v815l` — did NOT meet 99% dev target)**.
  - Specificity **`50.43%`** (`118/234`, 95% CI `44.1–56.8%`).
  - AUROC **`0.9260`**, Challenge Score **`0.6522`**, Abstention **`3.20%`** (`12/375`), Brier **`0.1434`** (ECE **`0.1658`**, uncalibrated!).
  - **Paired vs Li & Silva Adaptation:** `+24.82 pp` sensitivity (`[17.24, 32.58]`, McNemar `p < 1e-6`), `+0.2435` score (`[0.162, 0.314]`).
- **Untouched External Cross-Hospital Transfer (`VTaC v1.1`, `n=482` / `226` US ICU patients):**
  - Sensitivity **`94.89%`** (`130/137`, `FN=7`, clustered CI `91.0–98.3%`), Specificity **`35.36%`** (`122/345`, `29.3–41.6%`), AUROC **`0.7670`**, Score **`0.4941`**, Abstention **`9.96%`**.
  - Observational subgroup: **With ABP (`n=183`):** Spec `57.58%` (Sens `90.20%`, FN `5`); **Without ABP (`n=299`):** Spec `21.60%` (Sens `97.67%`, FN `2`). Not causal proof!
- **X-Factor Scientific Discovery (`ecg_gaussian_noise_30s` `0.35 mV`):** Frozen sensitivity collapsed `97.16% -> 81.56%` (`26` FNs, `26/26` masked because clean pulse `SQI ~0.99` satisfied `usable_puls_10 >= 1` in `corcue/policy.py`). Separate Dev-designed `v1.3.0-exp` bilateral gate cuts Dev noisy FNs `13 -> 1` (exploratory Holdout `26 -> 12`) at higher abstention (`220/375` exploratory noisy).

---

## 30 Demanding Judge Questions (20s Answer + Deep Technical Answer + Artifact + Trap)

### 1. What exact problem does CorCue solve?
- **20s:** Bedside ICU monitors trigger high volumes of false critical arrhythmia alarms, causing alarm fatigue, yet silencing alarms risks missing fatal crises. CorCue gives secondary ECG-vs-pulsatile agreement evidence (`Corroborating`, `Discordant`, or `Insufficient`) while keeping the original alarm active.
- **Deep:** Evaluates multi-channel waveforms strictly prior to alarm onset (`[0, 300.0)s`) to surface whether peripheral mechanical perfusion (`ABP`, `PLETH`) agrees with electrical rhythm disturbances, plus explicitly flags when sensor quality is too broken to judge.
- **Artifact:** [README.md](file:///c:/Users/Lenovo/Projects/CorCue/README.md), [corcue/policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/policy.py)
- **Avoid saying:** *"CorCue filters out false alarms automatically"* (we NEVER suppress alarms).

### 2. Why does alarm fatigue matter clinically?
- **20s:** Joint Commission Sentinel Event Alert #50 and ECRI report 72–99% (`85%–99%`) of hospital alarms are false or non-actionable (`150 to >700` alarms/bed/day), desensitizing nurses and causing sentinel events, leading to Joint Commission `NPSG.06.01.01`.
- **Deep:** High false-positive pressure erodes clinician trust, encourages unsafe custom alarm silencing, and delays response to rare true ventricular tachycardia, VF, or asystole.
- **Artifact:** [docs/VENTURE_BRIEF.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/VENTURE_BRIEF.md)
- **Avoid saying:** Uncited hospital statistics or *"CorCue saves X nurse hours per shift"*.

### 3. Why use ECG, PPG (PLETH), and ABP together?
- **20s:** Electrical noise, motion, or loose leads corrupt ECG alone without disrupting pulse oximetry or arterial lines—and conversely, true mechanical pump failure (`VF`, `Asystole`) drops real pulsatile waveforms alongside electrical arrhythmia.
- **Deep:** Dev-only 5-fold CV ablation (`reports/phase2_dev_experiments.json`) showed adding `PLETH`/`ABP` to ECG reduced Dev false negatives (`2->0` HistGB, `1->0` RF) and raised specificity (`+11.26 pp` RF).
- **Artifact:** [corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py), [reports/phase2_dev_experiments.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/phase2_dev_experiments.json)
- **Avoid saying:** *"ABP/PLETH always proves VT is false"* (compensated VT keeps pulsatility!).

### 4. What does each physiological signal measure?
- **20s:** ECG leads (`II`, `V`, etc., mV) measure electrical cardiac depolarization; `ABP` (`mmHg`) measures invasive beat-to-beat systolic/diastolic/pulse pressure; `PLETH` (`NU`) measures optical peripheral microvascular perfusion pulses.
- **Deep:** We compute Pan-Tompkins-inspired QRS detection + 5–20 Hz bandpass + QRS width + 3–9 Hz VF spectral ratio on ECG, and 0.5–8 Hz systolic peak detection + beat-template Pearson SQI + `PP >= 8–20 mmHg` checks on ABP/PLETH.
- **Artifact:** [corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py#L197-L420)
- **Avoid saying:** *"PLETH measures blood pressure"* (it is normalized optical pulse volume without mmHg calibration).

### 5. How are signals aligned?
- **20s:** Every recording shares a unified `250.0 Hz` sample clock anchored cleanly to alarm onset at `t = 300.0s` (`sample 75,000`), inspecting identical trailing `[290–300]s`, `[285–300]s`, `[270–300]s`, and `[240–300]s` windows across all channels.
- **Deep:** `extract_features_from_array` slices `sig_matrix[:cutoff, :]` at `300.0 * fs` simultaneously across columns so zero temporal drift or post-alarm sample leakage can occur.
- **Artifact:** [corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py#L25-L30), [frontend/src/components/workspace/WaveformViewer.tsx](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/workspace/WaveformViewer.tsx)
- **Avoid saying:** Dynamic time warping or cross-patient timestamp stitching (never used).

### 6. What is the exact model input?
- **20s:** A 79-column tabular vector built from strictly `[0, 300.0)s`: 74 numeric/boolean multi-window signal features (with explicit non-imputed `pleth_present`/`abp_present` flags) plus one-hot encoded bedside `alarm_type`.
- **Deep:** Preprocessed via `ColumnTransformer`: median imputation with missing indicators on numerics + pass-through booleans + OneHotEncoder on the 5 Challenge alarm types (`136` output columns).
- **Artifact:** [models/final_corcue_v1/model_config.json](file:///c:/Users/Lenovo/Projects/CorCue/models/final_corcue_v1/model_config.json)
- **Avoid saying:** Raw 75,000×4 waveforms fed directly into a CNN or LLM.

### 7. How are features extracted?
- **20s:** Deterministically using SciPy (`butter`/`sosfiltfilt`, `find_peaks`, `welch` PSD) across trailing `10s`, `15s`, `30s`, `60s` windows and onset-vs-baseline (`[285,300]s` vs `[240,270]s`) comparisons without modifying absent channels.
- **Deep:** Key measurements include median/5-beat-min/17-beat-max HR, max pause (`<= 15s` boundary-spanning), QRS width (30% template width), `3–9 Hz` VF power ratio, ABP pulse pressure ratio, and ECG-vs-pulsatile BPM differences.
- **Artifact:** [corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py)
- **Avoid saying:** Learned latent embeddings or cloud APIs.

### 8. Why Random Forest (`C3b`) instead of another classifier?
- **20s:** On Dev 5-fold CV, quality-gated `RandomForestClassifier` (250 trees, depth 8, weight `1:3`) matched HistGB retention (`0` Dev CV FNs) while beating HistGB and LogisticRegression on Dev specificity and Challenge Score, running purely on CPU (~104 ms predict, ~281 ms end-to-end).
- **Deep:** Held-out `C3b` gained `+20.09 pp` specificity (`[13.84, 26.18]`, McNemar `p < 1e-6`) and `+0.1039` Challenge Score over `C0` HistGB (`v1.1.0`), without overfitting raw high-variance signal waveforms.
- **Artifact:** [MODEL_SELECTION.md](file:///c:/Users/Lenovo/Projects/CorCue/MODEL_SELECTION.md), [reports/statistical_supplement.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/statistical_supplement.json)
- **Avoid saying:** *"Random Forest is always better than deep learning."*

### 9. What does the numeric score / threshold (`0.3736`) mean?
- **20s:** It is an **uncalibrated** Random Forest operating score with `{0: 1.0, 1: 3.0}` class weighting—not the probability a patient is having an arrhythmia—compared against frozen threshold `0.3736` to separate `Corroborating` from `Discordant`.
- **Deep:** Because of class weighting and uncalibrated RF leaf proportions, Holdout Brier is `0.1434` (`ECE = 0.1658`) and VTaC Brier is `0.2128` (`ECE = 0.2067`). All UI copy forbids calling it a clinical risk probability.
- **Artifact:** [corcue/policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/policy.py), [reports/statistical_supplement.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/statistical_supplement.json)
- **Avoid saying:** *"0.835 means 83.5% probability the alarm is real."*

### 10. Why was `0.3736` selected?
- **20s:** It was the median threshold chosen via inner 4-fold nested CV inside outer 5-fold Stratified CV strictly on Development `*s` (`n=375`) targeting `>= 99%` genuine-alarm sensitivity—frozen BEFORE Holdout `*l` was ever evaluated.
- **Deep:** Choosing `tau` strictly on nested Dev CV rather than sweeping Holdout `*l` prevents optimism bias and explains why Holdout sensitivity (`97.16%`) fell slightly below the `99%` dev target.
- **Artifact:** [scripts/run_phase2_experiments.py](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_phase2_experiments.py), [scripts/freeze_final_model.py](file:///c:/Users/Lenovo/Projects/CorCue/scripts/freeze_final_model.py)
- **Avoid saying:** *"We tuned 0.3736 on Holdout to maximize score."*

### 11. How was data leakage prevented?
- **20s:** By three enforced barriers: hard `[0, 300.0)s` sample slicing (`sig[:75000]`), mutually exclusive Dev `*s` vs Holdout `*l` manifests frozen in `protocol.json`, and zero post-freeze retraining/threshold adjustments after inspecting Holdout.
- **Deep:** Empirically proven in `scripts/run_redteam_verification.py`: poisoning `[75000:]` post-alarm samples across `36` real Ch. 2015 (`330s`) + VTaC (`360s`) records yielded **`0.0` feature diff**; SHA-256 across all `375 + 375` pre-alarm waveforms showed `0` cross-split duplicates.
- **Artifact:** [protocol.json](file:///c:/Users/Lenovo/Projects/CorCue/protocol.json), [reports/redteam_verification.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/redteam_verification.json)
- **Avoid saying:** *"We guarantee zero patient overlap inside Ch2015 `*l`"* (WFDB headers omit subject IDs within-split!).

### 12. What are the exact evaluation splits?
- **20s:** Challenge 2015 Dev (`*s`, `n=375`: `153` True, `222` False), Challenge 2015 Locked Holdout (`*l`, `n=375`: `141` True, `234` False), and untouched External VTaC v1.1 `test` (`n=482` VT across `226` patients: `137` True, `345` False).
- **Deep:** Held-out `*l` (`141/234`) comes from a distinct cohort from `*s`; VTaC v1.1 comes from three non-overlapping US hospitals & monitor vendors (`DOI: 10.13026/jg2e-tf67`).
- **Artifact:** [data/manifests/dev_short_manifest.csv](file:///c:/Users/Lenovo/Projects/CorCue/data/manifests/dev_short_manifest.csv), [data/external_vtac/vtac_manifest.csv](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/vtac_manifest.csv)
- **Avoid saying:** Random 80/20 episode split across mixed records.

### 13. Why evaluate on VTaC v1.1?
- **20s:** Challenge 2015 has known single-cohort biases and lacks subject IDs; testing untouched on VTaC (`482` events, `226` ICU patients, 3 hospitals/vendors) tests real multi-hospital domain generalization and enables genuine patient-clustered bootstrap CIs.
- **Deep:** Used a predeclared deterministic 2-lead ECG priority adapter (`II, V, V1...`) with zero parameter updates, zero threshold adjustment, and zero failures (`482/482` loaded, `964/964` SHA-256 verified).
- **Artifact:** [data/external_vtac/external_protocol.json](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/external_protocol.json), [reports/external_results.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_results.json)
- **Avoid saying:** *"VTaC tests all 5 arrhythmia classes"* (VTaC is Ventricular Tachycardia ONLY!).

### 14. Why does external VTaC performance decline (`50.43% -> 35.36%` specificity)?
- **20s:** Cross-hospital device shift, much higher false-VT prevalence (`71.58%` in VTaC), 4/7/12-lead ECG heterogeneity mapped to 2 leads, and **62.0% of VTaC episodes (`299/482`) missing arterial line (`ABP`)**—matching VTaC subgroup Spec `21.60%` without ABP vs `57.58%` with ABP.
- **Deep:** Compared honestly against Holdout VT-only (`n=172`: Sens `95.45%`, Spec `49.22%`, AUROC `0.8594` vs VTaC `94.89%`, `35.36%`, `0.7670`). ABP presence is observational (acuity/unit confounding), NOT causal proof!
- **Artifact:** [reports/external_validation_report.md](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_validation_report.md)
- **Avoid saying:** *"Adding ABP causes specificity to double."*

### 15. How are abstentions (`Insufficient evidence`) handled?
- **20s:** Deterministic quality gates route unusable recordings (`usable_pulsatile_10s == 0` when both `best_ecg_sqi_10s` and `best_ecg_sqi_30s < 0.35`, or absent pulsatile corroboration) to `Insufficient evidence — manual review`, counted conservatively as positive (`binary_for_eval = 1`) so alarms stay retained.
- **Deep:** On Holdout, `12/375` (`3.20%`) abstain (none hidden; both overall `375` and selective covered `363` metrics reported).
- **Artifact:** [corcue/policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/policy.py#L72-L120)
- **Avoid saying:** *"We exclude insufficient cases when computing specificity/sensitivity"* (we report BOTH!).

### 16. What is a false negative in CorCue?
- **20s:** A historically adjudicated genuine life-threatening alarm that CorCue scores below `0.3736` with sufficient quality gate pass, labeling it `Discordant evidence — manual review` instead of `Corroborating evidence`.
- **Deep:** Under Challenge 2015's asymmetric `5:1` penalty, each FN counts `5x` against Challenge Score. CorCue had **`4/141` holdout FNs** (`f543l`, `f545l`, `v221l`, `v815l`) and **`7/137` VTaC FNs**—all inspectable live in the UI.
- **Artifact:** [reports/failure_atlas.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/failure_atlas.json), [reports/external_failure_atlas.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_failure_atlas.json)
- **Avoid saying:** *"False negatives don't matter because alarms aren't muted"* (misleading a busy clinician with `Discordant` on a genuine crisis risks delayed response!).

### 17. Why are false negatives especially concerning?
- **20s:** Even without auto-suppression, labeling a real ventricular fibrillation (`f543l`, `f545l`) or sustained VT (`v221l`, `v815l`) as `Discordant` risks anchoring bias and delayed intervention during resuscitation-critical seconds.
- **Deep:** Our cost-sensitivity table proves that at `20:1` FN:FP cost, rare misses dominate total burden (`Li & Silva` hits `239.7/100` cost due to `39` FNs vs CorCue `52.3/100`).
- **Artifact:** [reports/SCIENTIFIC_INTEGRITY_REPORT.md](file:///c:/Users/Lenovo/Projects/CorCue/reports/SCIENTIFIC_INTEGRITY_REPORT.md)
- **Avoid saying:** *"Safety warnings make FNs harmless."*

### 18. Why did the model fail under severe ECG noise (`0.35 mV`)?
- **20s:** In Challenge CorCue stress testing, adding `0.35 mV` Gaussian ECG noise collapsed Holdout sensitivity from `97.16% -> 81.56%` (`FN = 4 -> 26`) because every abstention gate in frozen `corcue/policy.py` required `usable_puls_10 == 0`.
- **Deep:** `26/26` noisy-ECG FNs had median ECG `SQI = 0.337` masked by clean pulsatile `SQI = 0.990`. Because clean pulse stayed above threshold, quality gating failed to abstain, forcing degraded ECG features into the RF (`v133l` score dropped `0.651 -> 0.331`).
- **Artifact:** [docs/SAFETY_FAILURE_ANALYSIS.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/SAFETY_FAILURE_ANALYSIS.md)
- **Avoid saying:** *"Gaussian noise caused random label noise across all sensors."*

### 19. Why can a clean pulse channel create a misleading quality decision?
- **20s:** Hemodynamically compensated monomorphic VT or 2:1 ventricular pulse coupling often produces a smooth, regular peripheral pulse (`SQI ~0.99`)—so if ECG is illegible, a clean pulse cannot exclude an ongoing dangerous ventricular rhythm.
- **Deep:** Clinical physiology dictates **unreadable ECG telemetry removes primary arrhythmia visibility**, demanding `Insufficient evidence — manual review` rather than inferring absence from peripheral perfusion.
- **Artifact:** [docs/SAFETY_FAILURE_ANALYSIS.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/SAFETY_FAILURE_ANALYSIS.md#L10-L15)
- **Avoid saying:** *"Clean ABP proves the heart rhythm is sinus."*

### 20. What does the experimental bilateral gate (`v1.3.0-exp`) change?
- **20s:** Designed strictly on Dev `*s`, `corcue/experimental_policy.py` adds a bilateral ECG+pulsatile floor: if ECG `10s/30s SQI` drops too low (or extreme ECG-vs-pulse contradiction occurs under degraded ECG), it forces `Insufficient evidence — manual review` even when pulse SQI is high.
- **Deep:** Cut Dev noisy FNs `13 -> 1` (`91.50% -> 99.35%` sens) and *post-hoc exploratory* Holdout noisy FNs `26 -> 12` (`81.56% -> 91.49%`), exposed side-by-side in Challenge CorCue without altering frozen `v1.2.0`.
- **Artifact:** [corcue/experimental_policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/experimental_policy.py)
- **Avoid saying:** *"v1.3.0-exp is validated on Holdout and ready to ship."*

### 21. What trade-offs does `v1.3.0-exp` introduce?
- **20s:** Higher manual-review abstention burden (`3.2% -> 10.9%` on clean exploratory Holdout; `12 -> 220` / `58.7%` under `0.35 mV` ECG noise) and lower noisy specificity (`73.9% -> 29.5%`), plus residual `12` Holdout noisy FNs remain unresolved.
- **Deep:** Illustrates the core medical-AI safety trade-off: eliminating false reassurance under degraded primary leads pushes noisy alarms back to clinicians as `Insufficient evidence`.
- **Artifact:** [docs/SAFETY_FAILURE_ANALYSIS.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/SAFETY_FAILURE_ANALYSIS.md#L18-L29)
- **Avoid saying:** *"v1.3.0-exp solves all missed alarms."*

### 22. What are CorCue's genuine remaining failure modes?
- **20s:** Low holdout VF sensitivity (`2/4`, coarse ventricular amplitude near noise floor in `f543l`/`f545l`), `0/5` Tachycardia specificity, borderline slow/intermittent VT (`v221l`), uncalibrated RF scores (`0.1434`/`0.2128` Brier), and VTaC non-ABP specificity drop (`21.60%`).
- **Deep:** Plus `12` residual exploratory FNs even under `v1.3.0-exp` under heavy `0.35 mV` noise and unmodeled patient-cluster dependence inside Challenge 2015.
- **Artifact:** [LIMITATIONS.md](file:///c:/Users/Lenovo/Projects/CorCue/LIMITATIONS.md), [reports/failure_atlas.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/failure_atlas.json)
- **Avoid saying:** Any summary omitting the 4 Holdout FNs or `<99%` miss.

### 23. Why not use deep learning (CNNs/Transformers)?
- **20s:** On `n = 375` development episodes across heterogeneous channels/missingness, interpretable tree ensembles over physiological primitives prevent overfitting to site noise, preserve exact missingness flags, run on CPU in `281 ms` (even in `$0` serverless Python), and allow deterministic abstention inspection.
- **Deep:** Deep models without huge multi-center pretraining often memorize monitor filter signatures (`VTaC` vendor shift) while hiding why `SQI` masked noisy leads.
- **Artifact:** [MODEL_SELECTION.md](file:///c:/Users/Lenovo/Projects/CorCue/MODEL_SELECTION.md)
- **Avoid saying:** *"Deep learning doesn't work on ECG waveforms."*

### 24. How does CorCue differ from competitors (Cordoubt, PulseGate, BreathBench, AF Detect)?
- **20s:** Rather than single-lead ECG classification/noise-rejection alone, CorCue investigates cross-signal mechanical perfusion (`ABP`/`PLETH`) vs electrical (`ECG`) evidence on critical ICU bedside alarms (`375` locked holdout + `482` US 3-hospital VTaC transfer) and exposes our own model's noise-masking failure interactively.
- **Artifact:** [docs/COMPETITOR_AUDIT.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/COMPETITOR_AUDIT.md)
- **Avoid saying:** *"CorCue outperforms every competitor on accuracy"* (different medical tasks aren't directly comparable!).

### 25. What is actually running in the browser?
- **20s:** React 19 + TypeScript + HTML5 Canvas rendering synchronized pre-alarm waveforms, zoom/pan/crosshair, per-lead SQI/rate tables, local JSON contract schema checking (`CustomUploadModal`), and Evidence Passport generation—never running ML weights in JavaScript.
- **Artifact:** [frontend/src/App.tsx](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/App.tsx), [frontend/src/components/challenge/ChallengeCorcueView.tsx](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/challenge/ChallengeCorcueView.tsx)
- **Avoid saying:** *"Inference runs in WebAssembly/browser JS."*

### 26. What is running on the backend?
- **20s:** FastAPI (`corcue/api.py`, exposed via `api/index.py` on Vercel Serverless Python 3.12 at `https://corcue-icu.vercel.app`) loads frozen `model_pipeline.joblib`, fetches manifest-validated PhysioNet `.hea`/`.mat` recordings into `/tmp` when raw files aren't locally mounted, runs `SciPy` 74-feature extraction across `75,000` samples/ch, and returns real JSON verdicts.
- **Artifact:** [corcue/api.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/api.py), [api/index.py](file:///c:/Users/Lenovo/Projects/CorCue/api/index.py)
- **Avoid saying:** *"Static demo buttons call a fake API."*

### 27. What parts are precomputed vs live runtime?
- **20s:** In **Challenge CorCue** / **Workspace**, default views show frozen precomputed artifacts labeled `PRECOMPUTED PREVIEW` / `Cached Replay` (`43` real cases); clicking **`Run Live Runtime CPU Inference (300s)`** or **`Verify Full 300s (API)`** executes real `75,000`-sample Python inference (`LIVE RUNTIME CPU INFERENCE · ... ms`), automatically falling back cleanly if offline.
- **Artifact:** [reports/deployment_verification.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/deployment_verification.json)
- **Avoid saying:** Everything is live on page load before clicking live inference.

### 28. What can an independent researcher reproduce?
- **20s:** Three exact levels: Level 1 (`<1s`, `verify_submission_proof.py --level 1`) checks frozen hashes and recomputes all CSV metrics; Level 2 runs `75k` real showcase inference; Level 3 (`verify_clean_repro.py --scope full` + `run_redteam_verification.py`) reproduces full Holdout (`375/375`), VTaC (`482/482`), adapted baselines, stress, AND deterministic Dev RF retraining (`2.22e-16` max prob diff).
- **Artifact:** [scripts/verify_submission_proof.py](file:///c:/Users/Lenovo/Projects/CorCue/scripts/verify_submission_proof.py), [docs/JUDGE_PROOF_INDEX.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/JUDGE_PROOF_INDEX.md)
- **Avoid saying:** Clean-venv `verify_clean_repro.py` retrains from scratch (that's verified separately via `run_redteam_verification.py`).

### 29. What would be required before clinical bedside deployment?
- **20s:** Multi-site silent/shadow-mode live telemetry integration without affecting monitor alarms, prospective calibration fitting, bilateral quality-floor prospective validation (`v1.3.0+`), clinician human-factors timing studies, and FDA Class II `510(k)`/De Novo SaMD clearance if ever used for triage.
- **Artifact:** [docs/VENTURE_BRIEF.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/VENTURE_BRIEF.md), [docs/CLINICAL_USABILITY_WALKTHROUGH.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/CLINICAL_USABILITY_WALKTHROUGH.md)
- **Avoid saying:** *"It's ready for ICU deployment now."*

### 30. What was contributed by the human participant vs AI coding tools?
- **20s:** I directed the clinical problem framing, non-suppression safety constraints, frozen split governance, hypothesis around pulse-masking ECG noise, adversarial checks, and submission defense; Antigravity/Gemini AI coding tools assisted in writing Python/TypeScript modules, UI components, statistical scripts, and drafts under my inspection and automated verification.
- **Artifact:** [README.md](file:///c:/Users/Lenovo/Projects/CorCue/README.md), [submission/DEVPOST_DRAFT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEVPOST_DRAFT.md)
- **Avoid saying:** Hiding AI usage or exaggerating solo manual implementation of boilerplate UI.
