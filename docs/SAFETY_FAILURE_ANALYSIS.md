# SAFETY_FAILURE_ANALYSIS.md — Severe ECG-Noise Failure Investigation & Experimental Mitigation

> **Governance Boundary:** Original frozen `corcue/policy.py` (`v1.2.0`, threshold `0.3736`) was **NOT** overwritten. Experimental mitigation `corcue/experimental_policy.py` (`v1.3.0-exp`) was designed solely on Development (`*s`) data; Holdout (`*l`) and VTaC checks below are labeled explicitly as **post-hoc exploratory analysis, NOT independent validation**.

## 1. Exact Root Cause in Frozen Code ([corcue/policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/policy.py#L72-L99))
1. In `assess_evidence_sufficiency(row)`, all three quality-abstention gates require `usable_puls_10 == 0`.
2. When synthetic Gaussian noise (`sigma = 0.35 mV`, `[270, 300)s`) destroys ECG readability across `II`/`V` while leaving `ABP` or `PLETH` clean (`usable_puls_10 >= 1`), `assess_evidence_sufficiency()` returns **`evidence_sufficient = True`**.
3. On Holdout `*l` (`n=375`), `ecg_gaussian_noise_30s` increased false negatives from **`4` -> `26`** (`97.16% -> 81.56%` sensitivity), and **`26/26` (`100%` if equal)** noisy-ECG FNs occurred in episodes where a clean pulsatile channel (`median SQI 0.990`) masked corrupted electrical ECG (`median SQI 0.337`).

## 2. Why Pulsatile Evidence Alone Never Excludes Ventricular Arrhythmia
- **Hemodynamically compensated VT / short onset bursts:** Early or moderate-rate monomorphic VT regularly drives peripheral `ABP`/`PLETH` pulsations (`100–150 bpm`) cleanly before pressure collapse.
- **2:1 Pulse Deficit / Coupling Divergence:** Fast electrical ventricular runs often perfuse every second beat cleanly, producing a calm `75–100 bpm` peripheral pulse despite ongoing VT.
- **Motion / Periodic Artifact:** Infusion pumps or cyclic oximeter motion yield high-SQI sinusoidal `PLETH` independent of cardiac electrical rhythm.
- Therefore, **unreadable ECG telemetry removes primary diagnostic confirmation** and must trigger conservative `Insufficient evidence — manual review`, never `Discordant evidence — manual review`.

## 3. Development-Only Results (`*s`, `n=375`) vs. Post-Hoc Exploratory Comparison

| Cohort & Policy (`<= 300.0s`) | Evaluation Status | Sens | Spec | FN | Abstain | Score |
|---|---|---:|---:|---:|---:|---:|
| **Dev `*s` Clean — Frozen `v1.2.0`** | Dev Baseline | 100.00% | 63.51% | 0 | 17 | 0.7840 |
| **Dev `*s` Clean — Exp `v1.3.0-exp`** | **Dev Policy Design** | 100.00% | 56.31% | 0 | 38 | 0.7413 |
| **Dev `*s` ECG Noise — Frozen `v1.2.0`** | Dev Stress | 91.50% | 80.63% | 13 | 17 | 0.7471 |
| **Dev `*s` ECG Noise — Exp `v1.3.0-exp`** | **Dev Mitigation Test** | 99.35% | 30.18% | 1 | 233 | 0.5778 |
| **Holdout `*l` Clean — Exp `v1.3.0-exp`** | *Post-Hoc Exploratory Only* | 98.58% | 41.03% | 2 | 41 | 0.6136 |
| **Holdout `*l` ECG Noise — Frozen `v1.2.0`** | Frozen Stress | 81.56% | 73.93% | 26 | 12 | 0.6013 |
| **Holdout `*l` ECG Noise — Exp `v1.3.0-exp`** | *Post-Hoc Exploratory Only* | 91.49% | 29.49% | 12 | 220 | 0.4681 |
| **External VTaC (`n=482`) — Exp `v1.3.0-exp`** | *Post-Hoc Exploratory Only* | 94.89% | 31.88% | 7 | 66 | 0.4706 |

**Conservative Operational Conclusion:** Because `v1.3.0-exp` was authored after observing the frozen Holdout stress flaw, its Holdout and VTaC runs are strictly **post-hoc exploratory diagnostics** rather than prospective validation. CorCue keeps frozen `v1.2.0` intact as the primary reported model, exposes `v1.3.0-exp` explicitly as an interactive research mitigation toggle in **Challenge CorCue**, and retains conservative manual-review wording (`Signal disagreement never establishes alarm absence; original bedside alarms stay active`).
