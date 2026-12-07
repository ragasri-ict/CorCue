# CorCue — Beyond the Beep: Stress-Testing Multi-Signal ICU Alarm Evidence

**Project Name:** CorCue
**Tagline:** Stress-Testing Multi-Signal ICU Alarm Evidence (Vendor-neutral ECG + pulse corroboration and safety-failure analysis for critical ICU alarms, without ever suppressing bedside alerts.)

**Live Full-Stack Web App & Runtime API:** https://corcue-icu.vercel.app *(Opens directly into the **Guided Clinical Demo** application-first workbench, backed by zero-cost Vercel Serverless Python CPU inference `/api/v1/*` and an automatic clearly labelled `46`-case static fallback.)*
**Public GitHub Repository:** `<ADD_PUBLIC_GITHUB_URL_AFTER_PUSH>` (Run `git remote add origin <REPO_URL>; git push -u origin master` before submitting)
**Demonstration Video (`~1:45`):** `<ADD_RECORDED_VIDEO_URL>`
**Downloadable Auto-Generated Scientific Report:** [`reports/SCIENTIFIC_INTEGRITY_REPORT.md`](file:///c:/Users/Lenovo/Projects/CorCue/reports/SCIENTIFIC_INTEGRITY_REPORT.md)

> **Executive Summary:** Bedside ICU monitors trigger high rates of false critical arrhythmia alarms, yet silencing alerts risks fatal missed crises. **CorCue** investigates an alternative paradigm: secondary pre-alarm (`[0, 300.0)s` @ `250 Hz`) corroboration pairing electrical ECG with independent mechanical pulse waveforms (`ABP`, `PLETH`) without ever muting, delaying, or overriding bedside alarms. Evaluating frozen `corcue-hybrid-rf-v1.2.0` (`n=375` Challenge 2015 Holdout: `97.16%` sens / `50.43%` spec; untouched `n=482` US multi-hospital VTaC: `94.89%` sens / `35.36%` spec), we uncover a specific safety-policy failure under `0.35 mV` ECG noise where clean arterial pulse masks corrupted ECG (`97.16% -> 81.56%`, `-15.60 pp`, `26/26` masked false negatives), quantify an experimental Dev bilateral mitigation (`13 -> 1` Dev FNs; `26 -> 12` exploratory holdout FNs at `58.67%` abstention burden), and release full end-to-end reproducibility artifacts (`36`-record `0.0` leakage proof, `38/38` tests).

---

## 1. Problem, Inspiration & Intended Users
### Problem
Critical care monitors generate **`150` to over `700` alarms per bed per day**, with published Joint Commission Sentinel Event Alert #50 and ECRI reviews reporting **`72%` to `99%`** (`85%–99%`) false or non-actionable alerts—driving alarm fatigue and missed true crises (`NPSG.06.01.01`). Yet automatically suppressing alarms for life-threatening rhythms (`Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular_Tachycardia`, `Ventricular_Flutter_Fib`) is unsafe.

### Inspiration
Most false arrhythmia alarms occur when electrical ECG leads suffer motion, lead detachment, or baseline noise while an independent mechanical sensor (`ABP` arterial pressure or `PLETH` oximetry) records a calm, regular pulse—or conversely, when real arrhythmias trigger coupled hemodynamic collapse. Rather than trusting opaque black-box silencing, we asked whether a transparent **non-suppressing secondary evidence layer** could verify physiological coupling before the alarm, prove failure boundaries honestly (including where clean pulse masks corrupted ECG), and reproduce end-to-end on ordinary CPU hardware.

### Intended Users

- **Immediate Intended Users (Research / Audit Wedge):** Hospital biomedical & clinical engineering telemetry audit teams, ICU alarm-safety committees, and medical-AI validation researchers reviewing triggered alarms retrospectively or in non-interventional shadow audits.
- **Clinician Role:** Displays secondary ECG-vs-mechanical (`ABP`, `PLETH`) context alongside active monitor alerts as an inspectable **Evidence Passport**, never replacing bedside judgment.

---

## 2. How CorCue Differs & 60-Second Guided Experience
Unlike single-lead ECG classifiers or opaque alarm-suppression tools, CorCue combines: (1) independent electrical (`ECG`) and mechanical (`ABP`, `PLETH`) corroboration on real recorded ICU alarms without ever muting alerts; (2) explicit missingness without imputation and quality-gated abstention; (3) controlled stress experiments exposing policy failure boundaries; (4) Dev-designed bilateral mitigation; and (5) full reproducible evidence artifacts (`Audit Passport` exports, clean-venv scripts, `36`-record zero-leakage proof).

Opening directly into **`Guided Demo`**, any reviewer can inspect real waveforms and step across **Stages 1–4**:
1. **Real ICU Recording (`v579l`):** Coupled Ventricular Tachycardia (`ECG 138 bpm` + `ABP 126 bpm`) -> `Corroborating evidence` (`Uncalibrated RF score 0.835`).
2. **Sensor Dropout (`v579l`, `all_pulsatile_removed`):** Stripping independent pulse channels triggers deterministic abstention across **`100%`** (`375/375`, `0` FNs).
3. **Discovered Failure (`v133l`, `0.35 mV` ECG noise):** Clean arterial pulse (`SQI 0.94`) masks ruined ECG (`SQI 0.29`) in frozen `corcue/policy.py`, collapsing holdout sensitivity **`97.16% -> 81.56%`** (**`26/26`** noisy holdout FNs masked by clean pulse). Clicking **`Run Live CPU (300s)`** executes full `75,000`-sample Python inference live over HTTPS.
4. **Experimental Bilateral Mitigation (`v1.3.0-exp`):** Detects unreadable ECG despite clean pulse (`Dev noisy FNs 13 -> 1`, *post-hoc exploratory* Holdout `26 -> 12`), transparently exposing its manual-review abstention burden (`233/375 [62.1%]` Dev noisy ECG; `220/375 [58.7%]` exploratory Holdout noisy ECG).

Paired workspace sections provide the **`46`-case Investigation Workspace** (synchronized zoom/pan/crosshair, per-lead `Evidence Comparison`, printable **Audit Passport** exported from both Guided Demo & Workspace, client-guarded `4.5 MB` Vercel / `14 MiB` local de-identified JSON upload), **`Evidence Lab`** (paired McNemar tests, `1:1–20:1` FN:FP cost sensitivity, 8-bin uncalibrated RF ECE reliability tables), and **`Methodology`** (`36`-record post-alarm leakage invariance & `375/375` deterministic Dev retraining proof).

---

## 3. Method & Evaluation Protocol ([`protocol.json`](file:///c:/Users/Lenovo/Projects/CorCue/protocol.json))
- **Strict Pre-Alarm Cutoff:** Reads exclusively `[0, 300.0)s` (`<= 75,000` samples @ `250.0 Hz`) prior to alarm onset; post-alarm `[300.0, 330.0]s` segments in holdout recordings are never accessed.
- **Explicit Missingness & Feature Schema (`corcue/signals.py`, `74` features + `5` alarm categories):** Alarm-centered windows (`10s / 15s boundary / 30s / 60s` and `[240, 270]s` baseline) measure per-channel SQI, 5-beat/17-beat HR, pauses, VF spectral energy, and ECG-vs-pulsatile agreement without imputing absent `PLETH` or `ABP` channels.
- **Frozen Model & Policy (`corcue-hybrid-rf-v1.2.0`):** `RandomForestClassifier` trained solely on Development `*s` (`n=375`), frozen (`pipeline_sha256: e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc`) with nested-CV operating threshold **`0.3736`**, quality-abstention gating (`corcue/policy.py`), and Asystole `>= 3.5s` pause safety override into: `Corroborating evidence`, `Discordant evidence — manual review`, and `Insufficient evidence — manual review`.

---

## 4. Dataset Provenance & Anti-Leakage Splits
- **PhysioNet/CinC Challenge 2015 v1.0.0 (`DOI: 10.13026/c9fg-a467`, `ODC-By v1.0`):** `750` de-identified `250 Hz` ICU alarm recordings (`1,502/1,502` SHA-256 verified): Development `*s` (`n=375`: `153` True / `222` False) vs. Locked Holdout `*l` (`n=375`: `141` True / `234` False, single evaluation post-freeze).
- **External Transfer Cohort (`PhysioNet VTaC v1.1`, `DOI: 10.13026/jg2e-tf67`, `CC BY-SA 4.0`):** Unseen `test` cohort across **3 US hospitals & monitor vendors**: **`482` Ventricular Tachycardia alarms across `226` unique patient records** (`137` True / `345` False; `964/964` SHA-256 verified; zero tuning).

---

## 5. Evaluation Metrics, Primary Holdout, External VTaC & Paired Baselines
*Measurement method: Challenge 2015 weighted accuracy `S = (TP + TN) / (TP + TN + FP + 5 * FN)`, sensitivity, specificity, PPV, NPV, AUROC, abstention/coverage, uncalibrated Brier/ECE, `95%` Wilson/bootstrap CIs (`2,000` replicates, `seed=42`; patient-clustered on VTaC's `226` patients), and paired exact McNemar tests.*

| Benchmark / Cohort | N | TP / FP / TN / FN | Sensitivity (95% CI) | Specificity (95% CI) | AUROC | Challenge Score | Abstain (Coverage) |
|---|---:|---|---|---|---|---|---|
| **Ch. 2015 Holdout (`*l`, Frozen `v1.2.0`)** | 375 | 137 / 116 / 118 / 4 | **97.16%** (`92.9–98.9%`) | **50.43%** (`44.1–56.8%`) | **0.9260** (`0.901–0.950`) | **0.6522** (`0.596–0.705`) | 3.20% (`96.80%`) |
| `Li & Silva v0.5` Sample (Python Adapt.) | 375 | 102 / 119 / 115 / 39 | 72.34% | 49.15% | — | 0.4087 | 0.0% |
| `C0` Original HistGB (`v1.1.0`) | 375 | 139 / 163 / 71 / 2 | 98.58% | 30.34% | 0.9146 | 0.5483 | 0.0% |
| Deterministic Multi-Window (`Baseline 1`) | 375 | 127 / 130 / 104 / 14 | 90.07% | 44.44% | — | 0.5360 | 0.0% |
| **External VTaC v1.1 (`226` Patients, Untuned)** | 482 | 130 / 223 / 122 / 7 | **94.89%** (`91.0–98.3%`) | **35.36%** (`29.3–41.6%`) | **0.7670** (`0.711–0.824`) | **0.4941** (`0.435–0.553`) | 9.96% (`90.04%`) |

- **Paired Holdout Advantage (`n = 375`, `2,000` Bootstraps, Exact McNemar):**
  - vs. **Adapted Li & Silva v0.5:** **`+24.82 pp`** sensitivity (`95% CI [17.24, 32.58]`, McNemar `p < 1e-6`) and **`+0.2435`** Challenge Score (`[0.1620, 0.3143]`, `p = 0.000475`).
  - vs. **`C0` HistGB (`v1.1.0`):** **`+20.09 pp`** specificity (`[13.84, 26.18]`, false-alarm McNemar `p < 1e-6`) and **`+0.1039`** Score (`[0.0502, 0.1579]`).
- **Practical Decision Trade-Off Per `100` Retrospective Alarms:** On Challenge 2015 Holdout (`n=375`), `64.3` route `Corroborating`, **`31.5` (`118/375`)** are true false alarms flagged `Discordant`, **`1.07` (`4/375`)** are missed genuine alarms, and **`3.20` (`12/375`)** route to `Insufficient evidence` manual review. *These are retrospective classifications—zero suppressed alarms or nurse time savings are claimed.*
- **External VTaC Transfer & ABP Subgroups (Observational):** Specificity falls from Challenge 2015 VT (`49.22%`, `n=172`) to VTaC (`35.36%`, `n=482`) under multi-vendor monitor shift and missing arterial lines (**With ABP `n=183`:** Sens `90.20%`, Spec `57.58%`, FN `5`; **Without ABP `n=299`:** Sens `97.67%`, Spec `21.60%`, FN `2`). Subgroup differences are observational and non-causal.
- **Calibration Honesty:** Uncalibrated RF Brier score is `0.1434` (Holdout ECE `0.1658`) and `0.2128` (VTaC ECE `0.2067`). No post-hoc calibration was fitted on holdout.

---

## 6. Stress Testing, Failure Investigation & Experimental Mitigation
- **9 Holdout Stress Scenarios:** Missing/flatlined pulse and 20% burst NaN dropout yield **`100%`** (`375/375`) safe abstention (`0` FNs). Conversely, `0.35 mV` ECG Gaussian noise cuts sensitivity `97.16% -> 81.56%` (`FN = 26`, **`26/26`** masked because clean pulse `SQI ~0.99` suppressed abstention gates).
- **Failure Atlases:** All `4` holdout misses (`f543l`, `f545l`, `v221l`, `v815l`) and all `7` VTaC misses (`0fec9e_0108`, ..., `888e8a_0127`) are documented and inspectable.
- **Dev Experimental Policy (`v1.3.0-exp`):** Cuts noisy-ECG FNs on Dev (`13 -> 1`) and *post-hoc exploratory* Holdout (`26 -> 12`), increasing abstentions (`12 -> 220` exploratory Holdout noisy) while leaving frozen `v1.2.0` intact.

---

## 7. Who Benefits & Who Could Be Harmed (Mandatory Safety Disclosure)
- **Who Benefits:** Biomedical engineering teams, telemetry quality auditors, ICU alarm-safety researchers, and (after future prospective validation) clinical teams reviewing multi-signal false-alarm context via non-destructive triage aids.
- **Who Could Be Harmed:** Any patient if clinicians misinterpret `Discordant evidence` or low uncalibrated RF score as clinical proof of safety, ignore or mute an active monitor alarm during an undetected genuine crisis (e.g., `4/141` holdout misses or compensated VT without arterial pressure collapse), or deploy outside validated `250 Hz` ECG + pulsatile environments (`VTaC` lacking ABP). **Mandatory Guardrail:** CorCue NEVER suppresses alarms and NEVER outputs diagnostic clearance.

---

## 8. Limitations
1. **Missed `99%` Development Retention Target on Holdout:** `97.16%` (`4/141` genuine misses).
2. **Retrospective Evaluation Only:** Zero prospective ICU shadow timing, clinician comprehension studies, or patient-outcome trials performed.
3. **Sparse Rare Classes & Absent Patient IDs:** Holdout `Ventricular_Flutter_Fib` sensitivity `2/4` (`50.0%`), `Tachycardia` specificity `0/5` (`0.0%`); Challenge 2015 WFDB headers omit repeated-patient IDs.
4. **External Shift:** Single arrhythmia (`VT`) in VTaC; specificity `21.60%` when ABP is absent.
5. **Runtime Scope:** Clean-environment reproduction covers frozen-model inference, checksums, adapted baseline, stress scenarios, and VTaC (`375/375` + `482/482` exact parity), not end-to-end retraining from raw WFDB.

---

## 9. What We Would Do With Another Month
1. **Calibrate & Validate Bilateral Quality Gating (`v1.3.0` Candidate):** Collect prospective/new development ECG-artifact cohorts, fit isotonic/Platt probability calibration strictly in development CV, and validate the bilateral quality floor prospectively before freezing a successor model.
2. **Shadow-Mode Hospital Integration & Human Factors Study:** Connect read-only HL7/FHIR telemetry streams in non-interventional shadow mode across 1–2 ICUs and execute our documented `5`-minute clinician usability timing protocol ([`CLINICAL_USABILITY_WALKTHROUGH.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/CLINICAL_USABILITY_WALKTHROUGH.md)).
3. **Expand Sparse Rhythm Cohorts & Multi-Vendor Adapters:** Acquire dedicated multi-hospital `Asystole` and `Ventricular_Flutter_Fib` records to resolve rare-class holdout variance (`2/4` VF).

---

## 10. Venture Potential ([`docs/VENTURE_BRIEF.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/VENTURE_BRIEF.md))
Rather than taking immediate Class II/III SaMD alarm-suppression liability, CorCue enters cleanly as an **on-prem/containerized CPU telemetry audit & AI-safety certification layer** for hospital biomedical engineering committees (`NPSG.06.01.01`) and monitoring OEMs (`281.09 ms` median latency, zero GPU cost), gated on prospective shadow & human-factors validation prior to any clinical rollout.

---

## 11. Reproducibility, AI Tools Disclosure & Attribution
- **Clean-Env Repro Verified (`Python 3.11.9`):** `python scripts/verify_clean_repro.py --scope full` (`1,502/1,502` Ch2015 SHA-256, `964/964` VTaC SHA-256, `375/375` + `482/482` `max_abs_score_diff = 0.0`), `python scripts/compute_statistical_supplement.py`, `python scripts/run_redteam_verification.py` (`36`-record `0.0` feature leakage, `375/375` deterministic Dev retraining parity), and `python -m unittest discover -s tests -v` (`38/38` passed).
- **AI Assistance Disclosure:** Authorial experimental design, hypothesis formulation, clinical safety rules, and frozen evaluation governance were human-directed; AI coding assistance (**Antigravity / Gemini coding agent**) assisted with Python/TypeScript software implementation, statistical automation scripts, UI components, and documentation under direct human audit and automated test verification.
- **Data & Code Attribution:** PhysioNet/CinC Challenge 2015 v1.0.0 (`DOI: 10.13026/c9fg-a467`, **ODC-By v1.0**, `39` exported cases + Dev-trained `.joblib` produced work); PhysioNet VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, **CC BY-SA 4.0**, `7` Failure Atlas cases); Adapted Challenge 2015 sample entry in `scripts/run_baselines_extended.py` (Qiao Li & Ikaro Silva, `challenge.m` v0.5, **GNU GPL v3.0**, attribution in `docs/BASELINES_METHODOLOGY.md`). Software source code (`corcue/`, `frontend/src/`, `scripts/`, `tests/`, `api/`) is licensed under **GNU GPL v3.0** ([`LICENSE`](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE)); separate dataset and branding terms live in [`THIRD_PARTY_AND_DATA_LICENSES.md`](file:///c:/Users/Lenovo/Projects/CorCue/THIRD_PARTY_AND_DATA_LICENSES.md).

## Cover / Media Assets
- Minimal Devpost thumbnail (`1280×720`): [corcue-devpost-thumbnail.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-devpost-thumbnail.png)
- Presentation slate (`1920×1080`): [corcue-presentation-cover.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-presentation-cover.png)
- Square icon (`1024×1024`): [corcue-icon-1024.png](file:///c:/Users/Lenovo/Projects/CorCue/branding/corcue-icon-1024.png)
- OG preview (`1200×630`): [og-preview.png](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/og-preview.png)
