# INDEPENDENT_REVIEW_FIXES.md — Phase 4 Verification & Remediation Report

**Scope Constraint Enforced:** Zero modifications were made to the frozen model (`corcue-hybrid-rf-v1.2.0`), trained weights (`models/final_corcue_v1/model_pipeline.joblib`), decision threshold (`0.3736`), feature extractor (`corcue/signals.py`), population splits (`data/manifests/*`), `protocol.json`, or frozen original evaluation outputs (`reports/holdout_evaluation.json`, `reports/holdout_predictions.csv`, `reports/phase2_dev_experiments.json`).

---

## Summary Matrix

| Priority | Finding | Status | Primary Modified / Added Files |
|---|---|---|---|
| **P0-1** | Live API 60s (`15,000`) vs Evaluated 300s (`75,000`) Parity Mismatch | Resolved | `corcue/api.py`, `frontend/src/App.tsx`, `frontend/src/components/workspace/EvidenceInspector.tsx`, `frontend/src/types/contract.ts` |
| **P0-2** | `ChannelAssessment` Multi-Lead ECG Overwrite | Resolved | `corcue/display_metrics.py`, `corcue/api.py`, `frontend/scripts/export_workspace_data.py`, `frontend/scripts/export_demo_cases.py`, `frontend/src/components/workspace/EvidenceComparisonCanvas.tsx` |
| **P0-3** | `"Calibrated probability"` Terminology on Uncalibrated RF Score | Resolved | `corcue/policy.py`, `frontend/src/components/workspace/EvidenceInspector.tsx`, `frontend/src/components/evidence/EvidenceLab.tsx`, `MODEL_CARD.md`, `EVALUATION_REPORT.md` |
| **P0-4** | Fast Async Case Switching Stale Overwrite Risk | Resolved | `frontend/src/App.tsx` |
| **P0-5** | Explicit Model Identifier Naming (`corcue_hybrid_rf_v1_2_0`) & Scope Labeling | Resolved | `frontend/src/types/contract.ts`, `frontend/scripts/export_workspace_data.py`, `frontend/scripts/export_demo_cases.py`, `frontend/src/App.tsx`, `frontend/src/components/workspace/CaseQueue.tsx`, `frontend/src/components/workspace/EvidenceInspector.tsx` |
| **P0-6** | Permissive `/api/v1/verify-alarm` Input Validation & Unbounded Body Size | Resolved | `corcue/api.py` |
| **P0-7** | Comparator Parity Audit Between `C0` (`v1.1.0`) and `v1.2.0` | Verified & Documented | `EVALUATION_REPORT.md`, `tests/test_phase4_fixes.py` |
| **P0-8** | Semantic Separation of Safety Notices, Evidence Quality, Model Score & Historical Labels | Resolved | `frontend/src/components/workspace/EvidenceInspector.tsx`, `frontend/src/styles/global.css` |
| **P1** | Typography Hierarchy, 4-Case Journey Bar, Findings-First Evidence Lab & Custom Emblem | Resolved | `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`, `frontend/src/components/ui/CorcueLogo.tsx`, `frontend/index.html`, `frontend/src/components/workspace/CaseQueue.tsx`, `frontend/src/components/workspace/WaveformViewer.tsx`, `frontend/src/components/evidence/EvidenceLab.tsx` |
| **P2** | Repository Documentation, Portable UTF-8 Requirements, License Separation & Local Launcher | Resolved | `README.md`, `requirements.txt`, `requirements-pinned.txt`, `scripts/start_local.py`, `start_corcue.ps1` |
| **P3** | End-to-End Regression Suite & Frozen Artifact Integrity Re-Verification | Verified | `tests/test_phase4_fixes.py`, `tests/test_phase2.py`, `frontend/scripts/browser_qa.py`, `reports/screenshots/final_qa_summary.json` |

---

## Detailed Defect-by-Defect Engineering Log

### P0-1. Live API Full-Record Parity (`75,000` Samples vs `15,000` UI Window)
- **Root Cause:** Previously, clicking live verification sent only the exported `60s` (`15,000`-sample) waveform snippet from `CaseDetail.channels` to `/api/v1/verify-alarm`, silently scoring a truncated `60s` recording rather than the `300s` (`75,000`-sample) input used in frozen holdout evaluation.
- **Correction:**
  - Added read-only manifest-validated endpoint `POST /api/v1/verify-recorded-case` in `corcue/api.py` that validates `record_id` against `^[abftv]\d+[sl]$`, verifies existence in `dev_short_manifest.csv` / `holdout_long_manifest.csv` (`404` otherwise, `503` if `data/raw/training` is absent), loads the full `[0, 300.0)s` slice (`75,000` samples @ `250.0 Hz`), and runs the unchanged frozen pipeline.
  - Updated `App.tsx` and `EvidenceInspector.tsx` to call `/api/v1/verify-recorded-case` and explicitly separate **Displayed waveform window (`[240.0, 300.0]s` · 15,000 samples)** from **Inference input evaluated (`75,000` samples · 300.0s)** and **Active source (`Cached Replay` vs `Live API (300s)`)**.
- **Regression Test:** `test_verify_recorded_case_75k_parity_with_holdout_predictions` in `tests/test_phase4_fixes.py` verifies exact match with `reports/holdout_predictions.csv` across `v579l`, `v179l`, `a185l`, `v221l` with `samples_used == 75000`; Playwright `final_qa_summary.json` verifies live `"Live API (300s)"` + `"75,000 samples"` rendering in browser.
- **Remaining Limitation:** Live full-record inference requires local `data/raw/training/` PhysioNet files (`raw_physionet_dir_available: true`); hosts without raw WFDB data operate cleanly in cached precomputed replay mode.

### P0-2. True Per-Channel ECG Measurements (`ChannelAssessment` & Lead Comparison)
- **Root Cause:** Previously, multi-lead ECG channel entries shared overall `best_ecg_*` metrics rather than computing independent per-channel quality, heart rate, and 10s max pause.
- **Correction:** Created `corcue/display_metrics.py` (`compute_per_channel_assessments`) leveraging internal primitive `_analyze_channel_multiwindow` from `corcue/signals.py` without modifying any ML feature in `signals.py`. Wired it into `corcue/api.py`, `frontend/scripts/export_workspace_data.py`, and `frontend/scripts/export_demo_cases.py`, and re-exported all `32` frontend JSON cases. Added interactive ECG lead (`II` vs `V`) and pulsatile (`ABP` vs `PLETH`) selectors in `EvidenceComparisonCanvas.tsx`.
- **Regression Test:** `test_true_per_channel_ecg_assessments_not_collapsed` in `tests/test_phase4_fixes.py` proves clean Lead `II` (`sqi_10s > 0.5`, valid HR) and flatlined Lead `V` (`sqi_10s == 0.0`, `flatline_frac_10s == 1.0`, `rate_10s_bpm is None`) are reported independently; Playwright `comparison_ecg_leads: ["II", "V"]` + screenshots verify `v579l` displays `II: 138 bpm` vs `V: 134 bpm`.
- **Remaining Limitation:** The frozen ML classifier itself still consumes aggregated best-ECG and cross-lead difference features (`corcue/signals.py` untouched).

### P0-3. Uncalibrated Score Terminology
- **Root Cause:** Decision rationale strings read `"Calibrated model corroboration probability: ..."` even though Random Forest outputs (`Brier = 0.1434`) with `{0: 1.0, 1: 3.0}` class weighting are uncalibrated operating scores.
- **Correction:** Updated `corcue/policy.py`, exported all `32` case artifacts, `EvidenceInspector.tsx`, `EvidenceLab.tsx`, `MODEL_CARD.md`, and `EVALUATION_REPORT.md` to label outputs explicitly as **`Uncalibrated RF model score`** (`dev-CV operating threshold 0.3736`).
- **Regression Test:** `test_uncalibrated_language_and_explicit_model_id_in_exports` verifies zero occurrences of `"Calibrated model corroboration probability"` across `corcue/policy.py` and all `32` exported case JSONs.
- **Remaining Limitation:** Only prose labels changed; `corroboration_score` numeric values and the frozen Brier score (`0.1434`) remain unchanged per freeze constraints.

### P0-4. Async Switching Race & State Isolation
- **Root Cause:** Rapidly switching cases could let an earlier fetch resolve late and overwrite newer case state or stale live API state.
- **Correction:** `App.tsx` now clears `caseData`, `liveResponse`, and `liveError` immediately upon `selectedId` change, uses per-effect and per-live-request `AbortController`s, and ignores responses whose `record_id` mismatches active selection.
- **Regression Test:** `rapid_switch_final_record: "v221l"` and `rapid_switch_v221l_score_ok: true` (`0.322`) verified in Playwright QA after rapid multi-pill clicking (`v179l -> a185l -> v221l`).

### P0-5 & P0-8. Explicit Model Naming, Replay Scope, and Clinical Safety Hierarchy
- **Root Cause:** Ambiguous `"final"` keys in exported JSONs, `"Recorded Dev Case"` badge appearing on holdout demo cases, and crowded inspector blocks.
- **Correction:** Replaced `"final"` with explicit `corcue_hybrid_rf_v1_2_0` across `contract.ts`, `App.tsx`, exporters, and all `32` JSONs; tagged `dev` replays `"In-sample development replay (not held-out validation)"` vs holdout `"Locked holdout example"`; fixed `WaveformViewer.tsx` (`"Locked Holdout Demo"`) and `CaseQueue.tsx` (`"Demo"` pill spacing); restructured `EvidenceInspector.tsx` into distinct Original Monitor Alarm, Model Classification, Per-Channel Quality & Rates, Measured Observations, Input & Replay Provenance, and Historical Ground Truth Disclosure sections.
- **Regression Test:** `test_uncalibrated_language_and_explicit_model_id_in_exports` + visual inspection of `final_workspace_1440x900.png`.

### P0-6. Strict API Validation & Request Size Limits
- **Root Cause:** `/api/v1/verify-alarm` accepted short windows, arbitrary channels, and large unbounded payloads.
- **Correction:** Added `14 MiB` Content-Length middleware (`413`) and strict schema/content validation in `corcue/api.py` enforcing `250.0 Hz`, `alarm_trigger_offset_sec == 300.0`, `75,000 <= len(samples) <= 85,000`, allowed WFDB channel names without duplicates, physical unit checks (`mV`, `mmHg`, `NU`), and at least one ECG + one pulsatile channel (`422`). Updated `tests/test_phase2.py` contract test duration from `60.0s` to `300.0s` to match strict pre-alarm parity.
- **Regression Test:** `test_verify_alarm_strict_input_validation`, `test_verify_recorded_case_validation_and_traversal_blocked`, and `test_fastapi_health_and_verify_contract` all pass.

### P0-7. Comparator Validity (`C0 v1.1.0` vs `v1.2.0`)
- **Correction:** Ran exact numeric diff between `models/candidates/c0_baseline/dev_short_features_1.1.0.csv` and `data/cache/dev_short_features_1.2.0.csv` (`69` numeric columns aligned by `record_id`, `0` differences at `atol=1e-12`) and documented it in `EVALUATION_REPORT.md` + automated in `test_c0_v11_vs_v12_shared_feature_parity`.

### P1. Visual Design, Typography, 4-Case Journey, Evidence Lab Hierarchy & Branding
- Updated `tokens.css` & `global.css` (`13.5px` base body, `--ws-text-secondary: #b2bfce`, softer borders, reduced uppercase micro-labels), added `.demo-journey-box` linking `v579l`, `v179l`, `a185l`, and `v221l`, created custom dual-rail emblem (`CorcueLogo.tsx` + inline SVG favicon in `index.html`), and refactored `EvidenceLab.tsx` to lead with principal held-out metrics (`50.43%`, `97.16%`, `4 / 141`, `12 / 375`), horizontal comparison SVG bar chart, and side-by-side safety/scientific limitations.

### P2. Repository Documentation, Portable UTF-8 Dependencies & Launcher
- Replaced UTF-16LE BOM `requirements.txt` with portable UTF-8 `requirements.txt` and preserved exact `.venv` freeze in UTF-8 `requirements-pinned.txt` (verified via `test_requirements_utf8_no_bom`).
- Created root [README.md](file:///c:/Users/Lenovo/Projects/CorCue/README.md) separating PhysioNet ODC-By v1.0 waveform attribution from the proposed MIT/Apache-2.0 source license pending owner confirmation.
- Created cross-platform launcher [scripts/start_local.py](file:///c:/Users/Lenovo/Projects/CorCue/scripts/start_local.py) and [start_corcue.ps1](file:///c:/Users/Lenovo/Projects/CorCue/start_corcue.ps1).

---

## Final Verification Ledger

1. **Python Unit & Phase 4 Regression Suite (`.\.venv\Scripts\python.exe -m unittest discover -s tests -v`):** **`24 / 24` PASSED** (0 failures, 0 errors, 0 skipped locally).
2. **Frontend Production Build (`cd frontend; npm run build`):** **`0` TypeScript/Vite errors** (`dist/assets/index-B3ZdXl_c.js` built in `1.64s`).
3. **Browser Functional & Visual QA (`frontend/scripts/browser_qa.py --stage final`):** **PASSED (exit `0`)** — `0` console errors, `0` page errors, `0` failed requests, `0 px` horizontal overflow across `1440x900`, `1366x768`, `1920x1080`, `390x844` workspace & Evidence Lab mobile, verified full 75k live API parity, rapid case switching (`v221l` `0.322`), multi-lead selector (`II`, `V`), and offline static fallback notice.
4. **Frozen Artifact Integrity:** Confirmed exact SHA-256 match for `model_pipeline.joblib` (`e8f0edaabe0ecf02...`), `protocol.json` (`0289d6b0112319b6...`), `dev_short_manifest.csv`, `holdout_long_manifest.csv`, and recomputed holdout confusion matrix (`TP=137, FP=116, TN=118, FN=4`).
