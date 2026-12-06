# OPEN_FIRST_AT_8AM.md — One-Click Morning Handover

> **Deadline & Schedule Note:** Official Devpost schedule currently advertises **December 6, 2026, 11:45 PM EST = December 7, 2026, 10:15 AM IST** (note older written rules pages had an earlier conflicting date — verify live Devpost submission button availability directly).

---

## 1. Exact Stable Project Version
- **Product:** `CorCue` (*Beyond the beep.* — Critical Care Alarm Intelligence)
- **Frozen Primary Model:** `corcue-hybrid-rf-v1.2.0` (`pipeline_sha256: e8f0edaabe0ecf02abaf0ba74f85544555904f7e34618c3fd8f3c63a7f1cb9fc`)
- **Frozen Threshold:** `0.3736` (Development `*s` nested-CV; never tuned on Holdout/VTaC)
- **Git Baseline Anchor Verified Ahead Of Submission:** `master` (frozen model untouched since `a678f73` / clean baseline `d997241` + final competitive refinements below)

## 2. Verified Public Application URL
- **`https://corcue-icu.vercel.app`**
  - Opens directly on **Challenge CorCue (`60-Second Flagship Challenge Tour`)**, verified across `1920×1080`, `1440×900`, `1280×720`, `768×1024`, and `390×844` with `0 px` horizontal overflow, `0` console/page/HTTP errors, `46` inspectable cases, live Python CPU inference (`~500 ms` warm server / `~3.0s` initial FCP+load), and automatic clearly labelled static fallback when offline.

## 3. Public GitHub URL & Licensing Boundary (Owner Push Required)
- **Status on Host:** **Pending your `git push`** (`gh` CLI is absent and `git remote -v` is currently empty on this machine). Note: `LICENSE_PROPOSED_MIT.txt` applies MIT **ONLY** to original source code (`corcue/`, `frontend/src/`, `tests/`, original scripts) and explicitly excludes `scripts/run_baselines_extended.py` (**GNU GPL v3.0**) plus PhysioNet datasets (`ODC-By v1.0`, `CC BY-SA 4.0`). Run after reviewing:
```powershell
git remote add origin https://github.com/<YOUR_USERNAME>/CorCue.git
git push -u origin master
```

## 4. Exact Local Launch Commands (Backup / Full Disk Live Demo)
```powershell
.\start_corcue.ps1
# Opens Vite frontend (http://127.0.0.1:5173) + FastAPI backend (http://127.0.0.1:8000)
```
*(Or manually: `.\.venv\Scripts\uvicorn.exe corcue.api:app --host 127.0.0.1 --port 8000` + `cd frontend; npm run dev`)*

## 5. Backend Status
- **Verified LIVE on Vercel Serverless (`https://corcue-icu.vercel.app/api/v1/*`):**
  - `GET /api/v1/health` -> `HTTP 200` (`corcue-hybrid-rf-v1.2.0`, `recorded_case_inference_available: true`, `runtime_environment: "vercel-serverless"`)
  - `POST /api/v1/challenge-corcue` -> `LIVE RUNTIME CPU INFERENCE · ~500 ms` (`75,000` samples/ch via manifest-validated on-demand PhysioNet fetch into `/tmp`)
  - `POST /api/v1/verify-recorded-case` -> `HTTP 200` exact `75,000`-sample Holdout parity
  - **Automatic Static Fallback:** Verified cleanly (`PRECOMPUTED EXPERIMENTAL ARTIFACT (STATIC FALLBACK — RUNTIME UNAVAILABLE)` when API unreachable).

## 6. Actual Remaining Blockers (Human Action Required)
1. **Redeploy Updated `CorCue` & Push Git Repository to Public GitHub** (no external publish/deploy/push executed autonomously in this refinement pass; ratify MIT + GPL-v3 carve-out notice).
2. **Record `~1:45` (`105s`) Screencast Video (`>= 60s` required)** — no playable video file exists yet.
3. **Complete & Submit Devpost Form** prior to closing deadline (verify live button availability per Dec 6 EST / Dec 7 10:15 AM IST schedule).

## 7. Final Demo Script Location
- Word-for-word narration (`1:45` / `105s`): [`FINAL_SUBMISSION/DEMO_SCRIPT.md`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/DEMO_SCRIPT.md)
- Synchronized `.srt` captions: [`FINAL_SUBMISSION/CORCUE_SUBTITLES.srt`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/CORCUE_SUBTITLES.srt)
- 1-page judge Q&A cheat sheet: [`FINAL_SUBMISSION/FOUNDER_DEFENSE.md`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/FOUNDER_DEFENSE.md)

## 8. Exact Recording Sequence (`1440×900` or `1280×720` @ 100% Scale)
- `[0:00–0:15]` Title slate (`corcue-presentation-cover.png` 2s) -> land on **`Challenge CorCue` (`v579l` Step 1)**.
- `[0:15–0:32]` Click **`Next Step (2/4) ->`** (`v579l`, `all_pulsatile_removed`) showing `100%` abstention (`375/375`, `0` FNs).
- `[0:32–0:55]` Click **`Next Step (3/4) ->`** (`v133l`, `0.35 mV` ECG noise) -> click **`Run Live Runtime CPU Inference (300s)`** -> click **`Next Step (4/4) ->`** (`Experimental v1.3.0-exp` showing Dev `13->1`, post-hoc Holdout `26->12` & `220/375 [58.7%]` abstention burden).
- `[0:55–1:12]` Click **`Investigation Workspace`** -> **`2. v179l`** -> **`Evidence Comparison`** -> **`Evidence Passport`**.
- `[1:12–1:45]` Click **`Evidence Lab`** -> show `§1b` Paired stats/Calibration, `§2` VTaC (`n=482` / `226` patients), `§6` `36`-record leakage `0.0` & `375/375` deterministic Dev retraining -> close on **`CorCue — Beyond the beep.`**

## 9. Final Devpost Description
- Full formatted Devpost submission text ready to paste verbatim: [`FINAL_SUBMISSION/DEVPOST_DRAFT.md`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/DEVPOST_DRAFT.md)

## 10. Cover Image Path (Upload to Devpost Thumbnail)
- [`FINAL_SUBMISSION/corcue-devpost-thumbnail.png`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/corcue-devpost-thumbnail.png) (`1280 × 720`)

## 11. Screenshot Paths (Upload to Devpost Gallery)
- [`FINAL_SUBMISSION/screenshots/vercel_live_flagship.png`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/screenshots/vercel_live_flagship.png) (Challenge CorCue Live `75k` Flagship)
- [`FINAL_SUBMISSION/screenshots/excellence_challenge_passport.png`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/screenshots/excellence_challenge_passport.png) (`v133l` Challenge Stress Audit Passport)
- [`FINAL_SUBMISSION/screenshots/vercel_live_workspace.png`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/screenshots/vercel_live_workspace.png) (`46`-Case Workspace + Live `75,000`-sample API)
- [`FINAL_SUBMISSION/screenshots/final_evidence_lab_top.png`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/screenshots/final_evidence_lab_top.png) (Editorial Evidence Monograph `§1–§6`)
- [`FINAL_SUBMISSION/screenshots/vercel_live_mobile.png`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/screenshots/vercel_live_mobile.png) (`390×844` Responsive Mobile Telemetry)

## 12. Required Disclosures (Included Inside README + Devpost)
- **Research-Only / Non-Suppression:** Not clinically validated; never suppresses or delays bedside ICU alarms; RF scores (`Brier 0.1434` / `0.2128`) are uncalibrated operating scores; `97.16%` holdout missed `99%` dev target (`4` FNs).
- **AI Assistance:** Antigravity / Gemini AI coding assistance used for software implementation, scripts, UI, and documentation under human direction, inspection, and automated verification.
- **Attributions:** PhysioNet Challenge 2015 (`DOI: 10.13026/c9fg-a467`, `ODC-By v1.0`), PhysioNet VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, `CC BY-SA 4.0`), Adapted Li & Silva `challenge.m` v0.5 (`GNU GPL v3.0`), Joint Commission Alert #50 / `NPSG.06.01.01`, ECRI Top 10 Health Technology Hazards.

## 13. Final Review Archive Path
- [`Corcue_Final_Review.zip`](file:///c:/Users/Lenovo/Projects/CorCue/Corcue_Final_Review.zip) (source code, reports, screenshots, proof logs, `FINAL_SUBMISSION/`, zero raw PhysioNet waveforms).

## 14. Final Morning Submission Checklist
- [ ] Run Git push command (Section 3) and redeploy Vercel (`vercel --prod`) if publishing latest Evidence Lab & upload fixes.
- [ ] Read top 1-page cheat sheet in [`FOUNDER_DEFENSE.md`](file:///c:/Users/Lenovo/Projects/CorCue/FOUNDER_DEFENSE.md).
- [ ] Record `~1:45` live screencast following Section 8 & upload with `CORCUE_SUBTITLES.srt`.
- [ ] Paste [`DEVPOST_DRAFT.md`](file:///c:/Users/Lenovo/Projects/CorCue/FINAL_SUBMISSION/DEVPOST_DRAFT.md), cover, 5 screenshots, `https://corcue-icu.vercel.app`, GitHub URL & video URL into Devpost and confirm live submission status.
