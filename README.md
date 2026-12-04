# Corcue — Vendor-Neutral Secondary Evidence Verification for Critical ICU Arrhythmia Alarms

> **Safety & Status Notice:** Corcue is an experimental research prototype — **NOT a clinically validated medical device**. Corcue **never suppresses, dismisses, mutes, or overrides bedside ICU alarms**. Signal discordance never establishes that a true physiological crisis is absent.

---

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
   ├──► corcue/api.py (FastAPI: /api/v1/verify-recorded-case [75,000-sample parity] & /api/v1/verify-alarm)
   └──► frontend/ (React + TypeScript + Canvas Telemetry Workspace & Editorial Evidence Lab)
```

---

## 4. Dataset Provenance, Licensing & Open-Source Governance

- **Physiological Dataset:** [PhysioNet / Computing in Cardiology Challenge 2015 v1.0.0](https://doi.org/10.13026/c9fg-a467) (Clifford et al., *Reducing false arrhythmia alarms in the ICU*, `DOI: 10.13026/c9fg-a467`), **750** de-identified recordings (`250 Hz`), `1502/1502` SHA-256 file checksums verified against `SHA256SUMS.txt`.
- **Dataset License Separation:** Raw PhysioNet waveforms and exported replay segments (`frontend/public/data/cases/*.json`, see [ATTRIBUTION.md](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/data/ATTRIBUTION.md)) are distributed under **Open Data Commons Attribution License (ODC-By v1.0)**. Raw recordings (`data/raw/`) are **never committed to Git**.
- **Proposed Code License (Pending Owner Approval):** See [LICENSE_PROPOSED_MIT.txt](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE_PROPOSED_MIT.txt). The owners propose adopting the **MIT License** exclusively for original Corcue software (`corcue/`, `frontend/src/`, `scripts/`, `tests/`), strictly separate from the PhysioNet ODC-By v1.0 dataset assets. Do not publish or redistribute under MIT without formal owner sign-off.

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
| Baseline 1 (Deterministic Rule) | 127 | 130 | 104 | 14 | 90.07% | 44.44% | 0.5360 | — | — |
| `C0` Original HistGB (`v1.1.0`) | 139 | 163 | 71 | 2 | 98.58% (94.98–99.61%) | 30.34% (24.81–36.51%) | 0.5483 | 0.9146 | 0.1230 |
| **`C3b` Corcue Hybrid RF (`v1.2.0`)** | **137** | **116** | **118** | **4** | **97.16%** (92.93–98.89%) | **50.43%** (44.07–56.77%) | **0.6522** (0.5955–0.7054) | **0.9260** | 0.1434 |

- **Abstention (`Insufficient evidence — manual review`):** `3.20%` (`12/375`, 95% CI `1.84%–5.51%`), giving `96.80%` coverage (`363/375`; selective covered sensitivity `97.01%`, specificity `51.53%`).
- **Multisignal Ablation (Development CV `*s` Only, `n = 375`):** Adding `PLETH`/`ABP` to ECG reduced dev FNs (`2->0` HistGB, `1->0` RF) and increased dev specificity (`+8.11 pp` HistGB, `+11.26 pp` RF).

### Failure Analysis & Known Limitations ([`LIMITATIONS.md`](file:///c:/Users/Lenovo/Projects/CorCue/LIMITATIONS.md))
- **Missed 99% dev retention target on holdout:** `4` genuine alarms missed (`f543l`, `f545l`, `v221l`, `v815l`), yielding `97.16%` sensitivity (`FN=4/141`).
- **Rare-class weakness:** Ventricular Flutter/Fibrillation sensitivity was `2/4` (`50.0%`, only 2 true dev examples); Tachycardia specificity was `0/5` (`0.0%`, only 4 false dev examples).
- **Patient clustering:** Within-split repeated-patient IDs are not published in PhysioNet WFDB headers, so CIs assume episode-level independence.
- **Uncalibrated scores:** `Brier = 0.1434` reflects class-weighted (`1:3`) RF scores, not calibrated probabilities.

---

## 7. Quickstart & Offline vs. Live Operation

### Prerequisites
- Python `3.11+` (`3.11.9` verified) and Node.js `18+` with `npm`
- Optional: local PhysioNet dataset under `data/raw/training/` for full 75,000-sample live backend inference (`POST /api/v1/verify-recorded-case`).

### Setup (Windows PowerShell)
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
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

### Offline / Static Replay vs. Live FastAPI Inference & Vercel Deployment
- **Static Public Demo (Vercel via [`vercel.json`](file:///c:/Users/Lenovo/Projects/CorCue/vercel.json)):** Built with `VITE_STATIC_DEMO=true npm run build` inside `frontend/`. Serves all 32 precomputed recorded cases (`frontend/public/data/cases/*.json`) and frozen `Evidence Lab` artifacts (`frontend/public/data/evidence_lab.json`) with zero Python backend; `Verify Full 300s (API)` is cleanly disabled with explicit static-demo labeling.
- **With FastAPI backend + local PhysioNet files running:** Clicking **Verify Full 300s (API)** sends `record_id` to `POST /api/v1/verify-recorded-case`, loading the full `75,000`-sample pre-alarm recording (`[0, 300s)`) verified against the manifest for exact parity with frozen evaluation.
- **Without backend or raw PhysioNet files (Offline / Static Mode):** The UI runs cleanly from precomputed 300s frozen case artifacts (`frontend/public/data/cases/*.json`) while displaying the synchronized final `60s` waveform strip (`[240, 300s)`). Offline unavailability is surfaced explicitly in the inspector.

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
| 8. Held-Out Evaluation (`*l`) | `.\.venv\Scripts\python.exe scripts\evaluate_holdout.py` | Executed once post-freeze; predictions (`TP=137, FP=116, TN=118, FN=4`) independently recomputed in Phase 5. |
| 9. Unit & Regression Tests | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | **Re-verified directly in Phase 5 (`24/24` passed).** |
| 10. Static & Local App Launch | `.\start_corcue.ps1` or `cd frontend; $env:VITE_STATIC_DEMO="true"; npm run build` | **Re-verified directly in Phase 5** (FastAPI + Vite + pure static `frontend/dist/` Playwright QA). |

---

## 10. AI-Assisted Development Disclosure

Portions of the software implementation, refactoring, UI layout, and documentation were developed with AI coding assistance under human supervision, independent review, and verification against frozen repository artifacts and real PhysioNet recordings. No metrics, patient waveforms, or evaluation results were fabricated.
