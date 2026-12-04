# External Clinical Transfer Validation — PhysioNet VTaC v1.1 Test Split

> **Scope & Safety Disclosure:** Retrospective external cross-hospital transfer evaluation of **frozen** `corcue-hybrid-rf-v1.2.0` (`threshold = 0.3736`) on VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, CC BY-SA 4.0). Zero retraining, recalibration, or threshold tuning occurred. This is **NOT** prospective clinical validation.

## 1. Dataset Verification & Adapter Rules ([external_protocol.json](file:///c:/Users/Lenovo/Projects/CorCue/data/external_vtac/external_protocol.json))
- **Evaluated Cohort:** Official VTaC v1.1 `test` split — **482** VT alarm episodes across **226** distinct patient records from three US hospitals and three monitor vendors (`True=137`, `False=345`, prevalence `28.42%`).
- **Attempted / Loaded / Failed:** `482` attempted, `482` loaded, `0` load failures, `0` feature-extraction failures.
- **Predeclared Adapter (Zero Ground-Truth Peeking):** Strict `[0, 300.0)s` truncation (`75,000` samples @ `250 Hz`; post-alarm `[300, 360]s` excluded), `alarm_type = "Ventricular_Tachycardia"`, alias normalization (`PPG->PLETH`, `ART->ABP`), deterministic 2-lead ECG selection priority (`II, V, V1, ...`). Notice VTaC stores `PLETH` units as `'mV'` instead of `'NU'`; CorCue's normalized template-correlation SQI operates scale-invariantly across units.

## 2. External VTaC Test vs. Challenge 2015 VT Holdout Comparison

| Metric | Challenge 2015 Holdout VT-Only (`n=172`) | External VTaC v1.1 Test (`n=482`, `226` Patients, 95% Patient-Clustered CI) |
|---|---:|---|
| True / False Prevalence | `44 / 128` (`25.58%`) | `137 / 345` (`28.42%`) |
| **Sensitivity (True VT Retention)** | **`95.45%`** (`42/44`, `FN=2`) | **`94.89%`** (`130/137`, `FN=7`) `[0.9097, 0.9828]` |
| **Specificity (False VT Flagged)** | **`49.22%`** (`63/128`) | **`35.36%`** (`122/345`) `[0.2929, 0.4164]` |
| **AUROC** | `0.8594` | `0.7670` `[0.7105, 0.8235]` |
| **PPV / NPV** | `39.25%` / `96.92%` | `36.83%` `[0.2927, 0.4467]` / `94.57%` `[0.9037, 0.9829]` |
| **Weighted Challenge Score** | `0.5833` | `0.4941` `[0.4345, 0.5528]` |
| **Brier Score (Uncalibrated RF)** | `0.1722` | `0.2128` |
| **Abstention (`Insufficient evidence`)** | `2.33%` (`4/172`) | `9.96%` (`48/482`) `[0.0589, 0.146]` |

## 3. Subgroup Diagnostic & Distribution-Shift Analysis
- **With ABP (`n=183`):** Sens `90.20%`, Spec `57.58%`, FN `5`.
- **Without ABP (`n=299`):** Sens `97.67%`, Spec `21.60%`, FN `2`.
- **Interpretation:** VTaC evaluates pure `Ventricular_Tachycardia` across three new US hospitals, monitor vendors, and signal filtering/scaling characteristics (`4` ECG leads vs `2` in Challenge 2015). Any shift between Challenge 2015 VT (`n=172`) and VTaC (`n=482`) reflects genuine cross-hospital/vendor domain shift plus multi-lead channel adapter constraints — confirming why frozen thresholds cannot be assumed portable without site recalibration and why bedside alarms must remain unsuppressed.
