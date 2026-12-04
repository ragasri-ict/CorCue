# CorCue — 2-Minute Screen Recording Storyboard & Backup Plan

- **Target Duration:** `2:10` (exceeds Devpost `>= 60s` requirement; video file itself is recorded manually by owner before submission — never claimed pre-recorded).
- **Resolution & Target:** `1440x900` @ 100% zoom on `https://corcue-icu.vercel.app`, bookmarks hidden.
- **Pre-Recording Checklist:** Clear cache/downloads, open `https://corcue-icu.vercel.app` (confirm green health / Step 3 live readiness), keep [DEMO_SCRIPT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) beside screen, attach [CORCUE_SUBTITLES.srt](file:///c:/Users/Lenovo/Projects/CorCue/submission/CORCUE_SUBTITLES.srt) for accessible YouTube/Loom captions.

| Timestamp | Visual Frame / Screen Action | Case / Metric Must Read Clearly |
|---|---|---|
| `0:00–0:15` | Title slate (`branding/corcue-presentation-cover.png`, 3s) -> Crossfade directly into **`Challenge CorCue`** (`v579l` Step 1 active). | `CorCue — Beyond the beep.`, non-suppression safety bar, `v579l` ECG `138 bpm` + ABP `126 bpm`. |
| `0:15–0:30` | Click **`Next Step (2/4) ->`** (`v579l`, `all_pulsatile_removed`). Cursor sweeps missing ABP/PLETH panel + `100%` abstention table row. | `Insufficient evidence — manual review`, `375/375` (`0` FNs) holdout abstention. |
| `0:30–0:50` | Click **`Next Step (3/4) ->`** (`v133l`, `ecg_gaussian_noise_30s`), then click **`Run Live Runtime CPU Inference (300s)`** -> hold 2s as green pill appears. | `LIVE RUNTIME CPU INFERENCE · ~500 ms · 75,000 samples/ch`, `97.16% -> 81.56%` (`26/26` masked FNs), RF Gini importances visible. |
| `0:50–1:05` | Click **`Next Step (4/4) ->`** (`experimental_bilateral_v1_3`). | Verdict flips back to `Insufficient evidence — manual review`; explicit Dev-only vs *post-hoc exploratory* disclosure. |
| `1:05–1:30` | Click **`Investigation Workspace`** -> **`2. v179l`** -> **`Evidence Comparison`** -> click **`Verify Full 300s (API)`** -> click **`Evidence Passport`**. | Noisy ECG vs calm `~79 bpm` pulse, `Live API (300s)`, upgraded **Evidence Passport** (`e8f0edaa...` SHA-256, `0.3736`, UTC timestamp, repro command). |
| `1:30–1:55` | Close modal -> click **`Evidence Lab`** -> scroll `§1` (Holdout), `§2` (`VTaC n=482`, `WITH_ABP` `57.58%` vs `WITHOUT_ABP` `21.60%`), click **`0fec9e_0108`** link briefly or hover -> scroll `§6` Repro & **`Download Scientific Report (.md)`**. | Honest `4` + `7` FNs, `+24.82 pp` paired boost over Li & Silva, `ODC-By` / `CC BY-SA 4.0`. |
| `1:55–2:10` | Return cleanly to **`CorCue — Beyond the beep.`** Challenge view or `corcue-presentation-cover.png`. | Venture audit positioning + closing line: *"CorCue. Beyond the beep."* |

## Backup Plan (If Live Network / PhysioNet Latency Spikes During Recording)
1. Use local host launcher (`.\start_corcue.ps1` -> `http://127.0.0.1:5173`) backed by pre-verified local WFDB recordings (`~300–500 ms` local live CPU execution), OR allow `https://corcue-icu.vercel.app` automatic **`Static Fallback Active`** mode without claiming live execution for static clips.
