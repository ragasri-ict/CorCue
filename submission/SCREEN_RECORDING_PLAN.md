# CorCue — 2-Minute Screen Recording Shot Plan

- **Resolution & Zoom:** `1440x900` (100% browser scale) on `https://corcue-icu.vercel.app` (or local `http://127.0.0.1:5173`), bookmarks hidden.
- **Audio:** Read [DEMO_SCRIPT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) cleanly against deliberate cursor pauses.

| Time | Scene / Click Action | What Must Be Legible On Screen |
|---|---|---|
| `0:00–0:15` | **Flagship Step 1 (`Challenge CorCue` -> `v579l` Clean):** Already open on landing! Show `CorCue — Beyond the beep.` header, non-suppression safety bar, ECG `138 bpm` + ABP `126 bpm`, `Corroborating evidence` (`RF 0.835`). | **60-Second Flagship Challenge Tour** bar, paired clean waveforms. |
| `0:15–0:30` | **Step 2 (`Next Step (2/4)` -> Sensor Corruption):** Drop `ABP`/`PLETH` on `v579l` -> `Insufficient evidence — manual review`. | `100%` (`375/375`, `0` FNs) cohort abstention table row. |
| `0:30–0:45` | **Step 3 (`Next Step (3/4)` -> `v133l` + `Run Live Runtime CPU Inference (300s)`):** Click live button; wait ~1–3s for `LIVE RUNTIME CPU INFERENCE · ... ms · 75,000 samples/ch` green pill. | ECG noise `SQI -> 0.29`, clean pulse `0.94`, `97.16% -> 81.56%` failure collapse (`26/26` masked FNs), live `200 OK` runtime provenance. |
| `0:45–1:00` | **Step 4 (`Next Step (4/4)` -> `Experimental v1.3.0-exp`):** Show Dev bilateral gate restoring `Insufficient evidence — manual review`. | Explicit Dev-only (`13 -> 1` FNs) / Holdout *post-hoc exploratory* disclosure. |
| `1:00–1:30` | **Workspace (`Investigation Workspace` tab -> `v179l`, `Evidence Comparison`, `Evidence Passport`):** Show `~79 bpm` clean `ABP`/`PLETH` contradicting noisy false-VT ECG + click **`Verify Full 300s (API)`** + open **`Evidence Passport`**. | Synchronized `60s` waveforms, per-channel SQI table, uncalibrated RF score, non-suppression guardrails. |
| `1:30–2:00` | **Monograph (`Evidence Lab` tab):** Show `§1` Holdout (`97.16%` / `50.43%` / `0.6522` vs Li & Silva `0.4087`), `§2` VTaC (`n=482`, `226` patients, `94.89%` sens, `WITH_ABP` `57.58%` vs `WITHOUT_ABP` `21.60%`, click `0fec9e_0108`), and `§6` Clean-Env Repro. | Complete honest metrics, `4` holdout + `7` VTaC FNs, `ODC-By v1.0` & `CC BY-SA 4.0` attributions. |
