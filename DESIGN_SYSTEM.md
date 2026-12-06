# DESIGN_SYSTEM.md — Corcue Clinical Telemetry & Evidence Lab Design System

## 1. Unified Clinical Research Architecture
CorCue unifies **Challenge CorCue**, **Investigation Workspace**, and **Evidence Lab** around a cohesive medical-instrument palette governed by shared CSS custom properties ([frontend/src/styles/tokens.css](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/styles/tokens.css)):

### Warm Porcelain Chrome · Deep Clinical Navy Telemetry · Clinical Teal Accents
- **Workstation & Paper Surfaces**: `#f6f7f9` / `#f8f7f4` warm clinical porcelain, `#ffffff` crisp structural panels, `#f1f5f9` muted tonal bands, `#dce3ec` / `#cbd5e1` hairline rules (`4px–8px` radii).
- **Deep Clinical Navy Waveform Canvas (`#0b1626`)**: Synchronized `ECG`, `ABP`, and `PLETH` traces render inside `#0b1626` monitor frames with `rgba(226, 232, 240, 0.09)` grid lines.
- **Clinical Teal & Brand Accents**: `#0f766e` (`#0d9488`) primary clinical action/telemetry focus alongside `#0f172a` clinical navy active tabs and `#780c1d` Deep Maroon brand accent (`#1d1b1b` Carbon Black).
- **Telemetry Trace Colors (Preserved Semantic Meaning)**:
  - Primary ECG (`II`, etc.): `#2ee59d`
  - Secondary ECG (`V`, etc.): `#76d7b0`
  - Photoplethysmogram (`PLETH`): `#38bdf8`
  - Arterial Blood Pressure (`ABP`): `#fb7185`
  - Respiration (`RESP`): `#94a3b8`
  - Alarm Trigger (`300.0s`): `#ef4444` vertical rule
  - ANSI/AAMI EC13 Onset Band (`[290, 300]s`): `rgba(245, 158, 11, 0.14)` tint
- **Functional Telemetry Preservation:** Approved brand maroon/black apply strictly to brand lockups, chrome hairlines, and editorial headings; ECG, mechanical perfusion, and safety/warning indicators never change merely to match decorative branding.

## 2. Typography & Numeric Precision
- **UI & Prose**: `IBM Plex Sans` (`12.5px` dense workspace, `13px` editorial body)
- **Editorial Headings**: `Source Serif 4` (`26px` masthead, `16px` section titles)
- **Telemetry & Metrics**: `IBM Plex Mono` with `font-variant-numeric: tabular-nums` on all timestamps, heart/pulse rates (`bpm`), pressures (`mmHg`), SQI values, SHA-256 prefixes, and confusion matrix counts.

## 3. Verification State Semantics
Strictly restricted to the three contract-permitted states (`StatusBadge.tsx`):
- **Corroborating evidence**: Emerald `#34d399` on `rgba(16, 185, 129, 0.11)`
- **Discordant evidence — manual review**: Amber `#fbbf24` on `rgba(245, 158, 11, 0.11)` (intentionally warning-toned rather than green to prevent misinterpretation as safe dismissal)
- **Insufficient evidence — manual review**: Slate `#cbd5e1` on `rgba(148, 163, 184, 0.12)`

## 4. Reusable Components
- `SafetyBanner.tsx` — Persistent non-suppression and research-prototype header strip.
- `StatusBadge.tsx` — Contract-enforced 3-state enum pill.
- `CaseQueue.tsx` — Searchable, filterable, keyboard-navigable (`ArrowUp`/`ArrowDown`) queue of recorded cases.
- `ChannelWaveformCanvas.tsx` — High-DPI HTML5 `<canvas>` strip renderer with min-max peak envelope decimation, explicit `NaN`/disconnected gap hatching, subtle beat/pulse ticks, drag-to-zoom, and synchronized hover crosshair.
- `EvidenceComparisonCanvas.tsx` — Signature dual-track normalized Electrical (`ECG`) vs. Mechanical (`PLETH`/`ABP`) synchronized comparison canvas with alignment readout and rate-disagreement guard.
- `WaveformViewer.tsx` — View switcher (`Multisignal Strips` | `Evidence Comparison`), `10s / 30s / 60s` presets, zoom/pan, and channel visibility controls.
- `EvidenceInspector.tsx` — Measured physiological table (`10s / 30s / 60s`), distinct model-estimated probability bar, live FastAPI vs. cached replay control, rationale, and contract provenance.
- `EvidenceLab.tsx` — Artifact-backed scientific monograph (`§1–§6`) with clickable failure-case navigation.
- `ChallengeCorcueView.tsx` — Signature interactive sensor-failure and ECG-noise stress laboratory (`v1.2.0` frozen vs `v1.3.0-exp` research-only experimental mitigation).
