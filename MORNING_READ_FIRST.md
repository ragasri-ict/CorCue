# MORNING_READ_FIRST.md — Immediate Handover Guide

> **Target Submission Window:** Complete Steps 1–3 below by **8:30 AM IST**.
> **Deadline Reconciliation:** Official Devpost rules state closing **December 4, 2026, 11:45 PM ET** (`11:45 PM EST` = **December 5, 2026, 10:15 AM IST** — both deadlines describe the exact same instant!).

---

## 1. Actual Project Status
- **Production Readiness:** **SUBMISSION-READY** (code, live cloud full-stack deployment, statistical proofs, documentation, branding, and review ZIP complete and verified; **only owner-authenticated GitHub push, `>=60s` screen recording, and final Devpost click-submit remain**).
- **Primary Recommended Version:** Current `master` HEAD (`CorCue`, frozen model `corcue-hybrid-rf-v1.2.0`, threshold `0.3736`). Do NOT train or modify weights/thresholds in the morning.

## 2. Verified Public URLs & Archives
- **Live Full-Stack Web App & Runtime Python API:** **`https://corcue-icu.vercel.app`**
  - Opens directly on **Challenge CorCue** (`60-Second Flagship Challenge Tour`).
  - Live serverless Python API verified: `GET /api/v1/health` (`200 OK`), `POST /api/v1/challenge-corcue` (`LIVE RUNTIME CPU INFERENCE`, `75,000` samples/ch), `POST /api/v1/verify-recorded-case` (`75,000` samples/ch), plus automatic clearly labelled `43`-case static fallback if offline.
- **Public GitHub URL:** *Pending your morning `git push` (see Section 7 below — `git remote -v` is currently empty on host).*
- **Final Review Archive:** [`Corcue_Final_Review.zip`](file:///c:/Users/Lenovo/Projects/CorCue/Corcue_Final_Review.zip) (source code, reports, screenshots, proof logs, `submission/`, zero raw PhysioNet `.mat`/`.dat`/`.hea` waveforms).

## 3. Overnight Improvements & Baseline Commit Anchor
- **Starting Operation Cup Commit:** `8458c0f` (Vercel Python serverless `/api/index.py` + Challenge CorCue flagship 60s tour).
- **Latest Verified Sprint Additions (committed at HEAD right after this file):**
  1. **Future-Information Leakage & Retraining Proof (`scripts/run_redteam_verification.py` -> [`reports/redteam_verification.json`](file:///c:/Users/Lenovo/Projects/CorCue/reports/redteam_verification.json)):** Poisoning `[75000:]` post-alarm samples across **`36` real recordings** (`26` Ch2015 `330s` + `10` VTaC `360s`) produced **`max_abs_feature_diff = 0.0`** (`0` decision mismatches); `0` cross-split pre-alarm waveform SHA-256 duplicates across `375 + 375`; deterministic Dev `*s` RF retraining reproduced `feature_importance_max_abs_diff = 0.0` and **`375/375` identical Holdout decisions**.
  2. **Paired Statistics, Cost-Ratio & Calibration Audit (`scripts/compute_statistical_supplement.py` -> [`reports/SCIENTIFIC_INTEGRITY_REPORT.md`](file:///c:/Users/Lenovo/Projects/CorCue/reports/SCIENTIFIC_INTEGRITY_REPORT.md)):** Paired 2,000-boot & McNemar vs adapted Li & Silva (`+24.82 pp` sens, `+0.2435` score, `p < 1e-6`), vs `C0` HistGB (`+20.09 pp` spec, `p < 1e-6`), per-100 retrospective trade-offs, `1:1–20:1` FN:FP cost sensitivity, uncalibrated ECE (`0.1658` / `0.2067`), and downloadable report inside the live app.
  3. **3-Level Judge Proof Package (`scripts/verify_submission_proof.py` + [`docs/JUDGE_PROOF_INDEX.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/JUDGE_PROOF_INDEX.md)):** Level 1 `<1s` zero-raw metric/hash verifier + Level 2 real `75k` 5-case verifier + Level 3 full repro/retraining check.
  4. **Upgraded UI, Adversarial Tests (`37/37` pass) & Handover Library:** Fixed Evidence Passport duplication bug (`vercel_live_passport.png`), exposed RF Gini importances + `seed 1337` provenance in Challenge CorCue, expanded `docs/COMPETITOR_AUDIT.md`, and authored [`FOUNDER_DEFENSE.md`](file:///c:/Users/Lenovo/Projects/CorCue/FOUNDER_DEFENSE.md), [`docs/VENTURE_BRIEF.md`](file:///c:/Users/Lenovo/Projects/CorCue/docs/VENTURE_BRIEF.md), [`RED_TEAM_AUDIT.md`](file:///c:/Users/Lenovo/Projects/CorCue/RED_TEAM_AUDIT.md), [`SUBMIT_NOW.md`](file:///c:/Users/Lenovo/Projects/CorCue/SUBMIT_NOW.md), and [`submission/CORCUE_SUBTITLES.srt`](file:///c:/Users/Lenovo/Projects/CorCue/submission/CORCUE_SUBTITLES.srt).

## 4. Most Important Scientific Finding
- **Holdout Performance:** `corcue-hybrid-rf-v1.2.0` (`tau = 0.3736`, `n=375` `*l`) achieved **`97.16%`** sensitivity (`137/141`), **`50.43%`** specificity (`118/234`), AUROC **`0.9260`**, Challenge Score **`0.6522`** (`+0.2435` paired gain vs adapted Li & Silva `0.4087`). External multi-hospital **VTaC v1.1** (`n=482` / `226` patients): **`94.89%`** sensitivity, **`35.36%`** specificity, AUROC **`0.7670`**.
- **Core X-Factor Discovery:** Under `0.35 mV` Gaussian ECG noise, frozen sensitivity collapsed `97.16% -> 81.56%` (`FN = 4 -> 26`, **`26/26` masked because clean pulsatile `SQI ~0.99` suppressed every abstention gate in `corcue/policy.py`**)—proving single-modality pulse cleanliness must never mask ruined electrical ECG.

## 5. Most Serious Remaining Weaknesses (Know Cold)
1. Frozen model **missed its `99%` development sensitivity target on Holdout** (`97.16%`, `4/141` FNs: `f543l`, `f545l`, `v221l`, `v815l`).
2. External VTaC non-ABP specificity drops to `21.60%` (`n=299`, vs `57.58%` with ABP `n=183`), and Holdout VF sensitivity (`2/4`) / Tachycardia specificity (`0/5`) have tiny denominators.
3. `v1.3.0-exp` bilateral mitigation is Dev-designed and *post-hoc exploratory* on Holdout/VTaC, leaving `12` exploratory noisy FNs and raising noisy abstentions to `220/375`.
4. Zero prospective ICU trials or clinician timing studies executed yet; RF scores are uncalibrated (`ECE 0.1658`).

## 6. Exact Morning Human Actions (Do These in Order — See [`SUBMIT_NOW.md`](file:///c:/Users/Lenovo/Projects/CorCue/SUBMIT_NOW.md))
1. **Confirm MIT license & push repo to Public GitHub (`~2 min`):** Rename `LICENSE_PROPOSED_MIT.txt` -> `LICENSE`, `git remote add origin <repo>`, `git push -u origin master`.
2. **Prepare in 5 minutes using [`FOUNDER_DEFENSE.md`](file:///c:/Users/Lenovo/Projects/CorCue/FOUNDER_DEFENSE.md):** Read the top One-Page Cheat Sheet so you can defend every number & boundary effortlessly.
3. **Record `~2:10` screencast on `https://corcue-icu.vercel.app` (`~15 min`):** Follow [`submission/DEMO_SCRIPT.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) & [`submission/SCREEN_RECORDING_PLAN.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/SCREEN_RECORDING_PLAN.md); attach [`submission/CORCUE_SUBTITLES.srt`](file:///c:/Users/Lenovo/Projects/CorCue/submission/CORCUE_SUBTITLES.srt).
4. **Submit on Devpost before `10:15 AM IST` (`~10 min`):** Paste [`submission/DEVPOST_DRAFT.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEVPOST_DRAFT.md), upload `branding/corcue-devpost-thumbnail.png` + `reports/screenshots/vercel_live_*.png`, add GitHub + Video + `https://corcue-icu.vercel.app`, verify required sections (`Evaluation`, `"Who benefits, and who could be harmed"`, `Limitations`, `What we would do with another month`, `Attribution`, `AI Tools`), and submit!
