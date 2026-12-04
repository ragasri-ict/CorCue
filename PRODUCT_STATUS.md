# PRODUCT_STATUS.md — Corcue Prototype Readiness & Status

**Product**: Corcue — Vendor-Neutral Secondary ICU Arrhythmia Alarm Evidence Verification  
**Status**: **Research Prototype Complete** (Frozen Intelligence Engine + FastAPI Backend + React/TS/Vite Clinical Workstation + Evidence Lab)  
**Disclaimer**: *Research prototype for recorded alarm investigation. Not validated for clinical use. Does not suppress, replace or change the urgency of original alarms.*

---

## Working Components
1. **Signal Intelligence & Frozen Model (`corcue-hybrid-rf-v1.2.0`)**:
   - Deterministic multi-window (`10s / 15s / 30s / 60s`) pre-alarm extraction strictly bounded to `<= 300.0 s` ([corcue/signals.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/signals.py)).
   - Transparent 3-state uncertainty policy with Asystole onset-pause safety guard and explicit abstention ([corcue/policy.py](file:///c:/Users/Lenovo/Projects/CorCue/corcue/policy.py)).
   - Frozen pipeline & configuration ([models/final_corcue_v1/](file:///c:/Users/Lenovo/Projects/CorCue/models/final_corcue_v1/model_config.json), threshold `0.3736`, pre-holdout Git commit `a678f73eced3e3576814737e65574881daf271d5`).
2. **FastAPI Inference Service (`corcue/api.py`)**:
   - `GET /api/v1/health` and `POST /api/v1/verify-alarm` implementing [docs/INFERENCE_CONTRACT.md](file:///c:/Users/Lenovo/Projects/CorCue/docs/INFERENCE_CONTRACT.md) and verified live against Vite proxy and `TestClient`.
3. **Clinical Investigation Workspace (`frontend/`)**:
   - 32 exported recorded PhysioNet cases (`28` dev `*s` + `4` post-evaluation selected demonstration `*l` cases: `v579l`, `v179l`, `a185l`, `v221l`) with native `250 Hz` waveforms.
   - Multisignal Strip viewer, Signature **Evidence Comparison** (Electrical vs. Mechanical overlay), synchronized crosshair, `10s / 30s / 60s` windows, drag-to-zoom/pan, beat/pulse markers, explicit missing/NaN indicators, and live FastAPI verification toggle.
4. **Scientific Evidence Lab (`frontend/src/components/evidence/EvidenceLab.tsx`)**:
   - Artifact-driven report covering Research Overview, Locked Holdout Results (`TP=137, FP=116, TN=118, FN=4`, `Sens=97.16%`, `Spec=50.43%`, `Score=0.6522`, `AUROC=0.9260`), Development Baseline & Ablation comparisons, Failure Analysis with direct case links, and Reproducibility provenance.

## Known Scientific & Product Limitations
- Holdout retention (`97.16%`) fell short of the `99%` development target (`4` FNs: `f543l`, `f545l`, `v221l`, `v815l`).
- `Ventricular_Flutter_Fib` sensitivity is `2/4` (`50.0%`) due to only `2` true VF cases in dev; `Tachycardia` false-alarm specificity is `0/5` (`0.0%`).
- No patient IDs exist within PhysioNet Challenge 2015 headers for within-subset clustering adjustment.
- Static build relies on exported JSON cases in `frontend/public/data/`; live arbitrary-record upload/inference requires running the local FastAPI backend (`uvicorn corcue.api:app --port 8000`).
