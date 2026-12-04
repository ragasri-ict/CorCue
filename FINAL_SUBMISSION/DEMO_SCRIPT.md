# CorCue — 2-Minute Live Judge Narration Script

- **Target Runtime:** `2:10` (exceeds Devpost `60s` minimum cleanly; actual `.mp4` screen capture must be recorded on live app prior to submission).
- **Live URL:** `https://corcue-icu.vercel.app` (landing directly on **Challenge CorCue**).

---

### `[0:00–0:15]` Opening Hook & Non-Suppression Mandate
> "An ICU monitor sounds an alarm. But what happens when the signals disagree? And what happens when the AI investigating that alarm gets it wrong? Bedside ICUs generate over 150 alarms per bed per day, and up to 85 to 99 percent can be false or non-actionable—yet silencing critical alarms risks fatal patient harm. **CorCue** investigates pre-alarm ECG alongside independent arterial pressure and pulse oximetry (`[0, 300.0)s`) to surface inspectable context, without ever suppressing a single bedside alarm."

### `[0:15–0:30]` Flagship Step 1 & Step 2 — Real ICU Recording & Sensor Corruption (`v579l`)
- **Action:** Point to **Challenge CorCue** landing screen (`v579l`), then click **`Next Step (2/4)`**.
> "In **Challenge CorCue**, Step 1 loads real held-out Ventricular Tachycardia episode **`v579l`**: ECG Lead II (`138 bpm`) couples cleanly to arterial blood pressure (`126 bpm`), yielding **`Corroborating evidence`** (`RF 0.835`). Now click **Next Step** to corrupt sensors by removing pulsatile `ABP` and `PLETH`: because independent perfusion confirmation is gone, CorCue's frozen quality gate abstains across **`100%`** (`375/375`) of holdout episodes with zero false negatives."

### `[0:30–0:50]` Flagship Step 3 — Exposing Our Own Model's Failure (`v133l`) + Live Serverless Inference
- **Action:** Click **`Next Step (3/4)`**, then click **`Run Live Runtime CPU Inference (300s)`** (returning green `LIVE RUNTIME CPU INFERENCE · ~500 ms · 75,000 samples/ch`).
> "Here is why single-modality checks aren't enough. On genuine VT episode **`v133l`**, injecting `0.35 mV` ECG noise collapses electrical quality (`SQI 0.99 -> 0.29`), while clean arterial pulse (`SQI 0.94`) tricks frozen `corcue/policy.py` into skipping every abstention rule—dropping holdout sensitivity from **`97.16%` to `81.56%`** (`26/26` noisy false negatives masked by clean pulse). Clicking **Run Live Runtime CPU Inference** invokes our deployed FastAPI Python backend directly over HTTPS on the full `75,000`-sample recording in ~500 milliseconds, with automatic static fallback if offline."

### `[0:50–1:05]` Flagship Step 4 — Experimental Mitigation & Sensitivity/Abstention Trade-Off
- **Action:** Click **`Next Step (4/4)`** (`Experimental Bilateral v1.3.0-exp`).
> "Switching to our Development-designed bilateral gate (`v1.3.0-exp`) catches unreadable ECG even when pulse channels look clean—recovering **`v133l`** to **`Insufficient evidence — manual review`** (`Dev noisy FNs 13 -> 1`), at the explicit cost of higher manual-review abstentions (`3.2% -> 58.7%` exploratory holdout under noise)."

### `[1:05–1:30]` Investigation Workspace & Upgraded Evidence Passport (`v179l` & `v221l`)
- **Action:** Switch to **`Investigation Workspace`**, click **`v179l`** -> **`Evidence Comparison`**, click **`Verify Full 300s (API)`**, then click **`Evidence Passport`**.
> "In **Investigation Workspace**, false VT **`v179l`** aligns noisy ventricular ECG morphology against a calm `79 bpm` pulse, flagging **`Discordant evidence — manual review`** while keeping the bedside alarm active. Every episode generates a traceable **Evidence Passport** pinning the frozen model hash, threshold (`0.3736`), un-imputed sensor inventory, and clean-environment reproduction command."

### `[1:30–1:55]` Scientific Evidence, Paired Statistics & Cross-Hospital VTaC Transfer (`Evidence Lab`)
- **Action:** Switch to **`Evidence Lab`**, scroll **`§1`** (`50.43%` / `97.16%`), **`§2`** (`VTaC n=482` + click `0fec9e_0108`), and **`§6`** (`Download Scientific Report (.md)`).
> "On locked Challenge 2015 holdout (`n=375`), `corcue-hybrid-rf-v1.2.0` retains **`97.16%`** genuine alarms (honestly noting we missed our 99% development target with `4` misses, all inspectable in our Failure Atlas) and flags **`50.43%`** false alarms—improving `+24.82 pp` sensitivity over an adapted Li & Silva baseline (`p < 0.001`). Evaluated untouched across **`482`** VT events from **`226`** US ICU patients across three hospitals in **VTaC v1.1**, sensitivity holds at **`94.89%`**, while specificity shifts to **`35.36%`** (`57.58%` with ABP vs `21.60%` without ABP)—and every metric reproduces identically in a clean Python venv."

### `[1:55–2:10]` Clinical Engineering Venture Path & Closing
> "CorCue begins strictly as a retrospective ICU alarm-safety auditing layer for hospital biomedical engineering and clinical-AI teams—no GPU required and zero clinical claims made before prospective shadow trials. Trustworthy medical AI isn't just about higher AUROC; it's about proving when signals agree, and owning when they fail. **CorCue. Beyond the beep.**"
