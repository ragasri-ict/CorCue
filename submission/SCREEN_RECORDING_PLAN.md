# Corcue — 2-Minute Screen Recording Shot Plan

- **Resolution & Zoom:** `1440x900` (100% browser scale), system notifications muted, bookmarks bar hidden.
- **Audio:** Clear dry voiceover reading [DEMO_SCRIPT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) directly against on-screen cursor highlights.

| Time | Scene / Click Action | What Must Be Clearly Legible On Screen |
|---|---|---|
| `0:00–0:20` | **1–3. Critical Alarm, Conflicting Evidence & Inspectable Score:** Show `v579l` (`Corroborating`, `RF 0.835`) & `v179l` (`Discordant`, ~79 bpm clean `ABP`/`PLETH` vs noisy ECG) + open `Evidence Comparison`. | Non-suppression banner, per-channel SQI/BPM table, uncalibrated RF score. |
| `0:20–0:45` | **4. Sensor Failure (`Challenge CorCue`):** Switch to **`Challenge CorCue`**, click step `4 Sensor Failure` (`v579l`, `All Pulsatile Removed`) -> `100%` abstention (`375/375`, `0` FNs). | Synchronized waveforms show pulse channels removed -> honest `Insufficient evidence — manual review`. |
| `0:45–1:15` | **5–6. Unexpected Failure & Measured Boundary:** Click step `5 Unexpected ECG-Noise Failure` (`v133l`, `0.35 mV` ECG noise): `RF 0.651 -> 0.331` (`26/26` holdout FNs masked by clean pulse, `97.16% -> 81.56%`). Click **`Run Live Runtime CPU Inference (300s)`**, then click step `6 Exp Gate (v1.3.0-exp)`. | Genuine runtime CPU inference latency, frozen code defect disclosure, and Dev-only `v1.3.0-exp` abstention rescue. |
| `1:15–1:40` | **7. External Clinical Dataset (`Evidence Lab`):** Switch to **`Evidence Lab`**, scroll `§2` VTaC (`n=482`, `226` patients, `94.89%` sens / `35.36%` spec), observational `WITH_ABP` vs `WITHOUT_ABP` table, and all `7` inspectable VTaC FNs (`Inspect waveform ->` on `0fec9e_0108`). | Real cross-hospital transfer drop, observational CIs, `CC BY-SA 4.0` VTaC attribution, static (`43/43`) vs local runtime parity. |
| `1:40–2:00` | **8. Exact Reproducibility & Closing:** Show `§6` Clean-Env Repro summary (`verify_clean_repro.py --scope full`: exact parity on Holdout `375`, VTaC `482`, Li & Silva baseline, Resilience) and open **`Evidence Passport`**. | Transparent research prototype, zero clinical claims, exact reproducibility. |
