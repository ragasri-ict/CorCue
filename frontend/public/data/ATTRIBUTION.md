# Dataset Attribution for Exported Waveform Replay Artifacts

All waveform telemetry JSON excerpts under `frontend/public/data/cases/*.json` are derived from de-identified recordings in:

- **Dataset:** PhysioNet / Computing in Cardiology Challenge 2015 v1.0.0 (*Reducing false arrhythmia alarms in the ICU*)
- **Creators / Citation:** Clifford GD, Silva I, Moody B, Li Q, Kella D, Shahin A, Kooistra T, Perry D, Mark RG.
- **Persistent Identifier:** `DOI: 10.13026/c9fg-a467` (`https://physionet.org/content/challenge-2015/1.0.0/`)
- **Data License:** Open Data Commons Attribution License v1.0 (**ODC-By v1.0**)
- **Modifications Made:** Strictly truncated to pre-alarm windows (`[240.0, 300.0]s` for visualization, `[0.0, 300.0)s` for precomputed model features/predictions) with zero post-alarm samples included.
