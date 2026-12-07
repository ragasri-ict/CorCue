# CorCue — Beyond the beep.
### Vendor-Neutral Secondary Evidence Verification & Failure Analysis for Critical ICU Arrhythmia Alarms

**Live Clinical Application & Serverless CPU Runtime:** https://corcue-icu.vercel.app

> **Safety & Status Notice:** CorCue is an experimental research prototype — **NOT a clinically validated medical device**. CorCue **never suppresses, dismisses, mutes, or overrides bedside ICU alarms**. Signal discordance never establishes that a true physiological crisis is absent, and uncalibrated Random Forest operating scores (`tau = 0.3736`) are not clinical probabilities.

---

## Executive Research Summary

- **Research Question:** Can quality-gated pairing of electrical ECG and independent mechanical pulse waveforms (`ABP`, `PLETH`) flag false ICU arrhythmia alarms retrospectively—and where does multi-sensor fusion silently fail when one modality corrupts?
- **Clinical Motivation:** Bedside ICU monitors trigger high volumes of false or non-actionable critical arrhythmia alarms, yet suppressing alarms risks fatal missed events across `Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular Tachycardia`, and `Ventricular Flutter/Fibrillation`.
- **Methodology:** Strictly pre-alarm signal extraction (`[0, 300.0)s` @ `250.0 Hz`, `74` physiological features + `5` alarm categories, zero post-alarm access and zero missing-channel imputation) feeding a development-trained Random Forest (`corcue-hybrid-rf-v1.2.0`, `tau = 0.3736`) with deterministic quality-abstention gating (`corcue/policy.py`) and Asystole pause overrides into three non-suppressing outputs (`Corroborating evidence`, `Discordant evidence — manual review`, `Insufficient evidence — manual review`).
- **Key Finding:** On the mutually exclusive locked Challenge 2015 Holdout (`n = 375`: `141` True, `234` False), frozen `v1.2.0` retains **`97.16%`** genuine alarms (`137/141`, `4` missed true events — below our `99%` development target) while flagging **`50.43%`** false alarms (`118/234`; Challenge Score `0.6522`, AUROC `0.9260`, abstention `3.20%` [`12/375`]). Paired comparison beats an adapted `Li & Silva v0.5` sample entry by `+24.82 pp` sensitivity (exact McNemar `p < 1e-6`).
- **Core Scientific Discovery (ECG Noise Masking Vulnerability):** Controlled `0.35 mV` ECG Gaussian noise exposure (`[270, 300]s`) exposes a structural policy vulnerability: because frozen `corcue/policy.py` abstains only on pulsatile loss (`usable_puls_10 == 0`), intact `ABP`/`PLETH` suppresses abstention while corrupted ECG (`median SQI 0.337`) drops holdout sensitivity **`97.16% -> 81.56%`** (**`26/26`** noisy false negatives masked by clean pulse).
- **Experimental Mitigation (`v1.3.0-exp`):** Adding bilateral ECG + pulse quality checks on Development (`v1.3.0-exp`) reduces noisy ECG misses on Development (`13 -> 1`) and *post-hoc exploratory* Holdout (`26 -> 12`), transparently exposing a **`58.67%`** (`220/375`) noisy holdout manual-review abstention burden.
- **External Multi-Hospital Transfer:** Evaluated untouched across **PhysioNet VTaC v1.1** (`n = 482` VT alarms, `226` patients across `3` US hospitals, `CC BY-SA 4.0`), sensitivity holds at **`94.89%`** (`130/137`, `7` misses) while specificity drops to **`35.36%`** (`122/345`, `48/482` abstained; `57.58%` with `ABP` `n=183` vs `21.60%` without `ABP` `n=299`).
- **Reproduction:** Clean-venv verified (`Python 3.11.9`, `python scripts/verify_clean_repro.py --scope full`, `38/38` unit tests pass, `36`-record `0.0` post-alarm feature leakage).

### Compact Verified Results Summary

| Evaluation Cohort | N | TP / FP / TN / FN | Sensitivity | Specificity | Score / AUROC | Abstain (Coverage) |
|---|---:|---:|---|---|---|---|
| **Ch. 2015 Holdout (`*l`, Frozen `v1.2.0`)** | 375 | 137 / 116 / 118 / 4 | **97.16%** (`92.9–98.9%`) | **50.43%** (`44.1–56.8%`) | `0.6522` / **0.9260** | 3.20% (`12/375`) |
| `Li & Silva v0.5` Sample (Python Adapt.) | 375 | 102 / 119 / 115 / 39 | 72.34% | 49.15% | `0.4087` / — | 0.0% (`0/375`) |
| Holdout under `0.35 mV` ECG Noise (Frozen) | 375 | 115 / 61 / 173 / 26 | **81.56%** | 73.93% | `0.6013` / — | 3.20% (`12/375`) |
| Holdout `0.35 mV` Noise (`v1.3.0-exp`, Exploratory) | 375 | 129 / 165 / 69 / 12 | **91.49%** | 29.49% | `0.4681` / — | **58.67%** (`220/375`) |
| **External VTaC v1.1 (`226` Patients, Untuned)** | 482 | 130 / 223 / 122 / 7 | **94.89%** (`91.0–98.3%`) | **35.36%** (`29.3–41.6%`) | `0.4941` / **0.7670** | 9.96% (`48/482`) |

---

<p align="center">
  <img src="branding/corcue-logo-dark.png" alt="CorCue — Beyond the beep." height="56" />
</p>

## 1. Problem & Clinical Motivation

Critical care units experience high false-alarm rates (often >70–85% across bedside telemetry studies), contributing to alarm fatigue, delayed response times, and desensitization among ICU clinicians. Yet suppressing critical arrhythmia alarms carries catastrophic patient risk: even a small miss rate on genuine Asystole, Bradycardia, Tachycardia, Ventricular Tachycardia, or Ventricular Flutter/Fibrillation can be fatal.

Corcue investigates a narrower, safer paradigm: **secondary physiological evidence verification** presented purely as contextual decision support alongside the original bedside alarm.

### Target Users
- ICU nurses & critical care teams reviewing triggered alarms
- Central monitoring / telemetry technicians triaging multi-patient queues
- Clinical engineering & medical AI researchers auditing false-alarm phenotypes

### Intended Use vs. Strictly Prohibited Uses
- **Intended (Research/Prototype):** Retrospective waveform inspection, quality-gated ECG + pulsatile agreement measurement, secondary triage context labeling into `Corroborating evidence`, `Discordant evidence — manual review`, or `Insufficient evidence — manual review`.
- **Prohibited:** Automated alarm silencing/suppression, primary alarm generation, standalone diagnostic clearance, unverified bedside clinical deployment, or treating `Uncalibrated RF model score` as calibrated clinical risk.

---

## 2. How Corcue Differs from Conventional Single-Lead Approaches

1. **Vendor-Neutral Multi-Signal Corroboration:** Evaluates available ECG leads (`II`, `V`, etc.) together with independent arterial blood pressure (`ABP`) and/or photoplethysmography (`PLETH`) pulsatile waveforms to verify mechanical perfusion coupling during electrical rhythm disturbances.
2. **Alarm-Centered Multi-Window Physiology:** Inspects strictly pre-alarm signal intervals (`[240–300]s`, `[270–300]s`, `[290–300]s`) right before alarm onset at `t = 300s`, rather than averaging away transient crises over a 5-minute mean.
3. **Explicit Missingness & Abstention:** Missing physiological channels are never imputed or invented (`pleth_present`, `abp_present` tracked explicitly). Low-quality/unusable recordings route deterministically to `Insufficient evidence — manual review`.
4. **Physiological Safety Guards:** Deterministic pause checks for Asystole (`>= 3.5s` across both ECG leads or independent pulsatile confirmation in the final `15s`) override uncertain borderline suppression.

---

## 3. System Architecture

```
PhysioNet WFDB Pre-Alarm Inputs (<= 300.0 s @ 250 Hz; <= 75,000 samples/ch)
   │
   ▼
corcue/signals.py (v1.2.0) — Per-channel SQI, 10s/30s/60s HR, pauses, ECG-vs-pulsatile agreement (74 features + 5 alarm categories)
   │
   ├──► models/final_corcue_v1/pipeline.joblib (C3b Quality-Gated RF, dev-trained *s only)
   │
   ▼
corcue/policy.py — Uncalibrated RF score vs threshold (tau = 0.3736) + quality gate + Asystole guard
   │               -> {Corroborating evidence | Discordant evidence — manual review | Insufficient evidence — manual review}
   ├──► corcue/api.py (FastAPI: /api/v1/verify-recorded-case [75k parity], /api/v1/challenge-corcue [stress runtime], & /api/v1/verify-alarm)
   └──► frontend/ (React + TypeScript + Canvas Workspace: Guided Demo, Investigation Workspace, Evidence Lab & Methodology)
```

---

## 4. Dataset Provenance, Licensing & Open-Source Governance

- **Primary Development/Holdout Dataset:** [PhysioNet / Computing in Cardiology Challenge 2015 v1.0.0](https://doi.org/10.13026/c9fg-a467) (Clifford et al., *Reducing false arrhythmia alarms in the ICU*, `DOI: 10.13026/c9fg-a467`), **750** de-identified recordings (`250 Hz`), `1502/1502` SHA-256 file checksums verified against `SHA256SUMS.txt` (**ODC-By v1.0**).
- **External Transfer Cohort:** [PhysioNet VTaC v1.1](https://doi.org/10.13026/jg2e-tf67) (Lehman et al., NeurIPS 2023, `DOI: 10.13026/jg2e-tf67`), **482** official `test` VT events across `226` patient records, `964/964` SHA-256 checksums verified (**CC BY-SA 4.0**).
- **Dataset & Derivative Model Licenses:** Raw waveforms (`data/raw/`, `data/external_vtac/raw_test/`) are **never committed to Git**. Exported static waveform replay segments (`39` Challenge 2015 cases + `resilience_cases.json` under **ODC-By v1.0**; `7` External VTaC cases under **CC BY-SA 4.0**) and Dev-trained `.joblib` produced works (`ODC-By v1.0`) preserve full attribution in [ATTRIBUTION.md](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/data/ATTRIBUTION.md) and [THIRD_PARTY_AND_DATA_LICENSES.md](file:///c:/Users/Lenovo/Projects/CorCue/THIRD_PARTY_AND_DATA_LICENSES.md).
- **Software Code License (`GNU GPL v3.0`):** All repository source code (`corcue/`, `frontend/src/`, `scripts/`, `tests/`, `api/`) is released under the **GNU General Public License v3.0** ([LICENSE](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE)) for full combined-work compatibility with the adapted PhysioNet sample baseline in [scripts/run_baselines_extended.py](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_baselines_extended.py) (`challenge.m` v0.5, Qiao Li & Ikaro Silva, 2014–2015, GNU GPL v3.0). Branding artwork in `branding/` remains separate per [BRAND_GUIDE.md](file:///c:/Users/Lenovo/Projects/CorCue/branding/BRAND_GUIDE.md). No clinical claims or warranty apply (GPL-3.0 Sections 15–16).

---

## 5. Methodology & Anti-Leakage Protocol ([`protocol.json`](file:///c:/Users/Lenovo/Projects/CorCue/protocol.json))

- **Strict Pre-Alarm Cutoff:** All waveform slices terminate strictly before alarm onset at `[:min(round(300.0 * fs), sig_len)]` (`75,000` samples at `250 Hz`). Post-alarm `[300.0, 330.0]s` segments in `*l` recordings are never read by feature extraction or inference.
- **Population Split Isolation:**
  - **Development (`*s`, `n = 375`):** `153` True / `222` False (`dev_short_manifest.csv`). Used for feature refinement, 5-fold Stratified CV with 4-fold nested threshold selection (`tau = 0.3736`), and final model fitting.
  - **Locked Holdout (`*l`, `n = 375`):** `141` True / `234` False (`holdout_long_manifest.csv`). Drawn from a mutually exclusive patient population; evaluated **once** after model freeze (`a678f73eced3e3576814737e65574881daf271d5`). *Audit disclosure:* Milestone 1 integrity checks recorded aggregate `*l` label counts and 2 header comment lines (`v101l`, `a103l`), with zero holdout waveforms viewed before freeze.

---

## 6. Empirical Results (`corcue-hybrid-rf-v1.2.0`, Frozen Single Holdout Run)

### Locked Holdout Summary (`n = 375` `*l`, `0` Processing Errors)

| Model (Dev `*s` Trained Only) | TP / 141 | FP | TN / 234 | FN | Sensitivity (95% CI) | Specificity (95% CI) | Challenge Score | AUROC | Brier (Uncalib.) |
|---|---:|---:|---:|---:|---|---|---|---|---:|
| Baseline 0 (All Genuine) | 141 | 234 | 0 | 0 | 100.0% | 0.0% | 0.3760 | — | — |
| Challenge 2015 Sample (Li & Silva v0.5, Python Adapt.) | 102 | 119 | 115 | 39 | 72.34% | 49.15% | 0.4087 | — | — |
| Baseline 1 (Deterministic Multi-Window Rule) | 127 | 130 | 104 | 14 | 90.07% | 44.44% | 0.5360 | — | — |
| `C0` Original HistGB (`v1.1.0`) | 139 | 163 | 71 | 2 | 98.58% (94.98–99.61%) | 30.34% (24.81–36.51%) | 0.5483 | 0.9146 | 0.1230 |
| **`C3b` Corcue Hybrid RF (`v1.2.0`)** | **137** | **116** | **118** | **4** | **97.16%** (92.93–98.89%) | **50.43%** (44.07–56.77%) | **0.6522** (0.5955–0.7054) | **0.9260** | 0.1434 |

- **Abstention (`Insufficient evidence — manual review`):** `3.20%` (`12/375`, 95% CI `1.84%–5.51%`), giving `96.80%` coverage (`363/375`; selective covered sensitivity `97.01%`, specificity `51.53%`).
- **Multisignal Ablation (Development CV `*s` Only, `n = 375`):** Adding `PLETH`/`ABP` to ECG reduced dev FNs (`2->0` HistGB, `1->0` RF) and increased dev specificity (`+8.11 pp` HistGB, `+11.26 pp` RF).

### Untouched External Multi-Hospital Clinical Transfer ([`reports/external_validation_report.md`](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_validation_report.md))
- **Dataset:** Open-access [PhysioNet VTaC v1.1](https://doi.org/10.13026/jg2e-tf67) official `test` split (`DOI: 10.13026/jg2e-tf67`, `CC BY-SA 4.0`, three non-overlapping US hospitals & monitor vendors, `964/964` WFDB files SHA-256 verified): **`482`** VT events across **`226`** unique patient records (`True=137`, `False=345`, `0` load/extraction failures).
- **Zero-Tuning Frozen Evaluation (`corcue-hybrid-rf-v1.2.0`, `tau = 0.3736`, `[0, 300.0)s` predeclared 2-lead ECG adapter):**
  - **Sensitivity (True VT Retention):** **`94.89%`** (`130/137`, `FN=7`, patient-clustered 95% CI `90.97%–98.28%`)
  - **Specificity (False VT Flagged):** **`35.36%`** (`122/345`, patient-clustered 95% CI `29.29%–41.64%`)
  - **AUROC / Challenge Score / Uncalibrated Brier:** **`0.7670`** (`0.7105–0.8235`) / **`0.4941`** (`0.4345–0.5528`) / `0.2128`
  - **Abstention:** **`9.96%`** (`48/482`, CI `5.89%–14.60%`); **With ABP (`n=183`):** Sens `90.20%`, Spec `57.58%`, FN `5`; **Without ABP (`n=299`):** Sens `97.67%`, Spec `21.60%`, FN `2`.
  - Shows honest cross-hospital distribution shift vs. Challenge 2015 Holdout VT (`n=172`: Sens `95.45%`, Spec `49.22%`, AUROC `0.8594`).

### Failure Atlas, Challenge CorCue, Safety Mitigation & CPU Latency
- **Clinical & External Failure Atlases ([`reports/failure_atlas.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/failure_atlas.json), [`reports/external_failure_atlas.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_failure_atlas.json)):** Audits all `4` held-out Challenge 2015 missed alarms (`f543l`, `f545l`, `v221l`, `v815l`), zero-specificity Tachycardia retention (`t383l`), and **all `7` missed genuine VTaC VT alarms** (`0fec9e_0108`, `10edeb_0036`, `2b2388_0079`, `3a2e14_0670`, `5934e6_0528`, `80742f_2076`, `888e8a_0127`), plus Challenge CorCue showcase episodes (`v133l`, `b659l`, `a161l`) exported cleanly with `CC BY-SA 4.0` / `ODC-By v1.0` attribution (`46` static cases).
- **Signal Resilience & Safety Failure Audit ([`docs/SAFETY_FAILURE_ANALYSIS.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/SAFETY_FAILURE_ANALYSIS.md), [`reports/signal_resilience.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/signal_resilience.json)):** Across `9` in-memory holdout perturbations (`n=375`), `all_pulsatile_removed`, `pulsatile_flatline_onset_10s`, and `nan_burst_dropout_20pct_15s` trigger `100%` (`375/375`) safety abstention (`0` FNs). Under `ecg_gaussian_noise_30s` (`0.35 mV`), frozen `corcue/policy.py` dropped sensitivity `97.16% -> 81.56%` (`FN=26`, `26/26` masked by clean pulsatile SQI). A separate Dev-designed experimental bilateral gate ([`corcue/experimental_policy.py`](file:///c:/Users/Lenovo/Projects/CorCue/corcue/experimental_policy.py), `v1.3.0-exp`) mitigates noisy-ECG FNs (`13 -> 1` on Dev `*s`, `26 -> 12` *post-hoc exploratory* on Holdout) without modifying frozen `v1.2.0`, and is exposed interactively in the **Guided Demo** view (`POST /api/v1/challenge-corcue`).
- **CPU Inference Profile & Public Hosting Feasibility ([`reports/cpu_latency_profile.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/cpu_latency_profile.json), [`docs/PUBLIC_INFERENCE_FEASIBILITY.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/PUBLIC_INFERENCE_FEASIBILITY.md)):** Over `n=375` sequential WFDB episodes (Python `3.11.9`, 4 logical CPUs): median **`281.09 ms`** (mean `313.58 ms`, p95 `513.93 ms`). Optional bounded Docker API config in [`deploy/Dockerfile.api`](file:///c:/Users/Lenovo/Projects/CorCue/deploy/Dockerfile.api).

### Failure Analysis & Known Limitations ([`LIMITATIONS.md`](file:///c:/Users/Lenovo/Projects/CorCue/LIMITATIONS.md))
- **Missed 99% dev retention target on holdout:** `4` genuine alarms missed (`f543l`, `f545l`, `v221l`, `v815l`), yielding `97.16%` sensitivity (`FN=4/141`).
- **Rare-class weakness:** Ventricular Flutter/Fibrillation sensitivity was `2/4` (`50.0%`, only 2 true dev examples); Tachycardia specificity was `0/5` (`0.0%`, only 4 false dev examples).
- **Patient clustering:** Within-split repeated-patient IDs are not published in PhysioNet WFDB headers, so CIs assume episode-level independence.
- **Uncalibrated scores:** `Brier = 0.1434` reflects class-weighted (`1:3`) RF scores, not calibrated probabilities.

---

## 7. Quickstart & Offline vs. Live Operation

### Prerequisites
- Python `3.11+` (`3.11.9` verified) and Node.js `18+` with `npm`
- Optional: local PhysioNet dataset under `data/raw/training/` (`scripts/parallel_download.py`); if absent locally, `corcue/api.py` fetches only manifest-validated Challenge 2015 `.hea`/`.mat` files on demand from PhysioNet CDN into `/tmp/corcue_wfdb` (`CORCUE_ENABLE_PHYSIONET_FETCH=1`) with clean `503` static fallback if offline.

### Setup (Windows PowerShell)
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Optional for Playwright UI verification scripts:
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
cd frontend; npm install; cd ..
.\start_corcue.ps1
```
*(For exact frozen versions used during development, install from `requirements-pinned.txt` instead.)*

### Setup (Linux / macOS)
```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
(cd frontend && npm install)
.venv/bin/python scripts/start_local.py
```

Open `http://127.0.0.1:5173`.

### Live Cloud Full-Stack Deployment vs. Offline / Static Replay
- **Live Public Full-Stack Production (`https://corcue-icu.vercel.app`, via [`vercel.json`](file:///c:/Users/Lenovo/Projects/CorCue/vercel.json) & [`api/index.py`](file:///c:/Users/Lenovo/Projects/CorCue/api/index.py)):** Opens directly on the **Guided Clinical Demo** workspace (`1. Real ICU recording` through `4. Experimental mitigation`) and deploys **both** the React/Canvas frontend (`frontend/dist`) **and** the FastAPI Python serverless engine (`corcue/api.py`, `corcue-hybrid-rf-v1.2.0` + `SciPy` + `scikit-learn` + `wfdb`). Clicking **`Run Live CPU (300s)`** (or **`Verify Full 300s (API)`** in Workspace) validates `record_id` strictly against frozen manifests, fetches the official open-access PhysioNet Challenge 2015 `.hea`/`.mat` recording into `/tmp` (with zero raw waveforms committed to Git), and runs real `75,000`-sample CPU inference.
- **With FastAPI backend + local PhysioNet files running:** Uses local `data/raw/training/` immediately (`281.09 ms` median single-episode latency across `375` episodes) for Challenge CorCue (`POST /api/v1/challenge-corcue`), full-record Workspace parity (`POST /api/v1/verify-recorded-case`), and custom 300s JSON uploads (`POST /api/v1/verify-alarm`; `14 MiB` body limit locally, `4.5 MB` serverless limit on Vercel with automatic client-side pre-check).
- **Automatic Static Fallback (`VITE_STATIC_DEMO=true` or Backend/PhysioNet Offline):** If the runtime API or remote PhysioNet CDN is unavailable (`503`/timeout/offline), CorCue transparently falls back to its clearly labelled precomputed `46`-case static demonstration bundle (`frontend/public/data/cases/*.json` + `resilience_cases.json` + `evidence_lab.json`) without ever blocking review or faking live inference.

---

## 8. Guided 4-Case Holdout Demonstration Journey

In the left queue **4-Case Demo Tour (Holdout Examples)**, inspect these four previously unseen `*l` cases:
1. **`v579l`** (*Corroborating true VT*): True `Ventricular_Tachycardia` retained (`RF score 0.835`) with ECG & pulsatile (`ABP`) coupling.
2. **`v179l`** (*Flagged discordant false VT*): Noisy false `Ventricular_Tachycardia` contradicted by stable `ABP`/`PLETH` rhythm (`~79 bpm`).
3. **`a185l`** (*Uncertain / abstention case*): Severe quality collapse routed to `Insufficient evidence — manual review`.
4. **`v221l`** (*Missed genuine alarm — FN failure audit*): Real `Ventricular_Tachycardia` alarm (`RF score 0.322 < 0.3736`) illustrating Corcue's genuine false-negative failure mode and why bedside alarms are never suppressed.

---

## 9. Complete Reproduction Sequence (Verified vs. Clean-Host Commands)

| Step | Command (`Windows PowerShell`) | Verification Status |
|---|---|---|
| 1. Environment Setup | `python -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r requirements-pinned.txt` | Clean-host not wiped/re-cloned; `.venv` exports BOM-free UTF-8 `requirements.txt` & `requirements-pinned.txt`. |
| 2. Official Dataset Acquisition | `.\.venv\Scripts\python.exe scripts\parallel_download.py` | Executed in Phase 1 from PhysioNet (`10.13026/c9fg-a467`); not re-downloaded in Phase 5 to preserve local files. |
| 3. Checksum & Split Audit | `.\.venv\Scripts\python.exe scripts\audit_dataset.py` | Verified `1,502/1,502` SHA-256 matches & `750/750` loads in Phase 1; manifests hash-checked in Phase 5. |
| 4. Protocol Freeze | `.\.venv\Scripts\python.exe scripts\freeze_protocol.py` | Executed once in Phase 1; `protocol.json` SHA-256 re-verified untouched in Phase 5. |
| 5. Feature Cache & Baselines | `.\.venv\Scripts\python.exe scripts\run_baselines.py` | Executed in Phase 1; `v1.1.0` vs `v1.2.0` shared feature parity (`69` cols, `atol=1e-12`) re-verified in `test_phase4_fixes.py`. |
| 6. Dev Experiments (CV & Ablation) | `.\.venv\Scripts\python.exe scripts\run_phase2_experiments.py` | Executed in Phase 2 (`*s` only); frozen results preserved without re-running. |
| 7. Model Freeze (`C3b`) | `.\.venv\Scripts\python.exe scripts\freeze_final_model.py` | Frozen prior to holdout (`a678f73...`); pipeline SHA-256 (`e8f0edaabe0ecf02...`) re-verified in Phase 5. |
| 8. Clean-Env Full Reproduction | `.\.venv\Scripts\python.exe scripts\verify_clean_repro.py --scope full` | Executed inside fresh isolated Python 3.11.9 venv from `requirements.txt` (`245.7s`); exact parity across Holdout (`375/375`, `1,502/1,502` SHA-256), Baseline (`375/375`), Resilience stress, and External VTaC (`482/482`, `964/964` SHA-256). Inference reproduction only, not retraining. |
| 9. Unit & Differentiation Suite | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | **`38/38` passed** across integrity, leakage invariance, API payload limits (`4.5 MB` serverless / `14 MiB` local), Challenge CorCue live runtime route, failure atlases, resilience, latency, and VTaC (`482/482`). |
| 10. Static & Local App Launch | `.\start_corcue.ps1` or `cd frontend; $env:VITE_STATIC_DEMO="true"; npm run build` | Verified across all `46` static cases (`11` Ch2015 Holdout + `28` Ch2015 Dev + `7` External VTaC), Workspace, Challenge CorCue, and Evidence Lab (`§1–§6` + paired statistics/calibration/retraining proof). |

---

## 10. AI-Assisted Development Disclosure

Portions of the software implementation, refactoring, UI layout, and documentation were developed with AI coding assistance under human supervision, independent review, and verification against frozen repository artifacts and real PhysioNet recordings. No metrics, patient waveforms, or evaluation results were fabricated.
