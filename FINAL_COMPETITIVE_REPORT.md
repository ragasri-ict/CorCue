# CorCue — Final Competitive Report (`pre-sprint-checkpoint` -> Sprint Verification)

> **Preserved Frozen Core Guarantee:** Throughout this competitiveness sprint, `corcue-hybrid-rf-v1.2.0` (`pipeline_sha256: e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc`), operating threshold `0.3736`, `corcue/signals.py`, `corcue/policy.py`, `protocol.json`, `data/manifests/*`, `reports/holdout_*`, and `reports/phase2_dev_experiments.json` were **never modified or re-tuned**. Baseline checkpoint tag: `pre-sprint-checkpoint` (`a46019e`).
>
> **Safety & Status Disclosure:** CorCue is a **non-diagnostic, retrospectively evaluated research prototype** — not a clinically validated medical device. It never suppresses, mutes, dismisses, or delays bedside ICU alarms, and uncalibrated RF operating scores (`Brier = 0.1434` on Challenge 2015 holdout, `0.2128` on VTaC external) do not represent calibrated clinical risk probabilities.

---

## Executive Snapshot of Principal Preserved & New Empirical Metrics

| Benchmark / Check | Scope & Design | Sensitivity | Specificity | Score / AUROC | Abstention / Notes |
|---|---|---:|---:|---|---|
| **Frozen Challenge 2015 Holdout (`*l`)** | `n=375` (`141` True / `234` False, `<=300s`) | **`97.16%`** (`137/141`, `FN=4`) | **`50.43%`** (`118/234`) | `0.6522` / `0.9260` | `3.20%` (`12/375`), `Brier = 0.1434`; **missed 99% dev retention target** |
| **Ch. 2015 Official Sample (Python Adapt.)** | `[284, 300)s`, `n=375` `*l` (comparator) | `72.34%` (`102/141`, `FN=39`) | `49.15%` (`115/234`) | `0.4087` / — | Dev `*s`: `75.16%` sens / `50.00%` spec / `0.4288` score |
| **Untouched External VTaC v1.1 Test (`*`)** | `482` VT events, `226` US ICU patients, 3 hospitals | **`94.89%`** (`130/137`, `FN=7`) | **`35.36%`** (`122/345`) | `0.4941` / `0.7670` | `9.96%` (`48/482`), patient-clustered 95% CIs (`2,000` boot); `Brier = 0.2128` |
| **Clean-Env Reproduction (`python 3.11.9`)** | Fresh `.venv_clean` from `requirements.txt` | **`97.16%`** exact | **`50.43%`** exact | **`0.6522`** exact | `375/375` identical predictions (`max_abs_score_diff = 0.0`, `198.3s`) |

---

## Workstream-by-Workstream Audit (A through I)

### Workstream A — External Multi-Hospital Clinical Transfer Validation (PhysioNet VTaC v1.1)
- **Implemented:** Created deterministic predeclared schema ([`external_protocol.json`](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/external_protocol.json)), resumable SHA-256 downloader ([`download_vtac_test.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/download_vtac_test.py)), manifest ([`vtac_manifest.csv`](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/vtac_manifest.csv)), and zero-tuning external inference runner ([`run_vtac_eval.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_vtac_eval.py)) with patient-record-clustered bootstrap 95% confidence intervals (`2,000` replicates across `226` patient clusters). Raw VTaC downloads (`data/external_vtac/raw_test/`, `meta/`, `sample_test/`) are excluded cleanly via [`.gitignore`](file:///c:/Users/Lenovo/Projects/CorCue/.gitignore).
- **Experiment Executed:** Downloaded official VTaC v1.1 `test` split (`964/964` WFDB `.hea`/`.dat` files verified against PhysioNet `SHA256SUMS.txt`, `0` failures) and ran unchanged `corcue-hybrid-rf-v1.2.0` (`tau = 0.3736`, `[0, 300.0)s`, `75,000` samples @ `250 Hz`, predeclared 2-lead ECG priority `II, V, V1, ...`) across all `482` VT alarms (`137` True, `345` False; `226` unique patient records).
- **Verified Result:** `482/482` episodes loaded and processed (`0` failures): **`TP = 130, FP = 223, TN = 122, FN = 7`** — Sensitivity **`94.89%`** (clustered 95% CI `90.97%–98.28%`), Specificity **`35.36%`** (`29.29%–41.64%`), PPV `36.83%` (`29.27%–44.67%`), NPV `94.57%` (`90.37%–98.29%`), AUROC **`0.7670`** (`0.7105–0.8235`), Challenge Score `0.4941` (`0.4345–0.5528`), Uncalibrated Brier `0.2128`, Abstention `9.96%` (`48/482`, `5.89%–14.60%`). Subgroup split: with ABP (`n=183`) Sens `90.20%`, Spec `57.58%`, FN `5`; without ABP (`n=299`) Sens `97.67%`, Spec `21.60%`, FN `2`.
- **Failed / Incomplete:** None (`482/482` completed cleanly).
- **Evidence Path:** [`reports/external_results.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_results.json), [`reports/external_predictions.csv`](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_predictions.csv), [`reports/external_validation_report.md`](file:///c:/Users/Lenovo/Projects/CorCue/reports/external_validation_report.md), [`data/external_vtac/vtac_manifest.csv`](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/vtac_manifest.csv).
- **Remaining Limitation:** Significant cross-hospital/vendor domain shift vs Challenge 2015 Holdout VT (`n=172`: `95.45%` sens, `49.22%` spec, `0.8594` AUROC, `2.33%` abstention); single alarm class only (`Ventricular_Tachycardia`); frozen threshold `0.3736` and RF scores are not recalibrated for VTaC's higher false-VT prevalence (`71.58%`) or `4/7/12`-lead monitor differences without ABP.

### Workstream B — Official Challenge 2015 Adapted Comparator Baseline
- **Implemented:** Faithful Python adaptation ([`run_baselines_extended.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_baselines_extended.py)) of the official PhysioNet/CinC Challenge 2015 sample entry (`challenge.m` v0.5 by Li & Silva, GNU GPL v3.0), documented transparently in [`docs/BASELINES_METHODOLOGY.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/BASELINES_METHODOLOGY.md).
- **Experiment Executed:** Evaluated strictly inside `[284.0, 300.0)s` (trailing `16s`) separately on Dev `*s` (`n=375`) and Locked Holdout `*l` (`n=375`).
- **Verified Result:** Dev `*s`: `TP=115, FP=111, TN=111, FN=38`, Sens `75.16%`, Spec `50.00%`, Score `0.4288`. Locked Holdout `*l`: **`TP=102, FP=119, TN=115, FN=39`**, Sens **`72.34%`**, Spec **`49.15%`**, Score **`0.4087`** (vs CorCue `0.6522` with `4` FNs vs `39` FNs).
- **Failed / Incomplete:** None; original MATLAB/WFDB C `wabp`/`jSQI` binaries were not invoked (documented explicitly as Python 250 Hz SciPy/beat-template SQL adaptation).
- **Evidence Path:** [`reports/baselines_comparison.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/baselines_comparison.json), [`scripts/run_baselines_extended.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_baselines_extended.py), [`docs/BASELINES_METHODOLOGY.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/BASELINES_METHODOLOGY.md).
- **Remaining Limitation:** Not benchmarked against unpublished Challenge 2015 hidden-test leaderboard entries; adaptation uses native `250 Hz` and CorCue template SQI rather than original `125 Hz` MATLAB C binaries.

### Workstream C — Clinical Safety & Failure Atlas
- **Implemented:** Deep post-hoc clinical & waveform failure atlas builder ([`build_failure_atlas.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/build_failure_atlas.py)) auditing all `4` held-out missed genuine alarms (`f543l`, `f545l`, `v221l`, `v815l`) and the `5/5` (`0.0%` specificity) retained false Tachycardia subset (anchored on `t383l`), and exporting `4` new interactive cases into `frontend/public/data/cases/` (expanding the static library from `32` to `36` cases).
- **Experiment Executed:** Generated full per-episode telemetry breakdowns and rebuilt `cases_index.json` (`36` cases).
- **Verified Result:** All `4` FN episodes (`f543l` RF `0.303`, `f545l` RF `0.349`, `v221l` RF `0.322`, `v815l` RF `0.365`) plus false Tachycardia example `t383l` load cleanly in static & live UI and are inspected directly from §3 Failure Atlas via `Inspect waveform ->`.
- **Failed / Incomplete:** None.
- **Evidence Path:** [`reports/failure_atlas.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/failure_atlas.json), [`scripts/build_failure_atlas.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/build_failure_atlas.py), [`frontend/public/data/cases_index.json`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/data/cases_index.json).
- **Remaining Limitation:** Shows retrospective root causes (only `2` true VF cases and `4` false Tachycardia cases in development `*s`); no post-freeze rule patches were introduced in `corcue/policy.py` to preserve frozen integrity.

### Workstream D — Synthetic Signal Resilience Stress Benchmark
- **Implemented:** Non-destructive in-memory signal corruption evaluator ([`run_resilience_stress.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_resilience_stress.py)) and paired Original-vs-Corrupted HTML5 Canvas comparison renderer ([`ResilienceSignalCanvas.tsx`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/evidence/ResilienceSignalCanvas.tsx)).
- **Experiment Executed:** Stress-tested unchanged `corcue-hybrid-rf-v1.2.0` (`tau = 0.3736`) over all `375` locked holdout `*l` pre-alarm recordings across `9` conditions (`312.46s` runtime; raw WFDB files untouched).
- **Verified Result:**
  - `clean`: Sens `97.16%`, Spec `50.43%`, Score `0.6522`, `FN=4`, `Abst=12` (`3.2%`), `HighConfErr=10`
  - `all_pulsatile_removed`, `pulsatile_flatline_onset_10s`, `nan_burst_dropout_20pct_15s`: `Abst = 375/375` (`100%`), Sens `100.0%`, `FN = 0` (`policy.py` quality gate intercepts `34` / `30` raw RF high-confidence errors on missing/flatlined pulse).
  - **Negative Safety Finding (`ecg_gaussian_noise_30s`, `0.35 mV`, `[270, 300)s`):** Sensitivity dropped **`97.16% -> 81.56%`** (`FN = 26`, `93` flipped decisions, only `12` abstentions) because clean pulsatile signals satisfied single-modality sufficiency despite severe ECG artifact.
- **Failed / Incomplete:** None.
- **Evidence Path:** [`reports/signal_resilience.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/signal_resilience.json), [`frontend/public/data/resilience_cases.json`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/data/resilience_cases.json), [`scripts/run_resilience_stress.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_resilience_stress.py).
- **Remaining Limitation:** Synthetic stationary/white-noise perturbations in memory rather than prospective bedside lead-detachment telemetry recordings; exposes that single-modality pulsatile sufficiency alone does not trigger abstention when ECG collapses under `0.35 mV` noise.

### Workstream E — Product Features, CPU Inference Profile & Engineering Quality
- **Implemented:** Printable/saveable **Evidence Passport** modal ([`EvidencePassportModal.tsx`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/workspace/EvidencePassportModal.tsx)), client-side **De-identified Local JSON Schema Validator** modal ([`CustomUploadModal.tsx`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/workspace/CustomUploadModal.tsx)), §1–§6 Editorial Monograph [`EvidenceLab.tsx`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/evidence/EvidenceLab.tsx), synced integration generator ([`export_integration_artifacts.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/export_integration_artifacts.py)), and CPU latency profiler ([`benchmark_latency.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/benchmark_latency.py)).
- **Experiment Executed:** Timed sequential single-episode CPU inference over all `n = 375` locked holdout `*l` recordings (`3` warmup records excluded) on local hardware (Windows 10, 4 logical CPUs, Python `3.11.9`); verified TypeScript strict build (`tsc && vite build`), full-stack Playwright UI checks (`browser_qa.py --stage final`), and static Vercel demo (`verify_static_demo.py`).
- **Verified Result:** Single-episode end-to-end latency: **median `281.09 ms`**, mean `313.58 ms`, **p95 `513.93 ms`** (`record_loading` median `16.15 ms`, `feature_extraction` `157.74 ms`, `model_and_policy_inference` `104.16 ms`). Static dist verified `36/36` cases, disabled live API button, Evidence Passport modal, and zero console/page/HTTP errors.
- **Failed / Incomplete:** None. Note: the browser JSON modal parses and checks waveform contract conformance (`250 Hz`, channel names/units, sample counts) locally in-browser and displays trace statistics without executing ML weights client-side (documented explicitly in the modal).
- **Evidence Path:** [`reports/cpu_latency_profile.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/cpu_latency_profile.json), [`frontend/src/components/workspace/EvidencePassportModal.tsx`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/workspace/EvidencePassportModal.tsx), [`frontend/src/components/workspace/CustomUploadModal.tsx`](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/components/workspace/CustomUploadModal.tsx).
- **Remaining Limitation:** CPU latency measured sequentially single-threaded on one 4-core laptop; concurrent hospital multi-bed throughput under load was not benchmarked.

### Workstream F — Design Excellence & Two Visual Refinement Passes
- **Implemented:** Refactored `EvidenceLab.tsx` and `global.css` into an editorial scientific monograph (`§1–§6`, `Alegreya Sans / Source Sans 3 / IBM Plex Mono`-inspired clinical typography tokens, SVG baseline chart, clean comparison tables, `2x2` Clinical Failure Atlas, interactive Signal Resilience viewer) with dark telemetry workspace (`#090d11`) and light scientific monograph (`#f7f5f0`), avoiding generic AI dashboard clichés.
- **Experiment Executed:** Captured `pass4_before` -> Refinement Pass 1 (`pass5_refine1`, caught `433px` mobile flex overflow on `390px` viewport) -> fixed CSS flex wrapping + SVG ticks -> Refinement Pass 2 (`pass5_refine2`) -> fixed JSX stray backtick and ran **`final`** Playwright QA across `1440x900`, `1366x768`, `1920x1080`, and `390x844` mobile desktop+lab.
- **Verified Result:** Zero horizontal overflow across all five viewport checks (`scrollW === innerW`), zero console/page/network errors, visually inspected `final_*` desktop + mobile PNG screenshots.
- **Failed / Incomplete:** None.
- **Evidence Path:** [`reports/screenshots/final_workspace_1440x900.png`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_workspace_1440x900.png), [`reports/screenshots/final_evidence_lab_top.png`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_evidence_lab_top.png), [`reports/screenshots/final_evidence_lab_external.png`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_evidence_lab_external.png), [`reports/screenshots/final_evidence_lab_failure.png`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_evidence_lab_failure.png), [`reports/screenshots/final_evidence_lab_resilience.png`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_evidence_lab_resilience.png), [`reports/screenshots/final_evidence_lab_mobile.png`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_evidence_lab_mobile.png), [`reports/screenshots/final_qa_summary.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/screenshots/final_qa_summary.json).
- **Remaining Limitation:** Visual design audit performed by engineering + automated headless Chrome QA; external clinical designer critique not yet performed.

### Workstream G — Voluntary Usability Protocol & Commercial Positioning
- **Implemented:** Authored transparent 5-minute voluntary walkthrough script and commercial positioning framing ([`docs/CLINICAL_USABILITY_WALKTHROUGH.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/CLINICAL_USABILITY_WALKTHROUGH.md)), anchoring initial deployment strictly in **retrospective alarm-quality auditing for hospital clinical engineering / alarm-safety committees**.
- **Experiment Executed:** Documentation and UI walkthrough path alignment (Workspace -> Comparison -> `a185l` Abstention -> `v221l` Failure Atlas -> Evidence Passport).
- **Verified Result:** Complete protocol ready with explicit notice stating zero fabricated testimonials or fake user studies.
- **Failed / Incomplete:** Voluntary human clinician interviews remain pending scheduling (honestly flagged in Section 3 of the protocol rather than simulated).
- **Evidence Path:** [`docs/CLINICAL_USABILITY_WALKTHROUGH.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/CLINICAL_USABILITY_WALKTHROUGH.md).
- **Remaining Limitation:** Zero prospective clinician usability timing/comprehension scores collected as of release.

### Workstream H — Clean-Environment Reproduction & Expanded Test Suite
- **Implemented:** Automated isolated-environment verifier ([`verify_clean_repro.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/verify_clean_repro.py)) creating a scratch `py -3.11 -m venv`, installing dependencies verbatim from `requirements.txt`, hashing all `1,502` Challenge 2015 files + frozen artifacts, and recomputing full `n=375` locked holdout inference; plus new sprint regression suite ([`test_workstreams_ae.py`](file:///c:/Users/Lenovo/Projects/CorCue/tests/test_workstreams_ae.py)).
- **Experiment Executed:** Full clean-venv reproduction run (`198.3s`) and `python -m unittest discover -s tests -v` (`29` tests across 5 test modules).
- **Verified Result:** Clean venv matched `1,502/1,502` SHA-256 dataset checksums (`0` fail), all 4 artifact hashes (`protocol`, `model_pipeline`, `dev_manifest`, `holdout_manifest`), exact confusion matrix (`TP=137, FP=116, TN=118, FN=4`), and `375/375` identical prediction strings & probabilities (`max_abs_score_diff: 0.0`). Full Python suite: **`29/29` passed (`3.453s`)**.
- **Failed / Incomplete:** None.
- **Evidence Path:** [`reports/repro_check/clean_repro_report.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/repro_check/clean_repro_report.json), [`scripts/verify_clean_repro.py`](file:///c:/Users/Lenovo/Projects/CorCue/scripts/verify_clean_repro.py), [`tests/test_workstreams_ae.py`](file:///c:/Users/Lenovo/Projects/CorCue/tests/test_workstreams_ae.py).
- **Remaining Limitation:** Verified on Windows 10 x64 Python `3.11.9`; Linux clean-container build relies on the same pure-Python `requirements.txt` stack (`wfdb`, `numpy`, `scipy`, `scikit-learn`, `pandas`, `fastapi`) without Linux-specific CI run here.

### Workstream I — Competitor Gallery Positioning & Submission Package Refresh
- **Implemented:** Live Devpost clinical/cardiac hackathon positioning audit ([`docs/COMPETITOR_AUDIT.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/COMPETITOR_AUDIT.md)) and refreshed [`README.md`](file:///c:/Users/Lenovo/Projects/CorCue/README.md) plus all six files under [`submission/`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEVPOST_DRAFT.md).
- **Experiment Executed:** Cross-checked all metrics, file links, static demo build (`36/36`), and review zip (`Corcue_Final_Review.zip`) integrity.
- **Verified Result:** Consistent, claim-disciplined submission assets free of unverified clinical outcomes or novelty exaggeration.
- **Failed / Incomplete:** Public cloud URL deployment (`vercel deploy`) and 2-minute screen video voiceover capture remain owner actions on host/account (explicitly listed in [`submission/SUBMISSION_CHECKLIST.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/SUBMISSION_CHECKLIST.md)).
- **Evidence Path:** [`docs/COMPETITOR_AUDIT.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/COMPETITOR_AUDIT.md), [`submission/DEVPOST_DRAFT.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEVPOST_DRAFT.md), [`submission/SUBMISSION_CHECKLIST.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/SUBMISSION_CHECKLIST.md).
- **Remaining Limitation:** Owner must record final 2-minute screen demo and publish static Vercel URL + confirm MIT sign-off (`LICENSE_PROPOSED_MIT.txt` -> `LICENSE`).

---

## Verification Ledger Summary

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Python Unit & Sprint Suite | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | **`29 / 29` OK (`3.453s`)** | `0` skips, `0` failures (`test_integrity`, `test_phase2`, `test_phase4_fixes`, `test_signals`, `test_workstreams_ae`) |
| Clean-Venv Repro Check | `.\.venv\Scripts\python.exe scripts\verify_clean_repro.py` | **PASSED (`198.3s`)** | `1,502/1,502` SHA-256, `375/375` parity, `max_abs_score_diff = 0.0` |
| External VTaC Test Run | `.\.venv\Scripts\python.exe scripts\run_vtac_eval.py` | **PASSED (`482/482`)** | `226` patient clusters, `0` failures, `94.89%` sens / `35.36%` spec / `0.7670` AUROC |
| TypeScript & Static Build | `npx tsc --noEmit; VITE_STATIC_DEMO=true npm run build` | **PASSED (`1.38s`)** | Zero TS errors, `dist/` built cleanly (`42` modules) |
| Pure-Static Demo QA | `.\.venv\Scripts\python.exe scripts\verify_static_demo.py` | **PASSED (`36/36`)** | Zero backend, API disabled explicitly, `0` console/page/HTTP errors |
| Live Desktop + Mobile QA | `.\.venv\Scripts\python.exe frontend\scripts\browser_qa.py --stage final` | **PASSED (`0` errors)** | `1440`, `1366`, `1920`, `390` desktop+lab overflow `= 0`, `75k` API verified |
| Repository Safety Audit | `git status --short` + archive `testzip()` | **VERIFIED** | Zero committed `.dat`/`.hea` raw waveforms or secrets; `Corcue_Final_Review.zip` verified |
