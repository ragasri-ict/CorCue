# SUBMIT_NOW.md — Immediate Morning Submission Guide

> **Deadline Check:** Devpost rules specify closing **December 4, 2026, 11:45 PM ET** (`11:45 PM EST` = **December 5, 2026, 10:15 AM IST**). Aim to finish all 3 manual steps by **8:30 AM IST**.

---

## Copy-Paste Ready Devpost Form Fields
- **Project Name:** `CorCue`
- **Tagline (Elevator Pitch):** `Beyond the beep. — Vendor-neutral multi-signal evidence verification & failure analysis for critical ICU arrhythmia alarms, without ever suppressing bedside alerts.`
- **Try It Out / Live Public Demo URL:** `https://corcue-icu.vercel.app`
- **Public GitHub Repository URL:** `<PASTE_YOUR_GITHUB_URL_AFTER_RUNNING_PUSH_BELOW>`
- **Cover Image / Thumbnail Upload:** `branding/corcue-devpost-thumbnail.png` (`1280 × 720`, approved C/Q monogram + minimal `CorCue / Beyond the beep.` + real `v579l` waveforms)
- **Gallery Screenshots (Upload Clean High-Res PNGs):**
  1. `reports/screenshots/vercel_live_flagship.png` (Flagship 60s Challenge CorCue with live `LIVE RUNTIME CPU INFERENCE`)
  2. `reports/screenshots/vercel_live_workspace.png` (43-Case Investigation Workspace + Live 75,000-sample API)
  3. `reports/screenshots/final_evidence_lab_top.png` (§1 Holdout & §2 External VTaC Monograph)
  4. `reports/screenshots/vercel_live_mobile.png` (`390×844` responsive mobile telemetry cockpit)
  5. `reports/screenshots/final_evidence_comparison.png` (Synced ECG Lead II vs ABP onset alignment)
- **Full Written Description:** Copy verbatim from [`submission/DEVPOST_DRAFT.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEVPOST_DRAFT.md) (already covers all 20 required sections: Problem, Method, Evaluation Metrics & Measurement Method, "Who benefits, and who could be harmed", Limitations, "What we would do with another month", Venture Potential, AI Disclosure, Attribution).
- **Video Narration Script / Storyboard / Captions:** [`submission/DEMO_SCRIPT.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md), [`submission/SCREEN_RECORDING_PLAN.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/SCREEN_RECORDING_PLAN.md), [`submission/CORCUE_SUBTITLES.srt`](file:///c:/Users/Lenovo/Projects/CorCue/submission/CORCUE_SUBTITLES.srt)

---

## Missing Owner Deliverables & Exact 3-Step Submission Order

### Step 1 — Push Public GitHub Repo + MIT License (`~2 min`)
```powershell
Rename-Item LICENSE_PROPOSED_MIT.txt LICENSE
git add LICENSE
git commit -m "Confirm MIT source code license for public release"
git remote add origin https://github.com/<YOUR_USERNAME>/CorCue.git
git push -u origin master
```
*(Verify in an incognito browser tab that the GitHub repo is **Public** and `README.md`, `protocol.json`, `reports/SCIENTIFIC_INTEGRITY_REPORT.md`, and `api/index.py` render cleanly.)*

### Step 2 — Record & Upload `>= 60s` (`~2:10`) Live Demo Video (`~15 min`)
- Note: **No video file is pre-recorded yet** — Devpost requires an actual playable video link (YouTube unlisted/public or Vimeo) **>= 60 seconds** showing CorCue working end-to-end.
- Open `https://corcue-icu.vercel.app` at `1440×900` (100% browser zoom), open [`submission/DEMO_SCRIPT.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) & [`submission/SCREEN_RECORDING_PLAN.md`](file:///c:/Users/Lenovo/Projects/CorCue/submission/SCREEN_RECORDING_PLAN.md), hit Record (OBS / Windows Game Bar / Loom), walk Steps 1–4 of Challenge CorCue + `Verify Full 300s (API)` + Workspace `v179l` + Evidence Lab VTaC, upload to YouTube/Vimeo, and attach [`submission/CORCUE_SUBTITLES.srt`](file:///c:/Users/Lenovo/Projects/CorCue/submission/CORCUE_SUBTITLES.srt) for captions!

### Step 3 — Paste, Verify Eligibility & Submit on Devpost (`~10 min`)
- Confirm eligibility checklist on Devpost:
  - [x] Enrolled student >= 14 years old (individual / max 4 team members).
  - [x] Evaluation section explicitly states metrics (`Sensitivity`, `Specificity`, `Challenge Score`, `AUROC`) and measurement method (`375` locked Ch2015 `*l` + `482` external VTaC v1.1).
  - [x] Section `"Who benefits, and who could be harmed"` explicitly included.
  - [x] `Limitations`, `What we would do with another month`, `Attribution` (`ODC-By v1.0`, `CC BY-SA 4.0`, `Li & Silva GPL v3.0`), and `AI Tools Disclosure` included.
  - [ ] Video URL (`>= 60s`) + Public GitHub URL pasted and project **Submitted** before **10:15 AM IST (Dec 5, 2026)**.
