# DECISIONS.md — Architecture & Research Protocol Decisions

## D001 — Python 3.11 Isolated Environment
- **Date**: 2026-12-04
- **Context**: Both Python 3.11.9 and Python 3.14.5 are installed on Windows 10 (64-bit).
- **Decision**: Use `py -3.11 -m venv .venv` for `.venv` to ensure broad pre-built wheel compatibility for `wfdb`, `scipy`, `scikit-learn`, and `neurokit2`.

## D002 — Git Exclusion of Raw Data
- **Date**: 2026-12-04
- **Context**: PhysioNet Challenge 2015 raw waveform files must not be committed to Git.
- **Decision**: Add `data/raw/`, `*.dat`, `*.hea`, `*.mat`, `*.atr`, `.venv/`, etc. to `.gitignore`. Keep split manifests, SHA-256 checksums, and protocol JSON tracked.

## D003 — Population Split & Protocol Freeze
- **Date**: 2026-12-04
- **Context**: Audited all 750 PhysioNet Challenge 2015 public records (`375` short `*s` @ 300.0 s, `375` long `*l` @ 330.0 s; 0 mismatches against official `SHA256SUMS`). Official documentation confirms short and long subsets come from mutually exclusive patient populations, while `.hea` comments do not expose patient IDs within subsets.
- **Decision**: Freeze `dev_short_manifest.csv` (`375` `*s` records) as the sole development split and lock `holdout_long_manifest.csv` (`375` `*l` records) in `protocol.json`. Held-out data is never used for feature, hyperparameter, threshold, or model selection.

## D004 — Pre-Alarm Boundary & Explicit Missingness
- **Date**: 2026-12-04
- **Context**: Long records include 30s post-alarm waveform data; 112/750 records (56 in dev) contain `NaN` segments or missing channels (`ABP` absent in 211/375 dev, `PLETH` absent in 57/375 dev).
- **Decision**: `corcue/signals.py` slices immediately at `[:min(round(300.0 * fs), sig_len)]` at load time, never inspects `rec.comments`, represents missing channels explicitly as `None`/`False`, and propagates missingness to ML models via `NaN` + `SimpleImputer(..., add_indicator=True)`.

## D005 — Multi-Window (10s / 30s / 60s) Alarm-Centered Extraction
- **Date**: 2026-12-04
- **Context**: Challenge 2015 alarms occur within `[290, 300]s` (ANSI/AAMI EC13 10s onset window); 5-minute averages dilute transient arrhythmias (e.g., 4s asystole/VF or 5-beat VT/bradycardia).
- **Decision**: Extract trailing 10s, 30s, and 60s features (rates, deltas, sliding 5-beat/17-beat HRs, max pause, template-correlation SQI, ABP pulse pressure ratio, VF 3–9 Hz spectral ratio) and enforce the safety guard that cross-signal rate disagreement alone never triggers `Discordant evidence — manual review`.

## D006 — Nested-CV Threshold Calibration (Development-Only)
- **Date**: 2026-12-04
- **Context**: Clinical safety prioritizes retaining genuine critical alarms (target >= 99% genuine-alarm retention) while identifying discordant false alarms for manual review.
- **Decision**: Calibrate decision thresholds strictly inside inner CV folds (`nested_cv_threshold_eval`) on development data only, preventing even within-dev threshold leakage.

## D007 — Inference Contract Without Premature UI
- **Date**: 2026-12-04
- **Context**: Milestone 1 stops prior to frontend implementation.
- **Decision**: Specify typed request/response contract in `corcue/contract.py` and `docs/INFERENCE_CONTRACT.md` enforcing the 3 permitted output states and non-suppression safety notice.

## D008 — Phase 2 Model Freeze (`corcue-hybrid-rf-v1.2.0`) & Locked Holdout Evaluation
- **Date**: 2026-12-04
- **Context**: Refined `v1.2.0` features (boundary-spanning 15s Asystole pauses, dual-lead agreement, QRS width/morphology shift, HF spike ratio, 4s transient pulsatile collapse) outperformed `C0` across all dev CV candidates, and controlled ECG-only vs multisignal ablation confirmed substantial gains from independent pulsatile signals.
- **Decision**: Selected and froze `C3b` (`corcue-hybrid-rf-v1.2.0`, nested-CV median threshold `0.3736`) with quality gating (`corcue/policy.py`) at Git commit `a678f73eced3e3576814737e65574881daf271d5` prior to executing a single untouched evaluation on `holdout_long_manifest.csv` (`375` `*l` records truncated to `300.0 s`). No retraining or threshold adjustment occurred post-evaluation.

## D009 — Phase 4 Independent Review Corrections (Post-Freeze Non-Scientific Engineering & UX Fixes)
- **Date**: 2026-12-04
- **Context**: External review verified frozen metrics and hashes while identifying live API 60s vs 300s input parity mismatch, single-lead overwrite in `ChannelAssessment`, `"calibrated probability"` phrasing on an uncalibrated RF score, missing async abort/validation guards, and UTF-16LE BOM in `requirements.txt`.
- **Decision**: Implemented `POST /api/v1/verify-recorded-case` (manifest-validated 75,000-sample parity), strict `POST /api/v1/verify-alarm` validation, true per-channel `compute_per_channel_assessments` in `corcue/display_metrics.py`, `AbortController` + explicit `corcue_hybrid_rf_v1_2_0` keys in React, editorial Evidence Lab hierarchy, UTF-8 `requirements.txt` + `requirements-pinned.txt`, and root `README.md`, strictly without modifying any frozen model weight, training feature (`corcue/signals.py`), threshold (`0.3736`), or locked evaluation results.

## Decision: White Healthcare SaaS Frontend Redesign (Pre-Submission UI Gate)
- **Context**: Live inspection found dark terminal waveform canvases and outdated editorial styling undermined clinical product credibility before final submission.
- **Decision**: Converted the entire frontend—navigation bar, Hero (`Beyond the alarm. Understand the evidence.`), 4-stage Guided Demo stepper, Investigation Workspace, Evidence Lab charts, and all canvas waveform plots—to a 100% pure white clinical design system (`#FFFFFF` canvases, `#EEF2F6` grids, `#155EEF`/`#087F8C`/`#7F56D9` traces, sans-serif typography, `>=12px` chart labels, 8-pt spacing) with zero alterations to `corcue/`, `models/final_corcue_v1/`, `protocol.json`, or frozen evaluation outputs, while keeping `335cc94` and `956022f` intact as git checkpoints.
