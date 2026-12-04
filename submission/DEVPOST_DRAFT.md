# CorCue — Devpost Draft Submission

**Tagline:** Beyond the beep. — Vendor-neutral secondary physiological evidence verification for critical ICU arrhythmia alarms, without ever suppressing bedside alerts.

**Live Full-Stack Web & Runtime API:** https://corcue-icu.vercel.app *(Deploys both the interactive React/Canvas app opening on the **60-Second Flagship Challenge CorCue Experience** and zero-cost Vercel Serverless Python CPU inference at `/api/v1/health`, `/api/v1/challenge-corcue`, and `/api/v1/verify-recorded-case`, with an automatic clearly labelled `43`-case static fallback.)*

> **Safety & Research Disclosure:** CorCue is an audited research prototype, **not** a clinically validated medical device. It never suppresses, dismisses, mutes, or delays bedside alarms.

---

## Inspiration & Problem
Intensive care monitors trigger frequent critical arrhythmia alarms (`Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular_Tachycardia`, `Ventricular_Flutter_Fib`), many caused by motion artifact or transient lead disruption. Automatically silencing threshold alarms risks missing fatal crises. Clinicians and hospital clinical-engineering teams need transparent **secondary physiological context** rather than black-box alarm suppression.

## What It Does
CorCue evaluates multi-channel waveforms strictly inside the pre-alarm window (`[0, 300.0)s`, `250 Hz`, `<= 75,000` samples/ch), combining independent ECG lead stability (`II`, `V`, etc.) with independent mechanical perfusion channels (`ABP`, `PLETH`). Every alarm maps deterministically into one of three non-destructive states alongside an unchanged bedside alert:
1. `Corroborating evidence`
2. `Discordant evidence — manual review`
3. `Insufficient evidence — manual review`

### Flagship Experience: 60-Second Interactive Challenge CorCue
Opening directly onto **Challenge CorCue**, judges can verify four scientific truths interactively on genuine ICU waveforms in under 60 seconds:
1. **`0–15s` · Real ICU Recording (`v579l`):** Genuine VT (`ECG 138 bpm` coupled to `ABP 126 bpm`) -> `Corroborating evidence` (`RF 0.835`, live runtime verified `200 OK`).
2. **`15–30s` · Sensor Corruption:** Drop `ABP`/`PLETH` -> frozen quality gate safely abstains across **`100%`** of holdout cases (`375/375`, `0` FNs).
3. **`30–45s` · Model Failure Exposed (`v133l`):** Injecting `0.35 mV` ECG Gaussian noise drops frozen `v1.2.0` holdout sensitivity from **`97.16% -> 81.56%`** (`FN = 4 -> 26`, **`26/26`** masked because clean pulsatile `SQI ~0.99` suppressed abstention in `corcue/policy.py`).
4. **`45–60s` · Experimental Mitigation (`v1.3.0-exp`) + Live Execution:** Clicking **`Experimental Bilateral (v1.3.0-exp)`** (designed solely on Dev `*s`) detects ruined ECG and abstains (`Dev FNs 13 -> 1`, *post-hoc exploratory* Holdout `26 -> 12`), backed by live `300s` serverless CPU execution on `https://corcue-icu.vercel.app`.

---

## Empirical Validation & Scientific Rigor
- **Locked PhysioNet Challenge 2015 Holdout (`n = 375` `*l`, Single Run Post-Freeze, `1,502/1,502` SHA-256 verified, `ODC-By v1.0`):**
  - **Sensitivity (Genuine Retention):** **`97.16%`** (`137/141`, 95% Wilson CI `92.93%–98.89%`)
  - **Specificity (False-Alarm Flagged):** **`50.43%`** (`118/234`, 95% Wilson CI `44.07%–56.77%`)
  - **Missed Genuine Alarms:** **`4 / 141`** (`f543l`, `f545l`, `v221l`, `v815l`) — **did NOT meet our 99% development retention target.**
  - **Challenge Score / AUROC / Abstention / Uncalibrated Brier:** **`0.6522`** (`0.5955–0.7054`) / **`0.9260`** / **`3.20%`** (`12/375`) / **`0.1434`**.
- **Official Challenge Sample Baseline Comparison (`Li & Silva v0.5`, Python Adapt., `[284, 300)s`):** Holdout sensitivity `72.34%` (`FN = 39`), specificity `49.15%`, Challenge score `0.4087` vs CorCue `0.6522`.
- **Untouched External Cross-Hospital Transfer (`VTaC v1.1` Test, `n = 482` / `226` US ICU Patients, 3 Hospitals, `964/964` SHA-256 verified, `CC BY-SA 4.0`):** Zero tuning from frozen `v1.2.0` (`tau = 0.3736`): Sensitivity **`94.89%`** (`130/137`, `FN=7`, clustered CI `90.97%–98.28%`), Specificity **`35.36%`** (`122/345`, CI `29.29%–41.64%`), AUROC **`0.7670`**, Score **`0.4941`**, Abstention **`9.96%`**. Subgroup analysis: **With ABP (`n=183`):** Sens `90.20%`, Spec `57.58%`; **Without ABP (`n=299`):** Sens `97.67%`, Spec `21.60%`.
- **Exact Clean-Venv Reproduction (`verify_clean_repro.py --scope full`, Python `3.11.9`):** `1,502/1,502` Challenge 2015 SHA-256 + `964/964` VTaC SHA-256 verified, `375/375` identical holdout predictions (`max_abs_score_diff = 0.0`), `482/482` identical external VTaC predictions, baseline & stress parity reproduced cleanly (`245.7s` runtime; inference reproduction from frozen artifacts).

---

## Alignment Across All Judging Pillars & Hackathon Award Categories
- **Grand Prize (Combined Technical Depth, Rigor, Impact & Presentation):** Full-stack deployed FastAPI + TypeScript/Canvas platform bridging multi-modal signal processing (`corcue/signals.py`), deterministic safety gating (`corcue/policy.py`), two independent multi-hospital datasets (`n=375` holdout + `n=482` VTaC), adversarial stress discovery, and 1-click serverless live verification.
- **Excellence in Research & Reproducibility:** Strict `300.0s` pre-alarm cutoff (`[:75000]`), frozen split isolation (`protocol.json` SHA-256 anchored before holdout), Development-only `*s` ablation (`+11.26 pp` RF spec, FNs `1->0`), Faithful Li & Silva Python baseline comparison, explicit `4 + 7` False Negative Failure Atlases inspectable in UI, honest report of `< 99%` holdout miss, uncalibrated scores disclosure, and `verify_clean_repro.py` exact reproducibility.
- **Technical Depth:** 74 explicit multi-window physiological features (`10s / 15s boundary / 30s / 60s`), un-imputed missingness booleans, deterministic Asystole pause guard, `281.09 ms` local median CPU latency, live `https://corcue-icu.vercel.app` Python serverless inference executing full `75,000`-sample parity over validated PhysioNet records without committing raw waveforms to Git, plus de-identified JSON schema validation.
- **Utility / Clinical Impact & Most Promising Venture:** Anchored honestly in **retrospective alarm-safety quality auditing for hospital clinical engineering & telemetry committees** ([`CLINICAL_USABILITY_WALKTHROUGH.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/CLINICAL_USABILITY_WALKTHROUGH.md))—zero alarm suppression liability, vendor-neutral WFDB ingestion, CPU-only deployment cost (`$0` serverless or single Docker container), and printable **Evidence Passport** audit summaries (no clinical outcome or workload-reduction claims fabricated).
- **Best User Interface & Presentation:** Focused dark telemetry cockpit (`Challenge CorCue` + synchronized `60s` zoom/pan/crosshair/ECG-vs-Pulse `Investigation Workspace`) paired with a calm serif editorial research monograph (`§1–§6 Evidence Lab`), `0 px` mobile/desktop overflow across `1920`, `1440`, `1366`, and `390px`, explicit cache-vs-live provenance pills, and a crisp 2-minute live walkthrough.
- **Best Logo:** Owner-approved **CorCue (`Beyond the beep.`)** C/Q cardiac pulse monogram ([corcue-approved-logo.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-approved-logo.png)) rendered in cohesive Deep Maroon (`#780C1D` / `#C1273E`) and Carbon Black (`#1D1B1B`), deliberately keeping physiological waveform colors (`ECG #2EE59D`, `PLETH #38BDF8`, `ABP #F87171`) and clinical safety amber/red semantically pure.

---

## Limitations & Responsible AI Disclosures
- **Not Clinically Validated:** Zero clinical trials, clinician timing studies, alarm workload studies, or patient outcome claims are made.
- **Category Sparsity & Shift:** Holdout `Ventricular_Flutter_Fib` sensitivity is `2/4` (`50.0%`); `Tachycardia` specificity is `0/5` (`0.0%`); external VTaC lacks ABP in `62.0%` of episodes (`299/482`).
- **AI-Assisted Development Disclosure:** Software scaffolding, UI implementation, and documentation were developed with AI coding assistance under human supervision, code review, and automated verification (`31/31` Python tests, Playwright live & static checks).

## Cover / Media Assets
- Minimal Devpost cover (`1280x720`): [corcue-devpost-thumbnail.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-devpost-thumbnail.png)
- Presentation cover (`1920x1080`): [corcue-presentation-cover.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-presentation-cover.png)
- Square icon (`1024x1024`): [corcue-icon-1024.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-icon-1024.png)
- OG preview (`1200x630`): [og-preview.png](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/og-preview.png)
