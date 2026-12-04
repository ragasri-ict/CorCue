# DESIGN_SYSTEM.md — Corcue Clinical Telemetry & Evidence Lab Design System

## 1. Dual-Surface Visual Architecture
Corcue separates real-time waveform investigation from scientific reporting using two purposeful visual surfaces governed by shared CSS custom properties ([frontend/src/styles/tokens.css](file:///c:/Users/Lenovo/Projects/CorCue/frontend/src/styles/tokens.css)):

### Surface A — Dark Clinical Investigation Workspace
- **Canvas & Surfaces**: `#090d12` base, `#0f151d` structural panes, `#151d28` inspector sections, `#080c10` telemetry strip canvas, hairline `#1e2836` / `#2c3a4e` borders (`2px–3px` corner radius).
- **Telemetry Trace Colors**:
  - Primary ECG (`II`, etc.): `#2ee59d`
  - Secondary ECG (`V`, etc.): `#76d7b0`
  - Photoplethysmogram (`PLETH`): `#38bdf8`
  - Arterial Blood Pressure (`ABP`): `#f87171`
  - Respiration (`RESP`): `#94a3b8`
  - Alarm Trigger (`300.0s`): `#ef4444` vertical rule
  - ANSI/AAMI EC13 Onset Band (`[290, 300]s`): `rgba(245, 158, 11, 0.08)` tint

### Surface B — Light Editorial Evidence Lab
- **Archival Paper Surface**: `#f6f4ef` canvas, `#ffffff` report cards, `#efece4` subtle cells, `#151921` primary ink, `#475261` secondary ink, `#dad6cb` hairline rules, `#780c1d` official brand deep-maroon accent (`#c1273e` tint on dark chrome, paired with `#1d1b1b` carbon black).
- **Functional Telemetry Preservation:** Approved brand maroon/black apply strictly to brand lockups, chrome hairlines, and editorial monograph rules; ECG (`#2ee59d`), mechanical perfusion (`#38bdf8`/`#f87171`), and safety/warning indicators (`#f59e0b`, `#ef4444`) never change merely to match decorative branding.
- **Purpose**: High-legibility publication typography for confusion matrices, confidence intervals, ablation studies, and failure disclosures.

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
