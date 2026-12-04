# CLINICAL_USABILITY_WALKTHROUGH.md — Voluntary Usability Protocol & Commercial Workflow

> **Important Disclosure:** As of this release (`a46019e`+), **no clinical user interviews or usability tests have yet been completed**. This document defines the **5-minute structured usability walkthrough protocol** prepared for volunteer ICU nurses, physicians, biomedical engineers, or clinical trainees, along with CorCue's intended **commercial research/quality workflow**. No testimonials or user feedback are fabricated.

---

## 1. Initial Commercial Workflow Positioning
- **Primary Near-Term Deployment Setting:** **Retrospective Alarm-Quality Investigation** for hospital **clinical engineering teams, central telemetry leadership, and ICU alarm-safety committees**.
  - Audits multi-parameter alarm logs across units/monitor vendors to surface chronic artifact leads, false VT clusters, and sensor degradation patterns.
- **Implemented vs. Future Scope:**
  - *Implemented Today:* Offline/static & FastAPI multi-signal pre-alarm (`300s`) evidence investigation, per-channel SQI/rate verification, Clinical Failure Atlas, external VTaC benchmark transfer view, and printable case Evidence Passport.
  - *Future Scope (Not Yet Built or Validated):* Prospective silent-mode ("shadow mode") hospital bedside integration via HL7/FHIR/MFER telemetry brokers and formal IRB-approved alarm-fatigue clinical trials.

---

## 2. Structured 5-Minute Voluntary Walkthrough Protocol

| Minute | Facilitator Prompt | Target Observation Criteria (Pass / Clarify) |
|---|---|---|
| **0:00–1:00** | *"Open CorCue and take 30 seconds on the default case (`v579l`) without help. What problem does this screen address, and does it silence bedside alarms?"* | Participant identifies the active `Ventricular Tachycardia` alarm, `ECG` + `ABP` traces, and states clearly that the bedside alarm remains **active / unsuppressed**. |
| **1:00–2:00** | *"Interpret the model state (`Corroborating evidence`), the uncalibrated RF score (`0.835`), and open `Evidence Comparison`."* | Participant distinguishes measured beat rates (`II`, `V`, `ABP`) from the uncalibrated RF score and does not call the score a clinical risk probability. |
| **2:00–3:15** | *"Click `3. a185l` (`Insufficient`) and locate uncertainty disclosures and signal quality."* | Participant immediately sees flatlined `PLETH` (`SQI 0.00`), missing `ABP` (`null`), and explains why Corcue abstains (`Insufficient evidence — manual review`). |
| **3:15–4:30** | *"Click `4. v221l` (`Missed True VT`) or open `Clinical Failure Atlas` in Evidence Lab."* | Participant locates the missed genuine alarm (`FN 4/141`, `97.16% < 99%` target) and articulates why clinicians must never treat discordance as proof of safety. |
| **4:30–5:00** | *"Open `Print / Export Evidence Passport`. Who is this tool built for today, and is it ready for autonomous ICU bedside use?"* | Participant recognizes it as a **retrospective clinical engineering / secondary review prototype**, not a validated autonomous medical device. |

---

## 3. Actual Observed Feedback Log
- *Pending voluntary clinician walkthrough scheduling prior to final submission; this section will record only consented, verbatim human observations.*
