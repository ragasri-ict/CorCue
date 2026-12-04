# VENTURE_BRIEF.md — CorCue Commercial & Adoption Strategy

> **Status Discipline:** CorCue is an audited **research and reliability investigation prototype**, not an FDA-cleared or CE-marked clinical monitoring device. This brief contains **zero fabricated market sizes, revenue figures, pilot hospitals, endorsements, or clinical workload claims**.

---

## 1. Established Clinical Demand (Authoritative Literature)
- **The Joint Commission (Sentinel Event Alert #50 & National Patient Safety Goal `NPSG.06.01.01`):** Identifies medical-device alarm fatigue as a nationwide patient safety hazard linked to clinician desensitization, disabled/silenced alarms, and sentinel events; published critical-care reviews cited by The Joint Commission and ECRI report **`72%` to `99%`** (commonly **`85%–99%`**) of hospital telemetry/ICU alarms are false or non-actionable, averaging **`150` to over `700` alarms per ICU bed per day**.
- **ECRI Institute (Top 10 Health Technology Hazards):** Repeatedly prioritizes missed/mismanaged clinical alarms as a top hospital technology hazard, emphasizing multi-parameter alarm management protocols and biomedical/clinical engineering telemetry audits under `NPSG.06.01.01`.

---

## 2. Positioning & Defensible Entry Wedge
- **Product Positioning:** **Critical Care Alarm Intelligence** — vendor-neutral secondary multi-signal evidence verification & AI reliability auditing, **never** automated alarm suppression or primary bedside monitoring.
- **Immediate Defensible Buyer & End User (Non-Diagnostic Research Wedge):**
  - **Primary Buyer / Champion:** Hospital **Biomedical / Clinical Engineering** departments, **Alarm Safety Committees** (mandated under `NPSG.06.01.01`), **Clinical AI Validation Teams**, and **Patient-Monitoring OEM R&D**.
  - **End User:** Telemetry nurse educators, ICU quality-improvement leads, central monitoring hub auditors, and medical-AI safety researchers reviewing alarm phenotypes retrospectively.
- **Why Incumbent Bedside Monitors Fall Short:** Proprietary vendor monitors compute vendor-locked single-parameter thresholds inside black-box firmware without exposing cross-channel electrical-vs-mechanical (`ECG + ABP + PLETH`) reliability evidence, quality-gate abstention audits, or failure-mode provenance across heterogeneous bedside hardware (`GE`, `Philips`, `Mindray`, `Nihon Kohden`).

---

## 3. Workflow Integration, Technical Fit & Barriers
- **Low-Friction Integration Path:** Consume exported de-identified waveform segments (`WFDB`, `HL7 aECG`, `MFER`, or standardized `250 Hz` `JSON`) from central monitoring gateways (`BedMasterEx` / HL7/FHIR telemetry archives) via CPU-only containerized microservices (`deploy/Dockerfile.api`, measured `281.09 ms` median latency, zero GPU cost).
- **Primary Output Into Existing Workflow:** Export standardized **Evidence Passports** & cohort **Failure Atlases** to ICU alarm-safety committees showing where false alarms are mechanically contradicted vs where sensor loss/ECG noise demands conservative abstention.
- **Adoption & Regulatory Barriers (Honest Assessment):**
  1. **Regulatory Classification:** Active bedside triage or alarm silencing would classify as Class II/III Software as a Medical Device (**SaMD** under FDA `510(k)` / De Novo), requiring multi-site prospective pivotal clinical trials. Launching initially as an **offline/retrospective quality-audit & research tool** avoids unverified bedside clinical risk while collecting site validation evidence.
  2. **Cross-Vendor Signal Heterogeneity:** Demonstrated directly by our external **VTaC v1.1** (`n=482` / `226` patients) drop in specificity (`50.43% -> 35.36%`) when moving across three hospitals lacking arterial lines (`WITHOUT_ABP = 62.0%` of episodes).
  3. **Safety Boundary Risk:** Demonstrated by our ECG-noise stress discovery (`corcue/policy.py` masking), proving continuous multi-sensor QA is mandatory before prospective shadows.

---

## 4. Phased Validation, Business Model & Pilot Study Design
- **Potential Commercial Model (Hypothetical Post-Validation):**
  1. **Hospital Clinical-Engineering Telemetry Audit SaaS / On-Prem License:** Annual per-ICU-unit analytics & NPSG.06.01.01 alarm-audit dashboard (`$0` GPU infrastructure footprint).
  2. **Monitoring OEM / Health-System AI Safety Benchmarking Suite:** Pre-deployment adversarial stress harness (`Challenge CorCue` style corruption & abstention certification).
- **Evidence Required Before Any Prospective Bedside Clinical Use:**
  1. **Shadow / Silent-Mode Prospective Study (`Stage 1`):** Stream live central-station waveforms in read-only shadow mode (hidden from clinicians) across 1–2 ICUs to measure false-alarm agreement, abstention burden under real electrode/motion artifacts, and zero interference with bedside alerting.
  2. **Human-Factors Clinician Timing Study (`Stage 2`):** Measure comprehension accuracy (`Corroborating` vs `Discordant` vs `Insufficient`), non-suppression safety adherence, and alarm review time vs existing strips (`CLINICAL_USABILITY_WALKTHROUGH.md`).
  3. **IRB-Approved Interventional / SaMD Clearance (`Stage 3`):** Only after prospective sensitivity retention, calibrated risk scores, and bilateral ECG+pulsatile gating meet clinical safety endpoints.
