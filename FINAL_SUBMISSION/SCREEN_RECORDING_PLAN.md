# CorCue — 105-Second Screen Recording Storyboard & Backup Plan

- **Target Duration:** `1:45` (`105 seconds`, squarely inside `90–120s` and exceeding Devpost `>= 60s` minimum; video file must be recorded manually by owner before submission — never claimed pre-recorded).
- **Resolution & Target:** `1440x900` @ 100% zoom on `https://corcue-icu.vercel.app`, bookmarks hidden.
- **Pre-Recording Checklist:** Clear cache/downloads, open `https://corcue-icu.vercel.app` (confirm green health / Step 3 live readiness), keep [DEMO_SCRIPT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) beside screen, attach [CORCUE_SUBTITLES.srt](file:///c:/Users/Lenovo/Projects/CorCue/submission/CORCUE_SUBTITLES.srt) for accessible YouTube/Loom captions.

| Timestamp | Visual Frame / Screen Action | Case / Metric Must Read Clearly |
|---|---|---|
| `0:00–0:15` | Title slate (`branding/corcue-presentation-cover.png`, 2s) -> Crossfade directly into **`Challenge CorCue`** (`v579l` Step 1 active). | `CorCue — Beyond the beep.`, non-suppression banner, pipeline brief (`ECG+ABP/PLETH [0,300s] -> SQI + 74 features + RF tau=0.3736`). |
| `0:15–0:32` | Click **`Next Step (2/4) ->`** (`v579l`, `all_pulsatile_removed`). | `Insufficient evidence — manual review`, `375/375` (`0` FNs) holdout abstention. |
| `0:32–0:55` | Click **`Next Step (3/4) ->`** (`v133l`, `ecg_gaussian_noise_30s`), click **`Run Live Runtime CPU Inference (300s)`** -> hold briefly on green live pill -> click **`Next Step (4/4) ->`** (`experimental_bilateral_v1_3`). | `LIVE RUNTIME CPU INFERENCE · ~500 ms · 75,000 samples/ch`, `97.16% -> 81.56%` (`26/26` FNs), then `v1.3.0-exp` rescuing FNs at **`220/375 (58.7%)`** abstention burden. |
| `0:55–1:12` | Click **`Investigation Workspace`** -> **`2. v179l`** -> **`Evidence Comparison`** -> click **`Evidence Passport`**. | Noisy ECG vs calm `79 bpm` pulse, `Discordant evidence — manual review`, **Evidence Passport** (`e8f0edaa...` SHA-256, `0.3736`). |
| `1:12–1:45` | Close modal -> click **`Evidence Lab`** -> scroll `§1` / `§1b` (Paired McNemar + calibration), `§2` (`VTaC n=482`, ABP subgroups), `§6` (36-record `0.0` leakage & `375/375` deterministic retraining) & close cleanly. | Honest `4` + `7` FNs, `+24.82 pp` paired boost (`p < 0.001`), `VTaC` `94.89%`/`35.36%`, `36`-record leakage `0.0`. *"CorCue. Beyond the beep."* |

## Backup Plan (If Live Network / PhysioNet Latency Spikes During Recording)
1. Use local host launcher (`.\start_corcue.ps1` -> `http://127.0.0.1:5173`) backed by pre-verified local WFDB recordings (`~300–500 ms` local live CPU execution), OR allow `https://corcue-icu.vercel.app` automatic **`Static Fallback Active`** mode without claiming live execution for static clips.
