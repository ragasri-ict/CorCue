# Corcue — Project Description (Judge / Public Summary)

**Corcue** is an audited open-source research prototype for **vendor-neutral secondary evidence verification of critical ICU arrhythmia alarms**.

### Core Mechanism
When an ICU monitor triggers one of five critical alarms (`Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular_Tachycardia`, `Ventricular_Flutter_Fib`), Corcue extracts strictly pre-alarm (`[0, 300.0)s @ 250 Hz`) multi-window (`10s / 30s / 60s`) physiological measurements across ECG leads (`II`, `V`, etc.) and independent pulsatile channels (`ABP`, `PLETH`). A frozen quality-gated hybrid Random Forest (`corcue-hybrid-rf-v1.2.0`, dev-selected threshold `0.3736`) combines signal quality indices, transient heart-rate shifts, asystole pauses, VF spectral energy, and ECG-to-pulsatile rate coupling into one of three non-destructive decision-support states:

- `Corroborating evidence`
- `Discordant evidence — manual review`
- `Insufficient evidence — manual review`

### Verified Empirical Profile (Locked PhysioNet Challenge 2015 Holdout, `n = 375` `*l`)
- **Genuine Alarm Retention (Sensitivity):** `97.16%` (`137/141`, 95% CI `92.93%–98.89%`)
- **False-Alarm Identification (Specificity):** `50.43%` (`118/234`, 95% CI `44.07%–56.77%`)
- **Missed Genuine Alarms (False Negatives):** `4 / 141` (`f543l`, `f545l`, `v221l`, `v815l`) — below the `99%` retention target set in development.
- **Abstention Rate (`Insufficient evidence`):** `3.20%` (`12/375`)
- **Challenge 2015 Score / AUROC / Uncalibrated Brier:** `0.6522` / `0.9260` / `0.1434`
- **Development-Only Ablation (`*s`, `n = 375`):** Adding independent `PLETH`/`ABP` eliminated dev CV false negatives (`2->0` HistGB, `1->0` RF) and raised dev CV specificity (`+8.11 pp` HistGB, `+11.26 pp` RF).

### Boundaries & Ethics
Corcue is **not clinically validated**, makes no claim of workload reduction or patient-outcome improvement, and **never suppresses bedside alarms**. Source code is proposed for MIT release pending owner sign-off ([LICENSE_PROPOSED_MIT.txt](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE_PROPOSED_MIT.txt)), separate from PhysioNet Challenge 2015 waveform excerpts governed by ODC-By v1.0. AI-assisted software development is disclosed throughout documentation.
