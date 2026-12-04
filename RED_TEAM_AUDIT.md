# RED_TEAM_AUDIT.md — 25-Point Adversarial Release Audit & Award Matrix

**Audit Commit Baseline Checked:** Ahead of `8458c0f` (final Red Team verification sprint)
**Policy:** No item may be marked `VERIFIED` merely because documentation exists; each item requires observed code/test/browser/file proof.

---

## A. 25-Point Red Team Attack Scorecard

| # | Assertion Under Attack | Status | Observed Evidence / Honest Qualification |
|---:|---|---|---|
| 1 | Project runs end-to-end | **VERIFIED** | `uvicorn corcue.api:app` + Vite frontend run locally; Vercel SPA + `/api/index.py` run cleanly in cloud. |
| 2 | Public demonstration is accessible | **VERIFIED** | Fresh unauthenticated headless Chrome verified `https://corcue-icu.vercel.app` (`HTTP 200`, `43` cases, `0` console/page/HTTP errors). |
| 3 | GitHub repository is publicly live | **PARTIALLY VERIFIED (BLOCKED ON HOST)** | Repo clean of raw data/secrets (`RAW_LEAK=0`), MIT draft ready, README pinned; **`git remote -v` is empty and `gh` CLI absent** — owner must push `master` to GitHub. |
| 4 | Installation instructions work cleanly | **VERIFIED** | `verify_clean_repro.py --scope full` installed `requirements.txt` inside isolated Python `3.11.9` venv (`245.7s`); UTF-8 no-BOM checked. |
| 5 | Primary model weights are frozen | **VERIFIED** | `models/final_corcue_v1/model_pipeline.joblib` SHA-256 `e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc` untouched since `a678f73`. |
| 6 | Operating threshold (`0.3736`) is frozen | **VERIFIED** | Preserved verbatim in `model_config.json`, `corcue/api.py`, `corcue/policy.py`, and `holdout_evaluation.json`. |
| 7 | Training & evaluation separation supported | **VERIFIED** | `run_redteam_verification.py`: `0` overlapping IDs/stems, `0` cross-split duplicate pre-alarm waveform SHA-256s across all `375 + 375` files, `run_phase2_experiments.py` never imports holdout manifest. *(Caveat: Ch2015 omits subject IDs within-split).* |
| 8 | Future-information leakage investigated | **VERIFIED** | `run_redteam_verification.py`: poisoning `[75000:]` post-alarm across `26` Ch2015 (`330s`) + `10` VTaC (`360s`) real recordings -> `max_abs_feature_diff = 0.0`, `decision_mismatches = 0`. |
| 9 | Published metrics match actual predictions | **VERIFIED** | Standalone Level-1 check (`verify_submission_proof.py --level 1`) recomputed Holdout (`TP=137,FP=116,TN=118,FN=4`) and VTaC (`TP=130,FP=223,TN=122,FN=7`) directly from frozen CSVs. |
| 10 | Abstention handling is transparent | **VERIFIED** | Both overall (`n=375`, `abstain=12`) and selective covered-only (`n=363`) reported; deterministic positive convention (`binary_for_eval=1`) stated explicitly. |
| 11 | External validation independence documented | **VERIFIED** | VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, `482` VT / `226` patients, 3 non-overlapping US hospitals, `964/964` SHA-256), zero parameter/threshold changes. |
| 12 | Subgroup findings appropriately qualified | **VERIFIED** | `WITH_ABP` vs `WITHOUT_ABP` explicitly labeled observational/confounded by acuity & monitor availability, never causal. |
| 13 | Stress tests modify actual inference inputs | **VERIFIED** | `corcue/perturbations.py` alters actual `75,000`-sample arrays in memory prior to `extract_features_from_array`, verified in `test_challenge_corcue_live_api_endpoint` and live `POST /api/v1/challenge-corcue`. |
| 14 | Live runtime vs precomputed replay labeled accurately | **VERIFIED** | `LIVE RUNTIME CPU INFERENCE · ... ms · 75,000 samples/ch` (green) vs `PRECOMPUTED EXPERIMENTAL ARTIFACT` (amber fallback when offline). |
| 15 | Experimental mitigation separate from primary model | **VERIFIED** | Isolated in `corcue/experimental_policy.py` (`v1.3.0-exp`), Dev-designed (`*s`), Holdout/VTaC runs strictly marked post-hoc exploratory. |
| 16 | Genuine missed alarms openly disclosed | **VERIFIED** | All `4` Holdout FNs (`f543l`, `f545l`, `v221l`, `v815l`) and all `7` VTaC FNs + `<99%` dev target miss surfaced in Failure Atlas, UI & Devpost. |
| 17 | Dataset access & attribution comply with licenses | **VERIFIED** | Raw waveforms excluded from Git; Challenge 2015 (`ODC-By v1.0`), VTaC (`CC BY-SA 4.0`), & `Li & Silva` (`GPL v3.0`) credited in `SOURCES.md`, `ATTRIBUTION.md`, and `43` case JSONs. |
| 18 | Clinical claims match available evidence | **VERIFIED** | Zero suppressed-alarm, diagnostic clearance, lives-saved, or nurse-time claims anywhere; cost ratios clearly framed as hypothetical retrospective units. |
| 19 | No patient-safety guarantee implied | **VERIFIED** | Top safety banner + Evidence Inspector + Evidence Passport explicitly mandate active alarm preservation. |
| 20 | User-facing labels are understandable | **VERIFIED** | Guided 60-Second Flagship Challenge Tour explains Recording -> Sensor Corruption -> Failure -> Mitigation plainly without obscuring metrics. |
| 21 | Critical workflows & responsiveness accessible | **VERIFIED** | Desktop (`1920`, `1440`, `1366`) and mobile (`390×844`) verified at `0 px` horizontal overflow; keyboard queue navigation checked. |
| 22 | Approved branding (`CorCue` / `Beyond the beep.`) consistent | **VERIFIED** | Locked C/Q monogram (`#780C1D`, `#1D1B1B`) consistent across favicons, dark/light UI, OG image, Devpost thumbnail, Passport, and README. |
| 23 | Founder defense materials ready | **PARTIALLY VERIFIED** | Full 30-Q&A `FOUNDER_DEFENSE.md` & 1-page cheat sheet authored; oral readiness depends on human founder review before judging. |
| 24 | AI assistance transparently disclosed | **VERIFIED** | Explicit human-vs-AI role breakdown in `README.md`, `submission/DEVPOST_DRAFT.md`, `FOUNDER_DEFENSE.md`. |
| 25 | Final Devpost submission & demo video complete | **PARTIALLY VERIFIED (OWNER ACTION PENDING)** | Live web/API app, scripts, `DEVPOST_DRAFT.md`, subtitles `.srt`, and thumbnail `corcue-devpost-thumbnail.png` are ready; owner must capture `>=60s` video and click Submit on Devpost. |

---

## B. Award-Specific Competitive Strategy Matrix

| Target Award | CorCue Decisive Strength | Remaining Watchout | Verification Command / Artifact |
|---|---|---|---|
| **Excellence in Research & Reproducibility** | 3-level judge proof (`Level 1` `<1s`, `Level 2` live `75k`, `Level 3` clean-venv + Dev deterministic RF retraining), 36-record post-alarm poisoning invariance (`0.0` feat diff), paired `2,000`-boot CIs + McNemar vs adapted Li & Silva (`+24.82 pp` sens), honest `4 + 7` FN Failure Atlas + ECG-noise breakdown | Keep Level 1–3 distinction razor clear (no false claim of Ch2015 patient IDs) | `python scripts/verify_submission_proof.py --level all` |
| **Best Presentation** | Lands straight on **Challenge CorCue** 60s guided discovery of our own model's `0.35 mV` noise failure & bilateral gate rescue with real live API latency (`~500 ms`–`6s`), backed by word-for-word `2:10` script + `.srt` captions | Record actual clean 1440×900 screencast prior to `10:15 AM IST` | [DEMO_SCRIPT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) |
| **Best User Interface** | Zero-login instant load (`https://corcue-icu.vercel.app`), calm typography separated cleanly between dark waveform lab & ivory §1–§6 monograph, synchronized cursor/zoom, upgraded Evidence Passport | Confirm fixed `EvidencePassportModal.tsx` deployed cleanly | [deployment_verification.json](file:///c:/Users/Lenovo/Projects/CorCue/reports/deployment_verification.json) |
| **Grand Prize** | Highest combined evidence across all 4 equal 25% pillars + explicit tie-breaker strength on held-out (`n=375`) + cross-hospital VTaC (`n=482`) | Requires GitHub push + video upload before form lock | [SCIENTIFIC_INTEGRITY_REPORT.md](file:///c:/Users/Lenovo/Projects/CorCue/reports/SCIENTIFIC_INTEGRITY_REPORT.md) |
| **Most Promising Venture** | Biomedical/clinical-engineering `NPSG.06.01.01` silent audit wedge avoiding fatal SaMD alarm-suppression liability, zero-GPU CPU inference | Honestly keep stage at Stage 1 research without invented pilots | [VENTURE_BRIEF.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/VENTURE_BRIEF.md) |
| **Best Logo** | Compact, scalable `C/Q` ECG-pulse monogram in `#780C1D`/`#1D1B1B` preserving clinical telemetry trace purity | Artwork locked; minimal thumbnail ready | [BRAND_RATIONALE.md](file:///c:/Users/Lenovo/Projects/CorCue/branding/BRAND_RATIONALE.md) |
