# CorCue — 2-Minute Live Judge Demo Script

**Opening Screen State:** Public URL `https://corcue-icu.vercel.app` lands directly on **Challenge CorCue (`CorCue — Beyond the beep.`)** with the **60-Second Flagship Challenge Tour** banner, synchronized waveforms, and non-suppression safety header pinned at top.

---

### 0:00–1:00 — Flagship Experience: Challenge CorCue (Real Case -> Corruption -> Failure -> Mitigation)
- **`0:00–0:15` · Step 1 (`v579l` Real ICU Recording):**
  > "ICU false-alarm fatigue is pervasive, yet silencing alarms is dangerous. CorCue is a research prototype that **never suppresses bedside alarms**—instead, it verifies pre-alarm ECG against independent `ABP` and `PLETH` perfusion signals (`[0, 300.0)s @ 250 Hz`). On genuine VT episode `v579l`, coupled electrical (`138 bpm`) and arterial (`126 bpm`) beats yield **`Corroborating evidence`** (`Uncalibrated RF score 0.835`, original VT alarm unchanged)."
- **`0:15–0:30` · Step 2 (Sensor Corruption — Click `Next Step (2/4)`):**
  > "Now corrupt the sensors by removing `ABP` and `PLETH`. Because independent mechanical corroboration is gone, frozen `corcue/policy.py` abstains honestly as **`Insufficient evidence — manual review`**—holding across **`100%` (`375/375`)** of holdout recordings with `0` false negatives."
- **`0:30–0:45` · Step 3 (Unexpected Model Failure on `v133l` — Click `Next Step (3/4)` & `Run Live Runtime CPU Inference (300s)`):**
  > "Look at Step 3 on genuine VT **`v133l`**: injecting `0.35 mV` Gaussian ECG noise ruins electrical leads (`SQI 0.99 -> 0.29`), while clean `ABP` (`SQI 0.94`) suppresses every abstention gate in frozen `corcue/policy.py`. Sensitivity collapses **`97.16% -> 81.56%`** with `26/26` noisy holdout FNs masked by clean pulsatile SQI. Clicking **`Run Live Runtime CPU Inference (300s)`** invokes our serverless FastAPI Python engine on the full `75,000`-sample PhysioNet recording—returning `LIVE RUNTIME CPU INFERENCE` directly in the browser (with an automatic clearly labelled static fallback when offline)."
- **`0:45–1:00` · Step 4 (Experimental Mitigation — Click `Next Step (4/4)`):**
  > "Toggling our Development-designed bilateral gate (`v1.3.0-exp`) catches unreadable ECG even when pulse channels stay clean, switching `v133l` safely back to **`Insufficient evidence — manual review`** (`Dev noisy FNs 13 -> 1`, labeled honestly as *post-hoc exploratory* on holdout)."

---

### 1:00–1:30 — Investigation Workspace & Evidence Passport (`Inspect v133l Full 60s` / `v179l` / `v221l`)
- Click **`Investigation Workspace`** (show `4-Case Demo Tour` pills + **`Verify Full 300s (API)`** + **`Evidence Comparison`** + **`Evidence Passport`**):
  > "In the clinical workspace, inspecting false VT **`v179l`** in **Evidence Comparison** lines up noisy ventricular morphology on ECG against a calm `~79 bpm` `ABP`/`PLETH` pulse (`SQI 0.99`), surfacing **`Discordant evidence — manual review`**. Meanwhile, **`v221l`** shows one of our `4` locked holdout misses—explaining why every clinician-facing screen exports a transparent **Evidence Passport** and never suppresses bedside alarms."

---

### 1:30–2:00 — External Hospital Transfer (`VTaC n=482`), Baselines & Reproducibility (`Evidence Lab`)
- Click **`Evidence Lab`**:
  > "On locked Challenge 2015 holdout (`n=375`), `corcue-hybrid-rf-v1.2.0` retains **`97.16%`** genuine alarms (`137/141`, missed `99%` dev target with `4` FNs) and flags **`50.43%`** false alarms (`0.6522` score vs `0.4087` on our adapted Li & Silva Python baseline). Evaluated untouched across **`482`** VT events from **`226`** US ICU patients across three hospitals in **VTaC v1.1** (`§2`), sensitivity holds at **`94.89%`** (`35.36%` specificity; `57.58%` when ABP is present vs `21.60%` without ABP), with all `7` VTaC failures inspectable live and **`375/375` + `482/482`** reproduced identically in an isolated clean Python venv."
