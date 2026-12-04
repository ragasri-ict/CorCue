# Corcue — 2-Minute Live Judge Demo Script

**Opening Screen State:** Investigation Workspace loaded on **`v579l`** (`Ventricular Tachycardia`), `4-Case Demo Tour (Holdout Examples)` visible top-left, non-suppression safety banner pinned top.

---

### 0:00–0:15 — Problem & Non-Suppression Principle (Frame 1)
> "Bedside ICU monitors trigger frequent false arrhythmia alarms, yet automatically silencing alarms risks missing a fatal crisis. Corcue is a research prototype that **never suppresses bedside alarms** — instead, it inspects ECG alongside independent mechanical signals (`ABP` and `PLETH`) in the 300 seconds before the alarm."

### 0:15–0:40 — Case 1: Corroborating Genuine VT (`v579l`)
> "Looking at held-out recording **`v579l`**, both ECG leads (`II` at `138 bpm`, `V` at `134 bpm`) and arterial blood pressure (`ABP` at `126 bpm`, pulse pressure `28 mmHg`) remain coupled in the 10-second alarm onset window. Click **Evidence Comparison** — electrical and mechanical beats align directly, yielding **`Corroborating evidence`** (`Uncalibrated RF score 0.835`, original VT alarm unchanged)."

### 0:40–1:05 — Case 2: Pulse Contradicts False VT (`v179l`)
> "Now click step **`2. v179l`** in the tour. ECG shows noisy ventricular tachycardia morphology triggering an alarm, but independent `ABP` and `PLETH` maintain a regular `~79–80 bpm` perfusing pulse (`SQI 0.99`). Corcue surfaces **`Discordant evidence — manual review`** for clinician inspection while keeping the alarm active."

### 1:05–1:25 — Case 3: Honest Quality Abstention (`a185l`)
> "Click **`3. a185l`**. ECG pauses reach `~5s`, while `PLETH` is flatlined (`SQI 0.00`) and `ABP` is absent. Because independent confirmation is unavailable, Corcue abstains as **`Insufficient evidence — manual review`** rather than guessing."

### 1:25–1:45 — Case 4: Transparent Failure Mode (`v221l`) + Evidence Lab
> "Click **`4. v221l`** — one of **4 genuine holdout alarms missed** (`FN=4/141`, sensitivity **`97.16%`**, below our `99%` dev target). This is exactly why Corcue never suppresses alarms. Switching to **Evidence Lab**, you see all locked holdout numbers (`50.43%` false-alarm specificity, `97.16%` sensitivity, `3.20%` abstention) side-by-side with rare-class limits (`2/4` VF) and development-only ablation."

### 1:45–2:00 — Closing & Static/API Parity
> "In static deployment, judges replay precomputed `300s` predictions alongside the `60s` waveform strip with zero faked inference; locally, FastAPI runs exact `75,000`-sample parity against frozen artifacts."
