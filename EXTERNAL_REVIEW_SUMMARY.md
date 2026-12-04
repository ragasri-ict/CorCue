# EXTERNAL_REVIEW_SUMMARY.md — Corcue Independent Review Package

**Package**: `Corcue_Independent_Review.zip`  
**Date**: 2026-12-04  
**Current Git Commit**: `5b1a399090e29a17c0b84e93ef69b7aca2491a56`  
**Pre-Holdout Model Freeze Git Commit**: `a678f73eced3e3576814737e65574881daf271d5`  
**Frozen Model**: `corcue-hybrid-rf-v1.2.0` (`threshold = 0.3736`, pipeline SHA-256 `e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc`)

> **Clinical & Safety Status**: Research prototype for recorded alarm investigation. Not validated for clinical use. Does not suppress, replace, or change the urgency of original alarms.

---

## 1. Repository Structure (Inside Review Archive)

```text
CorCue/
├── AGENTS.md, DECISIONS.md, PROGRESS.md, SOURCES.md
├── GO_NO_GO.md, MODEL_SELECTION.md, MODEL_CARD.md
├── EVALUATION_REPORT.md, LIMITATIONS.md, QA_REPORT.md
├── DESIGN_SYSTEM.md, PRODUCT_STATUS.md, EXTERNAL_REVIEW_SUMMARY.md
├── protocol.json, requirements.txt, .gitignore
├── corcue/
│   ├── __init__.py
│   ├── api.py               # FastAPI service (/api/v1/health, /api/v1/verify-alarm)
│   ├── contract.py          # Typed VerificationRequest / VerificationResponse schemas
│   ├── policy.py            # 3-state uncertainty policy, Asystole pause guard, rationale
│   └── signals.py           # Pre-alarm (<=300s) multi-window physiological feature extractor (v1.2.0)
├── data/
│   ├── cache/               # Cached extracted dev v1.1/v1.2 and holdout v1.2 feature tables
│   ├── manifests/           # Immutable SHA-256 dev_short_manifest.csv & holdout_long_manifest.csv
│   └── meta/                # Official PhysioNet Challenge 2015 HTML/text docs, LICENSE.txt, ALARMS
├── docs/
│   └── INFERENCE_CONTRACT.md
├── frontend/
│   ├── index.html, package.json, package-lock.json, tsconfig.json, vite.config.ts
│   ├── public/data/         # 32 exported recorded cases (ODC-By v1.0) + evidence_lab.json
│   ├── scripts/             # export_workspace_data.py, export_demo_cases.py, browser_qa.py
│   └── src/                 # React 19 + TypeScript clinical workspace & Evidence Lab UI
├── models/
│   ├── candidates/c0_baseline/
│   └── final_corcue_v1/     # Frozen model_pipeline.joblib, c0_comparator_pipeline.joblib, model_config.json
├── reports/
│   ├── *.json, *.csv, unit_test_output.txt
│   ├── figures/audit_waveforms/   # 24 Milestone 1 dev waveform audit plots
│   └── screenshots/               # Baseline, Pass 1, and Final Playwright screenshots + QA JSONs
├── scripts/                 # Download, audit, protocol freeze, baseline, Phase 2 CV, holdout eval, bundle
└── tests/                   # test_signals.py, test_integrity.py, test_phase2.py (17 unit/API tests)
```

Excluded per policy: `.venv/`, `frontend/node_modules/`, `frontend/dist/`, `.git/`, `data/raw/` (raw PhysioNet waveforms), temporary files, `__pycache__/`, and secrets/credentials.

---

## 2. Actual Implemented Features

1. **Deterministic Signal-Processing Pipeline (`corcue/signals.py` v1.2.0)**:
   - Truncates all waveforms strictly at `<= 300.0 s` (`75,000` samples at `250 Hz`), excluding all post-alarm data.
   - Extracts multi-window (`10s`, `15s` boundary-spanning, `30s`, `60s`) ECG & pulsatile (`PLETH`, `ABP`) features: Pan-Tompkins-inspired QRS rates, min 5-beat / max 17-beat sliding HRs, cross-lead max pauses, template-correlation SQI, QRS width & morphology shift, 25–45 Hz spike/crest ratios, 3–9 Hz VF spectral ratio, ABP systolic/pulse-pressure collapse ratios, flatline/clipping/NaN fractions, and explicit missing-channel booleans.
2. **Three-State Safety & Uncertainty Policy (`corcue/policy.py`)**:
   - Outputs strictly `Corroborating evidence`, `Discordant evidence — manual review`, or `Insufficient evidence — manual review`.
   - Applies an Asystole `>= 3.5 s` onset-pause guard and explicit abstention when independent signal quality is poor; generates deterministic measured-feature rationales.
3. **Frozen Model & FastAPI Backend (`models/final_corcue_v1/`, `corcue/api.py`)**:
   - `RandomForestClassifier` (`250` trees, `max_depth=8`, `class_weight={0:1, 1:3}`, `random_state=42`) with median-imputed + scaled preprocessing fitted strictly on `dev_short_manifest.csv` (`375` `*s` records), frozen threshold `0.3736`.
   - `GET /api/v1/health` and `POST /api/v1/verify-alarm` implementing `corcue/contract.py`.
4. **Clinical Investigation Workspace & Evidence Lab (`frontend/`)**:
   - Dark telemetry workspace with filterable 32-case queue (`ArrowUp`/`ArrowDown` navigation), high-DPI HTML5 `<canvas>` multi-channel strip viewer (`10s/30s/60s` presets, zoom/pan, beat/pulse markers, synchronized crosshair, `NaN` gap shading), signature **Electrical vs. Mechanical Evidence Comparison** overlay, and live FastAPI verification toggle.
   - Light editorial **Evidence Lab** displaying frozen artifacts (`holdout_evaluation.json`, `phase2_dev_experiments.json`, `holdout_failure_analysis.json`), baseline comparisons, ECG-only vs. multisignal ablation, failure analysis with direct waveform navigation, and reproducibility provenance.

---

## 3. Known Weaknesses (Honest Assessment)

### Scientific Weaknesses
- **Holdout Sensitivity Below 99% Dev Target**: Locked holdout (`n = 375` `*l`) sensitivity was `97.16%` (`137/141`, `4` missed genuine alarms = `2.84` per `100` true alarms), vs. `100.0%` on nested dev CV.
- **Rare-Category Vulnerability (`Ventricular_Flutter_Fib`)**: Only `2` true VF cases existed in dev (`4` in holdout); holdout VF sensitivity was `50.0%` (`2/4` missed: `f543l`, `f545l`), where `PLETH` exhibited high-SQI rapid oscillations (`150–200 bpm`) alongside low ECG SQI (`0.17–0.35`).
- **`Tachycardia` False-Alarm Specificity**: Only `4` false Tachycardia examples existed in dev (`5` in holdout); holdout Tachycardia specificity was `0.0%` (`0/5`).
- **VT Tolerated Hemodynamics**: Missed VT `v815l` (`p = 0.3651` vs `0.3736`) preserved ABP pulse pressure despite wide QRS (`228 ms`); `v221l` (`p = 0.3219`) had a brief VT burst diluted in the 10s ECG median rate.
- **Patient-Level Clustering**: PhysioNet Challenge 2015 headers do not expose patient IDs within `*s` or `*l`; reported 95% CIs are episode-level without clustering adjustment.
- **Probability Calibration**: Random Forest (`Brier = 0.1434`) is less calibrated than HistGB (`C0` `Brier = 0.1230`).
- **Pre-Freeze Metadata Disclosure**: Milestone 1 audit (`dataset_audit_summary.json`) recorded aggregate `*l` counts and 2 header comment strings (`v101l`, `a103l`), while zero `*l` waveforms were inspected before freeze.

### Software Weaknesses
- **Missing Root `README.md`**: No root `README.md` was created; documentation is split across `EVALUATION_REPORT.md`, `MODEL_CARD.md`, `QA_REPORT.md`, and `EXTERNAL_REVIEW_SUMMARY.md`.
- **Static Demo Bundle vs. Arbitrary Waveforms**: Static frontend builds load 32 pre-exported JSON recordings in `frontend/public/data/cases/`; running live inference requires the local FastAPI backend (`uvicorn corcue.api:app --port 8000`).
- **Minor Library Deprecation Warnings**: `wfdb.rdrecord` (in `wfdb 5.17.0`) and `starlette.testclient` `httpx` warnings appear in test/CLI logs without functional impact.
- **No Production Container / Auth / Persistence**: Intentionally omitted per hackathon/research scope constraints.

### UX Weaknesses
- **Mobile (`390px`) Vertical Length**: Stacking the 3 panes cleanly eliminates horizontal overflow (`scrollW === innerW`) but requires vertical scrolling between queue, waveform canvas, and inspector.
- **Normalized Comparison Scale**: `EvidenceComparisonCanvas` normalizes `[p02, p98]` amplitudes so ECG (`mV`) and pulsatile (`mmHg`/`NU`) align visually; physical units require checking the strip view or inspector table.
- **Model Selector Asymmetry**: Dev cases (`*s`) allow toggling `Baseline 1` vs `Baseline 4`, whereas the 4 post-evaluation holdout demo cases (`*l`) display only the frozen `corcue-hybrid-rf-v1.2.0` output.

---

## 4. Deployment & Local Startup Commands

### Requirements
- **OS / Hardware**: Windows 10/11, Linux, or macOS; CPU-only (`>= 4` logical cores, `8–16 GB RAM`, zero GPU or external API keys).
- **Runtime**: Python `3.11.9` (`requirements.txt`), Node.js `>= 20` (`v24.21.0` used), npm `>= 10`.

### Setup & Local Startup (Windows PowerShell)
```powershell
# 1. Create Python environment and install pinned dependencies
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Install frontend dependencies and build
Set-Location frontend
npm ci
npm run build
Set-Location ..

# 3. Start FastAPI backend (Terminal 1)
.\.venv\Scripts\uvicorn.exe corcue.api:app --host 127.0.0.1 --port 8000

# 4. Start Vite frontend with /api/v1 proxy (Terminal 2)
Set-Location frontend
npm run dev -- --host 127.0.0.1 --port 5173
```
Open `http://127.0.0.1:5173/` in a modern browser.

---

## 5. Exact Reproduction Commands

### Offline Verification (No PhysioNet Download Required)
```powershell
# Run all 17 unit, leakage, policy, and FastAPI contract tests
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

# Re-verify development CV experiments & ablation from cached dev features
.\.venv\Scripts\python.exe scripts\run_phase2_experiments.py
```

### Full End-to-End Reproduction (Downloads 323 MiB PhysioNet Challenge 2015 Dataset)
```powershell
.\.venv\Scripts\python.exe scripts\parallel_download.py
# Extract data/raw/training.zip to data/raw/training/, then:
.\.venv\Scripts\python.exe scripts\audit_dataset.py
.\.venv\Scripts\python.exe scripts\freeze_protocol.py
.\.venv\Scripts\python.exe scripts\run_baselines.py --force-extract
.\.venv\Scripts\python.exe scripts\run_phase2_experiments.py
.\.venv\Scripts\python.exe scripts\freeze_final_model.py
.\.venv\Scripts\python.exe scripts\evaluate_holdout.py
.\.venv\Scripts\python.exe scripts\export_integration_artifacts.py
```

---

## 6. Submission Readiness Assessment
- **Ready for**: Independent scientific/code review, methodological audit, and hackathon prototype demonstration (`17/17` tests passing, `tsc && vite build` clean, `0` browser console/HTTP errors, complete frozen artifacts and screenshots).
- **Not ready for**: Clinical deployment, live patient monitoring, or autonomous alarm management.
