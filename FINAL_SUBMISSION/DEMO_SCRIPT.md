# CorCue — Concise Judge Narration Script (1:45 / 105s)

- **Target Runtime:** `1:45` (`105 seconds` — squarely inside `90–120s`; actual `.mp4` screen capture must be recorded on the live app prior to submission).
- **Live URL:** `https://corcue-icu.vercel.app` (landing directly on **Guided Clinical Demo**).

---

### `[0:00–0:15]` Problem, Non-Suppression Rule & Pipeline Architecture
> "Bedside ICU monitors trigger over 150 alarms per bed per day, with 72 to 99 percent false—yet silencing critical alarms can be fatal. **CorCue** is a secondary verification system that **never suppresses an alarm**. It inspects strictly pre-alarm ECG alongside arterial pressure and pulse oximetry (`[0, 300.0)s` at `250 Hz`), combining signal-quality gating, `74` cross-channel features, and a frozen Random Forest (`tau = 0.3736`)."

### `[0:15–0:32]` Guided Demo Stages 1–2 — Clean Evidence & Sensor Dropout (`v579l`)
- **Action:** Show **Guided Demo** (`v579l` Stage 1), then click **`Next stage`**.
> "In **Guided Demo**, genuine VT episode **`v579l`** aligns `138 bpm` ECG with `126 bpm` ABP for **`Corroborating evidence`** (`RF 0.835`). Clicking **Next stage** strips all pulsatile channels—our frozen gate immediately routes **`100%`** (`375/375`, `0` false negatives) of holdout alarms to **`Insufficient evidence — manual review`**."

### `[0:32–0:55]` Stages 3–4 — Exposing ECG-Noise Failure (`v133l`) & Mitigation Burden (`v1.3.0-exp`)
- **Action:** Click **`Next stage`** to **Stage 3 (Severe ECG noise)**, click **`Run Live CPU (300s)`**, then click **`Next stage`** to **Stage 4 (Experimental mitigation)**.
> "Next we stress our own model: injecting `0.35 mV` ECG noise on **`v133l`** ruins ECG quality (`SQI 0.29`), yet clean arterial pulse (`SQI 0.94`) tricks frozen `v1.2.0` into skipping abstention—collapsing holdout sensitivity **`97.16%` to `81.56%`** (`26/26` masked false negatives). Live serverless CPU inference verifies all `75,000` samples on recorded telemetry. Switching to **Stage 4 (Experimental `v1.3.0-exp`)** rescues noisy Dev false negatives (`13 -> 1`, post-hoc Holdout `26 -> 12`), transparently exposing a `58.7%` (`220/375`) noisy abstention burden."

### `[0:55–1:12]` Investigation Workspace & Audit Passport (`v179l`)
- **Action:** Switch in the left sidebar to **`Investigation Workspace`** -> **`v179l`** -> **`Evidence Comparison`** -> click **`Export Audit Passport`**.
> "In **Investigation Workspace**, false VT **`v179l`** contrasts noisy ventricular ECG with a stable `79 bpm` pulse, flagging **`Discordant evidence — manual review`** while keeping the bedside alarm active, and exporting an auditable **Evidence Passport**."

### `[1:12–1:45]` Evidence Lab & Methodology: Held-Out Stats, VTaC Transfer & Reproducibility
- **Action:** Switch to **`Evidence Lab`** (`Holdout & Baselines` + `External VTaC`), then click **`Methodology`** in the left sidebar (`Ablation & Repro`).
> "On locked Challenge 2015 holdout (`n=375`), `v1.2.0` retains **`97.16%`** genuine alarms (`4` inspectable misses—honestly below our 99% target) and flags **`50.43%`** false alarms, beating an adapted Li & Silva baseline by `+24.82 pp` sensitivity (`McNemar p < 0.001`). Evaluated untouched across **`482`** VT events (`226` patients, 3 US hospitals) in **VTaC v1.1**, sensitivity holds at **`94.89%`** (`35.36%` specificity; `57.58%` with ABP vs `21.60%` without)—strictly retrospective uncalibrated analysis with **`0.0`** post-alarm feature leakage (`36` records), `375/375` deterministic retraining parity, and clean-venv reproduction. **CorCue. Beyond the beep.**"
