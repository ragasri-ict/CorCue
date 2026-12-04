# CorCue — Devpost Draft Submission

**Tagline:** Beyond the beep. — Vendor-neutral secondary physiological evidence verification for critical ICU arrhythmia alarms, without ever suppressing bedside alerts.

**Live Public Interactive Demo:** https://corcue-icu.vercel.app *(Static 43-case replay mode; genuine 300s runtime CPU inference supported via local/Docker FastAPI backend.)*

> **Safety & Research Disclosure:** Corcue is an audited research prototype, **not** a clinically validated medical device. It never suppresses, dismisses, mutes, or delays bedside alarms.

---

## Inspiration & Problem
Intensive care monitoring generates high volumes of critical arrhythmia alarms (`Asystole`, `Extreme Bradycardia`, `Extreme Tachycardia`, `Ventricular Tachycardia`, `Ventricular Flutter/Fibrillation`), many of which are triggered by motion artifact or transient lead disruption. Simply silencing or suppressing threshold alarms risks missing life-threatening events. Clinicians need transparent **secondary physiological context**, not black-box alarm suppression.

## What It Does
Corcue inspects multi-channel physiological signals strictly inside the pre-alarm window (`[0, 300.0)s`, centered on trailing `10s / 30s / 60s` segments prior to alarm onset at `300.0s`), combining multi-lead ECG morphology/rate stability with independent mechanical perfusion channels (`ABP` and `PLETH`). Every alarm is mapped into one of three non-destructive states alongside an original active bedside alert:
1. `Corroborating evidence`
2. `Discordant evidence — manual review`
3. `Insufficient evidence — manual review`

## How We Built It
- **Dataset & Protocol Isolation:** 750 de-identified PhysioNet/CinC Challenge 2015 v1.0.0 recordings (`250 Hz`, `1,502/1,502` SHA-256 verified, ODC-By v1.0) split per challenge patient separation into Development (`*s`, `n=375`) and Locked Holdout (`*l`, `n=375`). Zero post-alarm `[300.0, 330.0]s` waveform samples were accessed.
- **CPU-Compatible Intelligence:** Extracted 74 explicit multi-window physiological features (`corcue/signals.py`, explicit missing-channel indicators) + deterministic safety/quality gating (`corcue/policy.py`) driving a frozen Random Forest classifier (`corcue-hybrid-rf-v1.2.0`, nested-CV operating threshold `0.3736`, uncalibrated RF output scores).
- **Clinical Workspace, Challenge CorCue & Evidence Lab:** React + TypeScript + HTML5 Canvas telemetry viewer with synchronized multi-channel zoom/pan, independent ECG-vs-pulsatile beat comparison, interactive **Challenge CorCue** sensor-failure & ECG-noise reliability simulator (live `300s` runtime `/api/v1/challenge-corcue` + precomputed fallback), printable Evidence Passport, de-identified local JSON schema validator, FastAPI CPU inference (`281.09 ms` median), and `43`-case static Vercel demo fallback (`frontend/dist/`).

## Locked Holdout Results (`n = 375` `*l`, Single Run Post-Freeze)
- **False-Alarm Identification (Specificity):** **`50.43%`** (`118/234` false alarms flagged, 95% Wilson CI `44.07%–56.77%`)
- **Genuine Alarm Retention (Sensitivity):** **`97.16%`** (`137/141` genuine alarms retained, 95% Wilson CI `92.93%–98.89%`)
- **Missed Genuine Alarms (False Negatives):** **`4 / 141`** (`f543l`, `f545l`, `v221l`, `v815l`) — **Corcue did NOT meet its 99% genuine-alarm retention target on held-out evaluation.**
- **Abstention (`Insufficient evidence — manual review`):** `3.20%` (`12/375`, 95% CI `1.84%–5.51%`)
- **Challenge 2015 Score / AUROC:** `0.6522` (`0.5955–0.7054`) / `0.9260` (`0.9014–0.9503`)
- **Official Sample Baseline Comparison (`Li & Silva v0.5`, Python Adapt., `[284, 300)s`):** Holdout sensitivity `72.34%` (`39` FNs), specificity `49.15%`, Challenge score `0.4087` vs Corcue `0.6522`.
- **Development-Only Ablation (`*s`, `n=375`):** Adding `PLETH`/`ABP` to ECG reduced dev-CV false negatives (`2->0` HistGB, `1->0` RF) and improved dev-CV specificity (`+8.11 pp` HistGB, `+11.26 pp` RF).

## Untouched External Clinical Transfer (`VTaC v1.1` Test, `n = 482` / `226` Patients)
- Evaluated unchanged `corcue-hybrid-rf-v1.2.0` (`tau = 0.3736`, `[0, 300.0)s`, zero tuning) on open-access three-hospital US VT cohort (`DOI: 10.13026/jg2e-tf67`, `CC BY-SA 4.0`, `964/964` files SHA-256 verified):
  - **Sensitivity:** **`94.89%`** (`130/137`, `FN=7`, patient-clustered 95% CI `90.97%–98.28%`)
  - **Specificity:** **`35.36%`** (`122/345`, patient-clustered 95% CI `29.29%–41.64%`)
  - **AUROC / Score / Abstention:** **`0.7670`** / **`0.4941`** / **`9.96%`** (`48/482`); **With ABP (`n=183`):** Sens `90.20%`, Spec `57.58%`; **Without ABP (`n=299`):** Sens `97.67%`, Spec `21.60%`.
- **Signal Resilience Stress & CPU Audit:** Missing/flatlined pulsatile channels and 20% NaN burst dropout trigger `100%` safety abstention (`0` FNs), while `0.35 mV` ECG Gaussian noise drops sensitivity to `81.56%` (`FN=26`) when clean pulsatile channels bypass the quality gate — highlighting a clear safety boundary. Measured single-episode CPU median latency is `281.09 ms` (p95 `513.93 ms`). Clean-environment reproduction in an isolated Python `3.11.9` venv reproduced `375/375` exact holdout predictions (`max_abs_score_diff = 0.0`).

## Limitations & Responsible AI Disclosures
- **Not Clinically Validated:** No clinical trial, prospective workflow evaluation, alarm workload reduction study, or morbidity/mortality claim is made.
- **Category Sparsity:** Rare holdout categories remained poorly constrained (`Ventricular_Flutter_Fib` sensitivity `2/4 = 50.0%`; `Tachycardia` specificity `0/5 = 0.0%`).
- **Uncalibrated Model Scores & Clustering:** RF scores (`Brier = 0.1434`) are uncalibrated operating scores; WFDB headers omit within-subset patient IDs, so CIs assume episode independence.
- **AI-Assisted Development Disclosure:** Portions of software scaffolding, UI components, and documentation were drafted with AI coding assistance under human review and test verification.

## Cover / Media Assets
- Minimal Devpost cover (`1280x720`): [corcue-devpost-thumbnail.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-devpost-thumbnail.png)
- Presentation cover (`1920x1080`): [corcue-presentation-cover.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-presentation-cover.png)
- Square icon (`1024x1024`): [corcue-icon-1024.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-icon-1024.png)
- OG preview (`1200x630`): [og-preview.png](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/og-preview.png)
