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

### 1:25–1:45 — Challenge CorCue Stress Lab & External VTaC Transfer (`v133l`, `v1.3.0-exp`, `n=482` VTaC)
> "Now switch to **Challenge CorCue**: click step **`4. Sensor Failure`** (`All Pulsatile Removed`) and Corcue safely abstains across `100%` (`375/375`, `0` FNs). Then click step **`5. Unexpected ECG-Noise Failure`** on **`v133l`**: under `0.35 mV` ECG noise, clean pulsatile signals mask degraded ECG in frozen `v1.2.0` (`RF 0.651 -> 0.331`, holdout sensitivity `97.16% -> 81.56%`, `26/26` noisy FNs). Running live `300s` CPU inference and toggling Dev-designed **`Experimental v1.3.0-exp`** abstains conservatively. In **Evidence Lab §2**, we report untouched cross-hospital **VTaC v1.1** (`482` VT events / `226` patients: `94.89%` sensitivity, `35.36%` specificity, `AUROC 0.7670`), observational `WITH_ABP` (`57.58%` spec) vs `WITHOUT_ABP` (`21.60%` spec), and all `7` inspectable VTaC FNs."

### 1:45–2:00 — Evidence Passport, Clean Reproducibility & Closing
> "Every exported case (`43/43` static waveforms including all Challenge 2015 + VTaC FNs) works cleanly without faked inference, exports a printable **Evidence Passport**, and reproduces identically in an isolated clean Python venv (`verify_clean_repro.py --scope full`)."
