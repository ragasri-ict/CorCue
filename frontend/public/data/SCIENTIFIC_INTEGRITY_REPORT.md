# CorCue — Scientific Integrity & Statistical Supplement Report

> **Auto-Generated Directly From Verified Artifacts (`scripts/compute_statistical_supplement.py`)**
> **Governance Notice:** Frozen model `corcue-hybrid-rf-v1.2.0` (pipeline SHA-256 `e8f0edaa...cb9fc`, threshold `0.3736`) and locked splits were never modified or re-tuned. CorCue is a **non-diagnostic research prototype** and **never suppresses bedside ICU alarms**.

---

## 1. Research Question
Can pre-alarm multi-signal synchronization across bedside ECG leads and independent pulsatile signals (`ABP`, `PLETH`) identify discordant false ICU arrhythmia alarms into `Discordant evidence — manual review` while preserving `Insufficient evidence — manual review` quality abstention and keeping all bedside alerts active?

## 2. Datasets, Inclusion Criteria & Splits
- **PhysioNet/CinC Challenge 2015 v1.0.0 (`DOI: 10.13026/c9fg-a467`, ODC-By v1.0):** `750` de-identified `250 Hz` recordings across 5 critical alarm categories (`Asystole`, `Bradycardia`, `Tachycardia`, `Ventricular_Tachycardia`, `Ventricular_Flutter_Fib`); `1,502/1,502` SHA-256 verified. Pre-alarm boundary enforced at `[0, 300.0)s` (`<= 75,000` samples/ch); all post-alarm `[300.0, 330.0]s` segments in `*l` excluded.
  - **Development (`*s`, `n = 375`):** `153` True / `222` False (`dev_short_manifest.csv`). Feature design, 5-fold CV, and nested 4-fold threshold selection (`tau = 0.3736`).
  - **Locked Holdout (`*l`, `n = 375`):** `141` True / `234` False (`holdout_long_manifest.csv`). Single evaluation post-freeze.
- **External Multi-Hospital Transfer (`PhysioNet VTaC v1.1`, `DOI: 10.13026/jg2e-tf67`, CC BY-SA 4.0):** `482` Ventricular Tachycardia alarms across **`226` unique ICU patient records** across 3 US hospitals & monitor vendors (`137` True / `345` False; `964/964` SHA-256 verified; zero tuning).

## 3. Model, Threshold & Signal Feature Schema
- **Model:** `corcue-hybrid-rf-v1.2.0` (`RandomForestClassifier` with `136` preprocessed columns from `74` multi-window ECG/PLETH/ABP features + `5` alarm categories; explicit non-imputed missingness booleans).
- **Decision Policy (`corcue/policy.py`):** Operating threshold `tau = 0.3736`, mandatory quality gate on missing/unusable pulsatile signal, and Asystole `>= 3.5s` physiological pause override.

## 4. Primary & External Results (with 95% Uncertainty Intervals)

| Cohort | N | TP / FP / TN / FN | Sensitivity (95% CI) | Specificity (95% CI) | PPV (95% CI) | NPV (95% CI) | AUROC (95% CI) | Challenge Score (95% CI) | Abstain (Coverage) |
|---|---:|---|---|---|---|---|---|---|---|
| **Ch. 2015 Holdout (`*l`)** | 375 | 137 / 116 / 118 / 4 | **97.16%** (`92.9–98.9%`) | **50.43%** (`44.1–56.8%`) | 54.15% (`48.0–60.2%`) | 96.72% (`91.9–98.7%`) | 0.9260 (`0.901–0.950`) | 0.6522 (`0.596–0.705`) | 3.20% (96.80%) |
| **External VTaC Test (`226` pts)** | 482 | 130 / 223 / 122 / 7 | **94.89%** (`91.0–98.3%`) | **35.36%** (`29.3–41.6%`) | 36.83% (`29.3–44.7%`) | 94.57% (`90.4–98.3%`) | 0.7670 (`0.711–0.824`) | 0.4941 (`0.434–0.553`) | 9.96% (90.04%) |

## 5. Paired Holdout Baseline Comparisons (`n = 375`, `2,000` Bootstrap Replicates, `seed = 42`)
- **vs. Li & Silva (2015) v0.5 Python Adaptation (`[284, 300)s`, Sens `72.34%`, Spec `49.15%`, Score `0.4087`, `FN=39`):** ΔSensitivity **`+24.82 pp`** (`95% CI [17.24, 32.58]`, McNemar `p=0.0`), ΔSpecificity **`+1.28 pp`** (`[-5.51, 8.51]`), ΔChallenge Score **`+0.2435`** (`[0.162, 0.3143]`).
- **vs. Deterministic Multi-Window Rule (`Baseline 1`, `FN=14`):** ΔSensitivity **`+7.09 pp`** (`[2.08, 12.23]`), ΔSpecificity **`+5.98 pp`** (`[-2.07, 13.62]`), ΔChallenge Score **`+0.1162`** (`[0.0437, 0.1843]`).
- **vs. `C0` Original HistGB (`v1.1.0`, `FN=2`, Spec `30.34%`):** ΔSensitivity **`-1.42 pp`** (`[-4.41, 1.41]`), ΔSpecificity **`+20.09 pp`** (`[13.84, 26.18]`, McNemar false alarms `p=0.0`), ΔChallenge Score **`+0.1039`** (`[0.0502, 0.1579]`).

## 6. Decision Trade-Off Per 100 Retrospective Alarms (Non-Suppressed Triage Context)
- **Challenge 2015 Holdout (`n = 375`):** Out of every `100` triggered alarms, **`64.3`** route as `Corroborating evidence` (`34.7` true + `29.6` false passthrough), **`31.5`** are true false alarms flagged `Discordant` (`118/375`), **`1.07`** are genuine alarms erroneously flagged `Discordant` (`4/375` total), and **`3.20`** require quality abstention (`12/375`).
- **External VTaC Test (`n = 482` / `226` patients):** Out of every `100` VT alarms, **`63.3`** (`[56.99, 69.17]`) are `Corroborating`, **`25.3`** (`[20.45, 30.6]`) are false VTs flagged `Discordant`, **`1.45`** (`7/482`) are genuine VTs missed (`FN=7`), and **`10.0`** abstain.

### Hypothetical Error-Cost Sensitivity Per 100 Alarms (`Cost = c*FN + FP`)
*Hypothetical retrospective decision-cost sensitivity ONLY (Cost = c*FN + FP per 100 alarms; c in {1, 5, 10, 20}). Zero clinical cost, time, or morbidity claim is implied. CorCue never suppresses bedside alarms.*

| Policy (Clean Holdout `n=375`) | FN / 100 | FP / 100 | `1:1` Cost | `5:1` Cost | `10:1` Cost | `20:1` Cost |
|---|---:|---:|---:|---:|---:|---:|
| Baseline 0 (Always Genuine) | 0.00 | 62.40 | 62.40 | 62.40 | 62.40 | 62.40 |
| Li & Silva v0.5 Adaptation | 10.40 | 31.73 | 42.13 | 83.73 | 135.73 | 239.73 |
| CorCue Frozen v1.2.0 (tau=0.3736) | 1.07 | 30.93 | 32.00 | 36.27 | 41.60 | 52.27 |
| Exp v1.3.0-exp (Post-Hoc Exploratory on Holdout) | 0.53 | 36.80 | 37.33 | 39.47 | 42.13 | 47.47 |
- **Stress Trade-Off:** Under 0.35 mV ECG noise on Holdout (375): Frozen v1.2.0 incurs FN=26, whereas post-hoc exploratory v1.3.0-exp reduces FN to 12 while abstaining on 220/375 episodes.

## 7. Calibration Honesty & Descriptive Operating-Point Audit
- RF outputs with `{0: 1.0, 1: 3.0}` class weighting are **uncalibrated operating scores** (`Brier = 0.1434` Holdout, `ECE = 0.1658`; `Brier = 0.2128` VTaC, `ECE = 0.2067`). No calibration model was fit on holdout.

## 8. External Generalization, Failure Atlas & Safety Mitigation
- **VTaC ABP Subgroup Split (`Observational Only`):** With ABP (`n=183`): Sens `90.20%`, Spec `57.58%`, FN `5`. Without ABP (`n=299`): Sens `97.67%`, Spec `21.60%`, FN `2`. Observational shift reflects hospital waveform availability and multi-monitor VT false prevalence (`71.58%`), not a causal ABP effect.
- **Inspectable Failure Atlases:** `4` Challenge 2015 FNs (`f543l`, `f545l`, `v221l`, `v815l`) + `7` External VTaC FNs, all inspectable live.
- **Synthetic Stress & Experimental Policy (`v1.3.0-exp`):** Across `9` holdout stress conditions, missing/flatlined pulse yields `100%` (`375/375`) abstention (`FN=0`). Under `0.35 mV` ECG noise (`[270, 300)s`), frozen `v1.2.0` drops sensitivity to `81.56%` (`26/26` FNs masked by clean pulse `SQI ~0.99` in `corcue/policy.py`). Separate Dev-designed `v1.3.0-exp` reduces Dev noisy FNs (`13 -> 1`) and exploratory Holdout (`26 -> 12`) while increasing noisy abstentions (`12 -> 220` exploratory Holdout).

## 9. CPU Latency, Limitations & Reproduction
- **Single-Episode CPU Latency (`n = 375`):** Median **`281.09 ms`** (p95 `513.93 ms`).
- **Key Limitations:** Missed 99% dev retention target (`97.16%` holdout), sparse holdout UF/Tachycardia cells (`2/4` VF sens, `0/5` Tachy spec), absent Challenge 2015 patient IDs, zero prospective clinician timing/workload validation.
- **Clean-Environment Verification:** `python scripts/verify_clean_repro.py --scope full` (`1,502/1,502` Challenge 2015 + `964/964` VTaC SHA-256 verified, `375/375` Holdout + `482/482` VTaC exact parity, `max_abs_score_diff = 0.0`), `python scripts/run_redteam_verification.py` (36 real post-alarm poisoning invariance checks & deterministic Dev RF retraining), and `python -m unittest discover -s tests -v` (`37/37` passed).
- **References:** PhysioNet Challenge 2015 (`DOI: 10.13026/c9fg-a467`, ODC-By v1.0); PhysioNet VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, CC BY-SA 4.0); Joint Commission Sentinel Event Alert #50 / NPSG.06.01.01; ECRI Top 10 Health Technology Hazards; Li & Silva (2015) `challenge.m` v0.5.
