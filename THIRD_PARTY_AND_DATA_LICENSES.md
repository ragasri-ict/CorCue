# CorCue — Multi-License Attribution, Redistribution & Brand Separation Notice

> **Safety & Non-Warranty Summary:** CorCue is a retrospectively evaluated research prototype — **not** a clinically validated or FDA-cleared medical device. In accordance with Sections 15 and 16 of [LICENSE](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE) (GNU GPL v3.0), this software is provided **WITHOUT WARRANTY OF ANY KIND** and **never suppresses, mutes, dismisses, or delays bedside ICU alarms**.

---

## 1. Software Code License (`GNU GPL v3.0`)
All software source files in this repository (`corcue/`, `frontend/src/`, `scripts/`, `tests/`, `api/`) are licensed under the **GNU General Public License v3.0** ([LICENSE](file:///c:/Users/Lenovo/Projects/CorCue/LICENSE)), ensuring complete combined-work compatibility with the upstream PhysioNet baseline adaptation in [scripts/run_baselines_extended.py](file:///c:/Users/Lenovo/Projects/CorCue/scripts/run_baselines_extended.py).

- **Original Software Copyright:** `Copyright (C) 2026 G Ragasri (ragasri-ict)`
- **Upstream Adapted Sample Entry (`scripts/run_baselines_extended.py`):** Adapted cleanly from `challenge.m` v0.5 (`PhysioNet / Computing in Cardiology Challenge 2015`, `https://physionet.org/files/challenge-2015/1.0.0/entry.zip`), `Copyright (C) 2014–2015 Qiao Li and Ikaro Silva` (GNU GPL v3.0). Modifications: native 250 Hz SciPy bandpass + adaptive peak detection, beat-template correlation SQI + ABP PP threshold, and strict split manifest enforcement (`Dec 2026`).
- **Corresponding Source:** Full Python and React/TypeScript source, dependency manifests ([requirements.txt](file:///c:/Users/Lenovo/Projects/CorCue/requirements.txt), [requirements-pinned.txt](file:///c:/Users/Lenovo/Projects/CorCue/requirements-pinned.txt), [frontend/package.json](file:///c:/Users/Lenovo/Projects/CorCue/frontend/package.json)), and build configs are included in full.

### Verified Software Dependency Compatibility (All GPL-3.0 Compatible)
- **Python Runtime:** `numpy` (`BSD-3-Clause`, `0BSD`, `MIT`, `Zlib`, `CC0-1.0`), `scipy` (`BSD-3-Clause` + bundled runtime with `GPL-3.0-or-later WITH GCC-exception-3.1`), `pandas` (`BSD-3-Clause`), `scikit-learn` (`BSD-3-Clause`), `joblib` (`BSD-3-Clause`), `wfdb` (`MIT`), `fastapi` (`MIT`), `uvicorn` (`BSD-3-Clause`), `pydantic` (`MIT`), `requests` (`Apache-2.0`), `httpx` (`BSD-3-Clause`), `starlette` (`BSD-3-Clause`), `anyio` (`MIT`).
- **Frontend:** `react`, `react-dom` (`MIT`).

---

## 2. Separate Dataset-Derived Artifacts & Model Redistribution Verification
Dataset-derived files and serialized machine-learning artifacts are governed by their respective data licenses—**not** relicensed under GNU GPL v3.0—and raw PhysioNet WFDB recordings (`data/raw/`, `data/external_vtac/raw_test/`) are **never** redistributed in Git or deployment bundles:

| Artifact Path(s) | Upstream Source & Citation | Applicable License | Redistribution Verification |
|---|---|---|---|
| `frontend/public/data/cases/` (`39` Ch2015 JSONs) & `resilience_cases.json` | PhysioNet/CinC Challenge 2015 v1.0.0 (`DOI: 10.13026/c9fg-a467`, Clifford et al., 2015) | **ODC-By v1.0** | Permitted with full database attribution ([ATTRIBUTION.md](file:///c:/Users/Lenovo/Projects/CorCue/frontend/public/data/ATTRIBUTION.md)); truncated strictly `[0, 300.0)s`, zero PHI. |
| `models/final_corcue_v1/model_pipeline.joblib` & `c0_comparator_pipeline.joblib` | Trained strictly on Ch2015 Dev (`*s`, `n=375`) pre-alarm summary features | **ODC-By v1.0 Produced Work** (+ scikit-learn inference under GPL-3.0 repo) | Permitted under ODC-By v1.0 Section 4.4 with dataset attribution; contains zero raw physiological waveforms and zero VTaC data. |
| `frontend/public/data/cases/` (`7` VTaC JSONs) & VTaC reports | PhysioNet VTaC v1.1 (`DOI: 10.13026/jg2e-tf67`, Lehman et al., NeurIPS 2023) | **CC BY-SA 4.0** (ShareAlike) | Permitted under CC BY-SA 4.0 with creator attribution, modification notice (`2-lead deterministic adapter`, `[0, 300.0)s`), DOI link, and preserved ShareAlike notice. Zero VTaC training use. |

---

## 3. Separate Branding Rights Notice
Approved brand artwork in `branding/` and `frontend/public/brand/` (`CorCue` — *Beyond the beep.*, approved `C/Q` monogram in `branding/corcue-approved-logo.png`, derived lockups and social covers listed in [BRAND_GUIDE.md](file:///c:/Users/Lenovo/Projects/CorCue/branding/BRAND_GUIDE.md)) remains original owner artwork and is **strictly separate** from both GNU GPL v3.0 software code and PhysioNet datasets. Permission to display these marks does not imply endorsement by PhysioNet, MIT, or dataset authors.
