# AGENTS.md — Corcue Project Instructions

All agents working in this repository MUST obey these rules strictly.

## Mission & Safety Boundaries
- **Product**: Corcue — vendor-neutral secondary evidence verification system for critical ICU arrhythmia alarms.
- **Safety Mandate**: Corcue **NEVER suppresses, dismisses, or overrides an alarm**.
- **Permitted Output States**:
  1. `Corroborating evidence`
  2. `Discordant evidence — manual review`
  3. `Insufficient evidence — manual review`
- Signal disagreement NEVER establishes that an alarm is false.
- Corcue is a research prototype, NOT a clinically validated medical device.

## Research Integrity & Reproducibility Constraints
- **Data**: Real physiological recordings ONLY (PhysioNet/CinC Challenge 2015 v1.0.0). Never commit raw data into Git.
- **No Fabrication**: Never fabricate data, metrics, citations, or clinical claims.
- **Protocol Isolation**: Once `protocol.json` and split manifests are frozen, **NEVER** use held-out data for feature selection, hyperparameter tuning, threshold selection, or model selection.
- **Pre-alarm Boundary**: Use only the first five minutes (excluding all post-alarm information) per Challenge 2015 design.
- **Missing Signals**: Do not silently invent or impute missing physiological channels. Represent missingness explicitly.
- **Technical Constraints**: Zero paid API dependency, CPU-compatible ML, no LLM wrapper, no unnecessary infrastructure, no generic AI-generated frontend, no auth/payments.
- **Disclosure**: Disclose AI-assisted development honestly.

## Required Living Documentation
Maintain:
- `AGENTS.md`
- `PROGRESS.md`
- `SOURCES.md`
- `DECISIONS.md`
- `protocol.json`
