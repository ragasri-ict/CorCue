# QA_REPORT.md — Corcue Phase 3 Verification & Visual Refinement Report

**Date**: 2026-12-04  
**Frozen Model Audited**: `corcue-hybrid-rf-v1.2.0` (`threshold = 0.3736`, pipeline SHA-256 `e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc`)

---

## 1. Visual Inspection & Refinement Passes

Real headless Google Chrome screenshots were captured and inspected across 4 viewports (`1440x900`, `1366x768`, `1920x1080`, `390x844` mobile) for both **Investigation Workspace** and **Evidence Lab** (`frontend/scripts/browser_qa.py`).

### Baseline Defects Found & Fixed in Pass 1
1. **Mobile `390x844` layout collapse**: The 3-column desktop grid crushed the center waveform viewer to `0px` width and wrapped the safety strip into 12 narrow lines. **Fixed** with `@media (max-width: 900px)` vertical stacking, compact mobile header, and `min-height: 430px` waveform container (`scrollW: 390 === innerW: 390`).
2. **Browser 404 console error**: Missing `/favicon.ico` caused a `404` console error on initial load. **Fixed** by adding an inline SVG telemetry favicon in `frontend/index.html` (`0` console errors, `0` failed requests).
3. **Evidence Lab flex title spacing**: Inline `<code>` tags inside `.lab-card-title` became separate flex children under `justify-content: space-between`, spreading text apart. **Fixed** by wrapping title text in a single `<span>`.
4. **Beat/pulse marker density**: Large white triangles packed into a bar at high heart rates (`> 130 bpm`). **Fixed** with slim trace-tinted ticks (`2px` cap + `1.1px` stem at `0.78` alpha).
5. **Missing Signature Experience & Failure Navigation**: Added `EvidenceComparisonCanvas.tsx` (synchronized Electrical vs. Mechanical comparison view) and clickable navigation buttons in Evidence Lab Failure Analysis (`Inspect v221l waveform ->`).
6. **Live API Replay vs. Cached Replay**: Added `/api/v1` proxy in `frontend/vite.config.ts` and `"Verify Live API"` action in `EvidenceInspector.tsx` with explicit `"CACHED REPLAY"` / `"LIVE FASTAPI"` provenance indicator and error handling.

### Pass 1 Defects Found & Fixed in Pass 2
1. **Case header multi-line wrapping**: Long split label `demo_selected (A_corroborating_genuine_alarm)` wrapped the case header and cursor readout onto two lines. **Fixed** with concise `Selected Demo Case` / `Recorded Dev Case` label and `white-space: nowrap` constraints.
2. **Wrapped right-edge labels**: `10S / 30S / 60S` in Evidence Inspector and `DEVELOPMENT CROSS-VALIDATION (*S)` in Evidence Lab wrapped to 2 lines. **Fixed** with `white-space: nowrap; flex-shrink: 0`.
3. **Signature Comparison canvas annotations**: Added explicit `EC13 ONSET [290–300s]` and `ALARM 300.0s` canvas labels directly on the comparison plot.
4. **Reproducibility command spacing typo**: Removed stray space in `.\.venv\Scripts\python.exe` inside `EvidenceLab.tsx`.

---

## 2. Functional & Integration QA Results

| Check | Result | Verified Evidence |
|---|---|---|
| Viewport Overflow (`1440x900`, `1366x768`, `1920x1080`, `390x844` WS & Lab) | **PASS** | `scrollWidth === innerWidth` across all 5 checks |
| Browser Console / Page / HTTP Errors | **PASS** | `console_errors: []`, `page_errors: []`, `failed_requests: []` |
| Live FastAPI Verification (`POST /api/v1/verify-alarm` on `v579l`) | **PASS** | `LIVE FASTAPI` indicator active, `Corroborating evidence`, `0.835` (`200 OK`) |
| Synchronized Waveform Crosshair | **PASS** | Cursor readout `291.60s` + per-channel live physical values |
| Signature Evidence Comparison View | **PASS** | `EvidenceComparisonCanvas` rendered aligned ECG (`II`) vs `ABP` with rate agreement |
| Queue Filters, Empty State & Keyboard Navigation | **PASS** | Empty filter state visible; `ArrowDown` stepped cleanly to `v221l` |
| Failure Analysis Case Navigation | **PASS** | `Inspect v221l waveform` switched to Workspace and loaded `v221l` |
| Python Unit, Leakage, Policy & FastAPI Test Suite | **PASS** | `17 / 17` tests passed in `1.362 s` |
| TypeScript & Vite Production Build | **PASS** | `tsc && vite build` passed in `2.12 s` |

---

## 3. Data & Research Integrity Verification
- **Independent Holdout Recomputation**: Recomputed confusion matrix directly from `reports/holdout_predictions.csv`: `TP=137, FP=116, TN=118, FN=4, Sensitivity=0.9716, Specificity=0.5043, Challenge Score=0.6522` — identical to `reports/holdout_evaluation.json` and displayed in Evidence Lab.
- **Abstentions in Primary Denominator**: Confirmed `12 / 375` abstentions (`3.20%`) remain in the primary `375`-episode denominator (`TP=137, FP=116, TN=118, FN=4`), while selective covered-only metrics (`n=363`, `12` excluded) are reported separately.
- **Pre-Freeze Holdout Inspection Disclosure**: Zero `*l` waveforms were plotted or inspected prior to model freeze (all 24 Milestone 1 audit plots were `*s` dev records). Aggregate `*l` label counts and 2 header strings (`v101l`, `a103l`) appeared in `reports/dataset_audit_summary.json` during Milestone 1 file verification. The 4 holdout demonstration waveforms (`v579l`, `v179l`, `a185l`, `v221l`) were exported **strictly after** locked holdout evaluation and model freeze.
- **PhysioNet Attribution**: All waveforms originate from PhysioNet/CinC Challenge 2015 v1.0.0 (`10.13026/c9fg-a467`, ODC-By v1.0) and are excluded from Git raw-file tracking via `.gitignore`.

---

## 4. Final Screenshot Artifacts (`reports/screenshots/`)
- `reports/screenshots/final_workspace_1440x900.png`
- `reports/screenshots/final_workspace_1366x768.png`
- `reports/screenshots/final_workspace_1920x1080.png`
- `reports/screenshots/final_workspace_mobile_390x844.png`
- `reports/screenshots/final_evidence_comparison.png`
- `reports/screenshots/final_uncertain_case_a185l.png`
- `reports/screenshots/final_evidence_lab_top.png`
- `reports/screenshots/final_evidence_lab_ablation.png`
- `reports/screenshots/final_evidence_lab_failure.png`
- `reports/screenshots/final_evidence_lab_failure_and_repro.png`
- `reports/screenshots/final_evidence_lab_mobile.png`
