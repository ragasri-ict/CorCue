# Corcue — Project Description (Judge / Public Summary)

**CorCue** (*Beyond the beep.*) is an audited open-source research prototype for **vendor-neutral secondary evidence verification of critical ICU arrhythmia alarms**, deployed live with both interactive frontend visualization and serverless Python CPU inference (`https://corcue-icu.vercel.app`, with automatic static fallback).

### Core Mechanism & Flagship Experience
Opening on the **60-Second Flagship Challenge CorCue Experience**, CorCue demonstrates real ICU corroboration (`v579l`), sensor-loss abstention (`100%`), severe ECG-noise failure under clean pulsatile masking (`97.16% -> 81.56%` sensitivity collapse across `26/26` noisy holdout FNs), and Dev-only experimental mitigation (`v1.3.0-exp`). For any alarm (`Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular_Tachycardia`, `Ventricular_Flutter_Fib`), CorCue extracts strictly pre-alarm (`[0, 300.0)s @ 250 Hz`, `75,000` samples/ch) multi-window (`10s / 30s / 60s`) physiological measurements across ECG leads and independent pulsatile channels (`ABP`, `PLETH`), running a frozen quality-gated hybrid Random Forest (`corcue-hybrid-rf-v1.2.0`, dev-selected threshold `0.3736`) to map alarms non-destructively into:

- `Corroborating evidence`
- `Discordant evidence — manual review`
- `Insufficient evidence — manual review`

### Verified Empirical Profile (Locked PhysioNet Challenge 2015 Holdout, `n = 375` `*l`)
- **Genuine Alarm Retention (Sensitivity):** `97.16%` (`137/141`, 95% CI `92.93%–98.89%`)
- **False-Alarm Identification (Specificity):** `50.43%` (`118/234`, 95% CI `44.07%–56.77%`)
- **Missed Genuine Alarms (False Negatives):** `4 / 141` (`f543l`, `f545l`, `v221l`, `v815l`) — below the `99%` retention target set in development.
- **Abstention Rate (`Insufficient evidence`):** `3.20%` (`12/375`)
- **Challenge 2015 Score / AUROC / Uncalibrated Brier:** `0.6522` / `0.9260` / `0.1434`
- **Official Challenge 2015 Baseline Adaptation (`Li & Silva v0.5`, Python):** Holdout Sens `72.34%` (`FN=39`), Spec `49.15%`, Score `0.4087`.
- **Untouched External Cross-Hospital Transfer (`VTaC v1.1` Test, `n = 482` VT / `226` US ICU Patients):** Sensitivity **`94.89%`** (`130/137`, `FN=7`, clustered 95% CI `90.97%–98.28%`), Specificity **`35.36%`** (`122/345`, CI `29.29%–41.64%`), AUROC `0.7670`, Score `0.4941`, Abstention `9.96%` (`48/482`).
- **Development-Only Ablation (`*s`, `n = 375`), Resilience & Experimental Safety Analysis:** Multi-signal inputs lowered dev-CV FNs (`2->0` HistGB, `1->0` RF) and raised specificity (`+8.11 pp` / `+11.26 pp`). Across `9` synthetic holdout stress conditions, lost pulsatile channels trigger `100%` abstention, while `0.35 mV` ECG noise reduces frozen `v1.2.0` sensitivity to `81.56%` (`FN=26`, `26/26` masked by clean pulsatile SQI in `corcue/policy.py`). A separate Dev-designed experimental bilateral gate (`v1.3.0-exp`) mitigates noisy-ECG FNs on Dev (`13 -> 1`) and *post-hoc exploratory* Holdout (`26 -> 12`) at lower specificity; frozen `v1.2.0` stays unchanged. CPU inference runs in `281.09 ms` median (`513.93 ms` p95), with exact clean-venv reproduction verified across Holdout (`375/375`), VTaC (`482/482`), adapted baseline, and key stress tests (`verify_clean_repro.py --scope full`).

### Boundaries & Ethics
Corcue is **not clinically validated**, makes no claim of workload reduction or patient-outcome improvement, and **never suppresses bedside alarms**. Repository software code is licensed under **GNU GPL v3.0** ([LICENSE](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE)), strictly separate from PhysioNet Challenge 2015 (`ODC-By v1.0`), VTaC v1.1 (`CC BY-SA 4.0`), and branding assets ([THIRD_PARTY_AND_DATA_LICENSES.md](file:///c:/Users/Lenovo/Projects/CorCue/THIRD_PARTY_AND_DATA_LICENSES.md)). AI-assisted software development is disclosed throughout documentation.
