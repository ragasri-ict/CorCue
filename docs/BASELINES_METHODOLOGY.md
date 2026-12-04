# BASELINES_METHODOLOGY.md — Official Challenge 2015 Adaptation & Comparators

## 1. Attribution & Faithful Python Adaptation of Official Sample Entry
- **Source Reference:** Official PhysioNet / Computing in Cardiology Challenge 2015 sample entry (`challenge.m` v0.5, Qiao Li & Ikaro Silva, 2014–2015, GNU GPL v3.0, archived at `https://physionet.org/files/challenge-2015/1.0.0/entry.zip`).
- **Pre-Alarm Protocol Parity:** Inspects strictly `[284.0, 300.0)s` (the final `16` seconds immediately prior to alarm onset at `t = 300.0s`) at `250 Hz` (`<= 75,000` samples), with zero post-alarm data.

### Documented Adaptation Differences (Not Exact MATLAB Binary Equivalence)
1. **Sampling Rate & Peak Detector:** `challenge.m` downsamples waveforms to `125 Hz` via MATLAB `resample()` and runs C/MATLAB `wabp.m`. Our Python implementation (`scripts/run_baselines_extended.py`) runs natively at `250 Hz` using CorCue's vectorized SciPy bandpass filter (`0.5–8.0 Hz`) and adaptive `_detect_pulsatile_peaks()`.
2. **Signal Quality Index:** `challenge.m` calls MATLAB `jSQI.m` (ABP beat morphology/pressure rules) and `ppgSQI.m` (beat-template correlation). Our Python adaptation preserves `sqi_th = 0.90` and ABP `PP >= 20 mmHg` (`jSQI` `rangePP`), using CorCue's `_beat_template_sqi()`.
3. **Decision Thresholds Preserved Verbatim (`tolerance = 5 bpm`):**
   - `Asystole`: `max_rr < 4.0s`
   - `Bradycardia`: `low_5beat_hr - 5 > 40 bpm`
   - `Tachycardia`: `high_17beat_hr + 5 < 140 bpm`
   - `Ventricular_Tachycardia`: `hr_max + 5 < 100 bpm`
   - `Ventricular_Flutter_Fib`: `hr_max + 5 < 250 bpm`

## 2. Separation of Splits & Historical Literature Policy
- **Development (`*s`, `n = 375`) vs. Locked Holdout (`*l`, `n = 375`):** All baselines are reported separately by split inside `reports/baselines_comparison.json`.
- **No Hidden-Test Leaderboard Confusion:** Official historical Challenge 2015 leaderboard numbers came from PhysioNet's private hidden test set; CorCue compares strictly against algorithms executed directly under our audited pre-alarm split manifests (`*s` and `*l`).
