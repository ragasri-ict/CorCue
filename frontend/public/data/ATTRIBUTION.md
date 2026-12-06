# Dataset Attribution for Exported Waveform Replay Artifacts

Exported pre-alarm waveform telemetry JSON excerpts under `frontend/public/data/cases/*.json` are derived strictly from public de-identified PhysioNet recordings across two separated datasets:

## 1. PhysioNet / CinC Challenge 2015 v1.0.0 (`39` Cases: `a*`, `b*`, `f*`, `t*`, `v*`)
- **Creators / Citation:** Clifford GD, Silva I, Moody B, Li Q, Kella D, Shahin A, Kooistra T, Perry D, Mark RG (*Computing in Cardiology* 2015; pp. 273–276).
- **Persistent Identifier:** `DOI: 10.13026/c9fg-a467` (`https://physionet.org/content/challenge-2015/1.0.0/`)
- **Data License:** Open Data Commons Attribution License v1.0 (**ODC-By v1.0**)
- **Modifications Made:** Strictly truncated pre-alarm (`[240.0, 300.0]s` rendered strip; `[0.0, 300.0)s` precomputed model features/predictions; zero post-alarm samples).

## 2. PhysioNet VTaC v1.1 (`7` External Failure Atlas VT FN Cases: `0fec9e_0108`, `10edeb_0036`, `2b2388_0079`, `3a2e14_0670`, `5934e6_0528`, `80742f_2076`, `888e8a_0127`)
- **Creators / Citation:** Lehman LH, Heldt T, Clifford GD, Mark RG (*VTaC: A Benchmark Dataset of Ventricular Tachycardia Alarms from ICU Monitors*, NeurIPS 2023).
- **Persistent Identifier:** `DOI: 10.13026/jg2e-tf67` (`https://physionet.org/content/vtac/1.1/`)
- **Data License:** Creative Commons Attribution-ShareAlike 4.0 International (**CC BY-SA 4.0**)
- **Modifications Made:** Predeclared deterministic 2-lead ECG adapter (`II, V, ...`) applied strictly pre-alarm (`[240.0, 300.0]s` rendered strip; `[0.0, 300.0)s` features; zero `[300, 360]s` post-alarm samples).

## 3. Synthetic Resilience Excerpts (`frontend/public/data/resilience_cases.json`)
- Synthetically corrupted in-memory derivatives of locked Challenge 2015 holdout (`*l`) recordings (`ODC-By v1.0`), generated deterministically for [Challenge CorCue](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_resilience_stress.py) without modifying original PhysioNet WFDB recordings.
