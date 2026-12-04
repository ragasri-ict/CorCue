# SOURCES.md — Verified References & Provenance

All citations, URLs, dataset documentation, and library attributions will be recorded here only after direct verification.

## Primary Dataset
- **PhysioNet/Computing in Cardiology Challenge 2015 (v1.0.0)**: *Reducing False Arrhythmia Alarms in the ICU*
  - Authors: Gari D. Clifford, Ikaro Silva, Benjamin Moody, Roger Mark (Published Feb. 15, 2015)
  - URL: https://physionet.org/content/challenge-2015/1.0.0/
  - DOI (v1.0.0): `10.13026/c9fg-a467`
  - Dataset License: Open Data Commons Attribution License v1.0 (ODC-By v1.0) (website metadata); sample entry code in root `LICENSE.txt` is GNU GPL v3.
  - Primary Citation: Clifford GD, Silva I, Moody B, Li Q, Kella D, Shahin A, Kooistra T, Perry D, Mark RG. *The PhysioNet/computing in cardiology challenge 2015: reducing false arrhythmia alarms in the ICU*. Computing in Cardiology 2015; pp. 273–276. https://www.cinc.org/archives/2015/pdf/0273.pdf
  - Verified Documentation Facts (`data/meta/doc_text.txt`):
    - Public training set: 750 labelled recordings (hidden test set: 500 recordings, private).
    - Population separation: Training set divided into two subsets of mutually exclusive patient populations — 50% "real-time" (5 minutes / 300 s, ending at alarm) and 50% "retrospective" (5 min 30 s / 330 s, including 30 s post-alarm).
    - Patient grouping note: Up to 3 alarms per category from any given patient, at least 5 minutes apart; individual patient identifiers are not expected to be exposed in filenames (to be verified in `.hea` audit).
    - Alarm timing: Alarm triggered at 5:00 (300 s); event onset within 10 s prior to alarm (4:50–5:00 / 290–300 s) per ANSI/AAMI EC13.
    - Adjudication: Reviewed by >= 2 expert annotators with >= 2/3 majority agreement (`true`, `false`; `impossible to tell` excluded).
    - 5 Alarm Categories: `Asystole` (no QRS >= 4 s), `Bradycardia` (HR < 40 bpm for 5 consecutive beats), `Tachycardia` (HR > 140 bpm for 17 consecutive beats), `Ventricular_Tachycardia` (>= 5 ventricular beats with HR > 100 bpm), `Ventricular_Flutter_Fib` (fibrillatory/flutter/oscillatory waveform >= 4 s).
    - Signal specifications: 12-bit, 250 Hz, FIR bandpass [0.05–40 Hz] + mains notch filter; 2 ECG leads + >= 1 pulsatile waveform (`PLETH` and/or `ABP`, plus possible other channels).

## External Validation Dataset (Cross-Hospital VT Transfer)
- **PhysioNet VTaC v1.1**: *A Benchmark Dataset of Ventricular Tachycardia Alarms from ICU Monitors*
  - Authors: Li-wei H. Lehman, Thomas Heldt, Gari D. Clifford, Roger G. Mark (NeurIPS 2023)
  - URL: https://physionet.org/content/vtac/1.1/
  - DOI (v1.1): `10.13026/jg2e-tf67`
  - Dataset License: Creative Commons Attribution-ShareAlike 4.0 International (**CC BY-SA 4.0**)
  - Verified Split & Parity (`benchmark_data_split.csv`, `SHA256SUMS.txt`): Official `test` partition holds `482` annotated VT alarm events across `226` patient records (`137` True / `345` False), recorded at `250 Hz` (`90,000` samples = `360s`, alarm onset `75,000` = `300.0s`), truncated strictly pre-alarm at `[0, 300.0)s`.

## Official Comparator Reference
- **Challenge 2015 Sample Entry (`challenge.m` v0.5)**: Qiao Li & Ikaro Silva (2014–2015), GNU GPL v3.0, archived at https://physionet.org/files/challenge-2015/1.0.0/entry.zip — Python 250 Hz adaptation documented in [docs/BASELINES_METHODOLOGY.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/BASELINES_METHODOLOGY.md).

## Software & Algorithms
- **Python 3.11.9** (`py -3.11`)
- **wfdb (5.17.0)**: Official PhysioNet WFDB Python package for reading `.hea`/`.dat`/`.mat` records (`rdrecord`).
- **scipy (1.17.1) & numpy (2.4.6)**:
  - Zero-phase Butterworth SOS bandpass filtering (`scipy.signal.butter`, `sosfiltfilt`).
  - Pan-Tompkins-inspired ECG QRS energy envelope (5–20 Hz bandpass, derivative, squaring, 120 ms moving-window integration, refractory peak detection) — adapted from Pan J & Tompkins WJ, *A Real-Time QRS Detection Algorithm*, IEEE Trans Biomed Eng 1985;32(3):230–236.
  - Pulsatile systolic peak detection (0.5–8 Hz bandpass + IQR-scaled prominence peak finding).
  - Beat-template morphology Signal Quality Index (SQI): median Pearson correlation of detected beats against median beat template (inspired by Li Q, Mark RG, Clifford GD, *Robust heart rate estimation from multiple asynchronous noisy sources using signal quality indices and a Kalman filter*, Physiol Meas 2008;29:15, and Orphanidou C et al., *Signal-quality indices for the electrocardiogram and photoplethysmogram*, IEEE J Biomed Health Inform 2015).
  - Welch power spectral density (`scipy.signal.welch`) for 3–9 Hz VF/flutter spectral power ratio.
- **scikit-learn (1.9.1)**: `SimpleImputer(add_indicator=True)`, `StandardScaler`, `LogisticRegression`, `StratifiedKFold`, `confusion_matrix`.
- **pandas (3.1.2), matplotlib (3.11.2), neurokit2 (0.3.0), requests (2.34.2)**.
