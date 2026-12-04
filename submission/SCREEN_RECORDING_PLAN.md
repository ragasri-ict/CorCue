# Corcue — 2-Minute Screen Recording Shot Plan

- **Resolution & Zoom:** `1440x900` (100% browser scale), system notifications muted, bookmarks bar hidden.
- **Audio:** Clear dry voiceover reading [DEMO_SCRIPT.md](file:///c:/Users/Lenovo/Projects/CorCue/submission/DEMO_SCRIPT.md) directly against on-screen cursor highlights.

| Time | Scene / Click Action | What Must Be Clearly Legible On Screen |
|---|---|---|
| `0:00–0:15` | Hold on default **`v579l`** landing state; trace cursor slowly across top `SECONDARY EVIDENCE ONLY` banner and 3 synced strips (`II`, `V`, `ABP`). | Problem statement + non-suppression safety strip + **`Corroborating evidence`**. |
| `0:15–0:40` | Click **`Evidence Comparison`** button; switch ECG Lead dropdown **`II` -> `V`**. Move cursor inside `[290, 300]s` EC13 band. | Aligned beats, `II: 138 bpm` vs `V: 134 bpm`, `ABP: 126 bpm (SQI 0.99)`. |
| `0:40–1:05` | Switch back to **`Multisignal Strips`**, click **`v179l`** in top-left **4-Case Demo Tour**. | Noisy ECG vs clean regular `ABP`/`PLETH` (`~79–80 bpm`), **`Discordant evidence — manual review`**. |
| `1:05–1:25` | Click **`a185l`** in Demo Tour; highlight flatlined `PLETH` channel (`0.00 SQI`). | **`Insufficient evidence — manual review`** + `PLETH flatline / ABP null`. |
| `1:25–1:45` | Click **`v221l`**, inspect right panel (`RF score 0.322 < 0.3736`), then click **`Evidence Lab`** tab. Scroll briefly to show SVG chart, Limitations callout, and `2/4 VF` breakdown. | Honest disclosure of `97.16%` sens (`4` missed true alarms, below `99%` target) & `50.43%` spec. |
| `1:45–2:00` | Click **`Inspect v221l ->`** link in Failure Analysis to jump seamlessly back into the waveform workspace (`Input & Replay Provenance` box showing `300s` inference vs `60s` display & `ODC-By v1.0`). | Provenance separation & static vs live API honesty. |
