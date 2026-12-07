import type { BackendHealth } from "../../App";
import type { CaseDetail, ModelId, VerificationResponse } from "../../types/contract";
import { StatusBadge } from "../ui/StatusBadge";

interface EvidenceInspectorProps {
  caseData: CaseDetail | null;
  activeResponse: VerificationResponse | null;
  modelId: ModelId;
  onModelChange: (modelId: ModelId) => void;
  liveMode: boolean;
  liveLoading: boolean;
  liveError: string | null;
  backendHealth: BackendHealth;
  onVerifyLive: () => void;
  onUseCached: () => void;
  onOpenPassport: () => void;
}

function fmt(val: number | null, suffix = "", digits = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return `${val.toFixed(digits)}${suffix}`;
}

export function EvidenceInspector({
  caseData,
  activeResponse,
  modelId,
  onModelChange,
  liveMode,
  liveLoading,
  liveError,
  backendHealth,
  onVerifyLive,
  onUseCached,
  onOpenPassport,
}: EvidenceInspectorProps) {
  if (!caseData || !activeResponse) {
    return (
      <aside className="pane-right" aria-label="Evidence inspector">
        <div className="pane-header">
          <span className="pane-title">Evidence Inspector</span>
        </div>
        <div style={{ padding: 14, color: "var(--ws-text-muted)" }}>Loading case details...</div>
      </aside>
    );
  }

  const resp = activeResponse;
  const ev = resp.physiological_evidence;
  const prov = resp.provenance;
  const isHoldoutDemo = caseData.split === "locked_holdout_demo";
  const hasComparators = Boolean(caseData.responses.baseline_1_rule || caseData.responses.baseline_4_rf_cv);
  const scorePct = resp.corroboration_score !== null ? Math.round(resp.corroboration_score * 100) : null;
  const thresholdPct = prov.calibrated_threshold !== null ? Math.round(prov.calibrated_threshold * 100) : null;
  const liveAvailable = backendHealth.online && backendHealth.recordedCaseAvailable;

  return (
    <aside className="pane-right" aria-label="Evidence inspector">
      <div className="pane-header">
        <span className="pane-title">Evidence Inspector</span>
        {!hasComparators || liveMode ? (
          <span style={{ fontSize: 12, color: "var(--ws-text-secondary)", fontWeight: 500 }}>
            {prov.model_id}
          </span>
        ) : (
          <select
            className="model-select"
            aria-label="Verification model or research comparator"
            value={modelId}
            onChange={(e) => onModelChange(e.target.value as ModelId)}
          >
            <option value="corcue_hybrid_rf_v1_2_0">Final · corcue-hybrid-rf-v1.2.0 (Dev Replay)</option>
            {caseData.responses.baseline_1_rule && (
              <option value="baseline_1_rule">Comparator · Baseline 1 Rule (Dev Only)</option>
            )}
            {caseData.responses.baseline_4_rf_cv && (
              <option value="baseline_4_rf_cv">Comparator · Milestone 1 RF CV (Dev Only)</option>
            )}
          </select>
        )}
      </div>

      <div className="inspector-scroll">
        {/* Original Alarm & Unchanged Urgency */}
        <section className="inspector-section alarm-origin-box">
          <div className="section-heading">
            <span>Original Monitor Alarm</span>
            <span className="mono">
              {caseData.split === "external_vtac_test"
                ? "External VTaC Test"
                : isHoldoutDemo
                  ? "Holdout Example"
                  : "Dev Replay"}
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <strong style={{ color: "var(--state-discordant-fg)", fontSize: 14 }}>
              {caseData.alarm_type.replace(/_/g, " ")}
            </strong>
            <span style={{ fontSize: 12, color: "var(--ws-text-secondary)", fontWeight: 500 }}>
              Urgency unchanged
            </span>
          </div>
        </section>

        {/* 1. Model Classification & Uncalibrated Score */}
        <section className="inspector-section model-card-accent">
          <div className="section-heading">
            <span>Model Classification</span>
            <span className="mono">{liveMode ? "Live API (300s)" : "Cached Replay"}</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <StatusBadge status={resp.status} />
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button
                type="button"
                className="tool-btn"
                onClick={onVerifyLive}
                disabled={liveLoading || (backendHealth.checked && !liveAvailable)}
                title={
                  liveAvailable
                    ? "Run live FastAPI inference on full 75,000-sample (300s) local recording"
                    : "Live FastAPI endpoint or local raw PhysioNet recordings unavailable"
                }
              >
                {liveLoading ? "Running 300s API..." : "Verify Full 300s (API)"}
              </button>
              {liveMode && (
                <button type="button" className="tool-btn" onClick={onUseCached}>
                  Use Cached
                </button>
              )}
            </div>
          </div>

          {backendHealth.checked && !liveAvailable && (
            <div className="offline-notice">
              {import.meta.env.VITE_STATIC_DEMO === "true"
                ? "Public static deployment: live Python backend disabled. Inspecting precomputed 300s frozen replay."
                : !backendHealth.online
                  ? "Live FastAPI backend is offline. Static cached replay active."
                  : "Raw PhysioNet files absent locally; full-record API inference unavailable. Showing cached replay."}
            </div>
          )}

          {liveError && <div className="error-notice">{liveError}</div>}

          {scorePct !== null && (
            <div className="score-meter-wrap">
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <span className="kv-label">Uncalibrated RF model score</span>
                <span className="mono">
                  {resp.corroboration_score?.toFixed(3)}
                  {prov.calibrated_threshold !== null ? ` (thresh ${prov.calibrated_threshold.toFixed(4)})` : ""}
                </span>
              </div>
              <div className="score-meter-track">
                <div className="score-meter-fill" style={{ width: `${scorePct}%` }} />
                {thresholdPct !== null && (
                  <div
                    className="score-threshold-tick"
                    style={{ left: `${thresholdPct}%` }}
                    title={`Dev-CV operating threshold: ${prov.calibrated_threshold}`}
                  />
                )}
              </div>
              <div className="helper-note">
                Uncalibrated Random Forest probability; not clinical probability or physiological proof.
              </div>
            </div>
          )}

          <div className="guard-callout">
            {resp.status === "Corroborating evidence"
              ? "Corroborating classification does NOT indicate patient safety — critical alarm remains active."
              : "Manual review required. Neither discordance nor low score permits ignoring or dismissing the alarm."}
          </div>
        </section>

        {/* 2. Evidence Quality & Per-Channel Measurements */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>Per-Channel Quality &amp; Rates</span>
            <span className="mono">Measured 10s/30s/60s</span>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table className="channel-table">
              <thead>
                <tr>
                  <th>Ch</th>
                  <th>SQI 10s</th>
                  <th>10s</th>
                  <th>30s</th>
                  <th>60s</th>
                  <th>Pause</th>
                </tr>
              </thead>
              <tbody>
                {resp.channel_assessments.map((ca) => (
                  <tr key={ca.channel_name}>
                    <td>{ca.channel_name}</td>
                    {!ca.present ? (
                      <td colSpan={5} className="missing-cell">
                        Not recorded in file (null)
                      </td>
                    ) : (
                      <>
                        <td>{fmt(ca.sqi_10s, "", 2)}</td>
                        <td>{fmt(ca.rate_10s_bpm, "", 0)}</td>
                        <td>{fmt(ca.rate_30s_bpm, "", 0)}</td>
                        <td>{fmt(ca.rate_60s_bpm, "", 0)}</td>
                        <td>{fmt(ca.max_pause_10s_sec, "s", 2)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="helper-note">
            Independent per-channel measurements (bpm); max pause measured in 10s onset window.
          </div>

          {resp.channel_assessments.some((c) => c.present && c.channel_name === "ABP") && (
            <div className="kv-grid" style={{ paddingTop: 2 }}>
              {resp.channel_assessments
                .filter((c) => c.channel_name === "ABP" && c.present)
                .map((abp) => (
                  <div key="abp-mmhg" style={{ display: "contents" }}>
                    <span className="kv-label">ABP Systolic / Pulse Pressure (10s)</span>
                    <span className="kv-val">
                      {abp.abp_systolic_10s_mmhg !== null
                        ? `${abp.abp_systolic_10s_mmhg.toFixed(0)} / ${fmt(abp.abp_pulse_pressure_10s_mmhg, " mmHg", 0)}`
                        : "Unavailable"}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </section>

        {/* 3. Measured Physiological Observations */}
        <details className="inspector-section historical-disclosure" open>
          <summary style={{ color: "var(--ws-text-muted)", fontSize: 12, fontWeight: 600 }}>
            Measured Observations (Deterministic)
          </summary>
          <div className="kv-grid" style={{ paddingTop: 10 }}>
            <span className="kv-label">Best pulsatile source</span>
            <span className={`kv-val ${ev.best_pulsatile_source ? "" : "missing"}`}>
              {ev.best_pulsatile_source ?? "None usable"}
            </span>

            <span className="kv-label">Usable pulsatile channels (10s)</span>
            <span className="kv-val">{ev.usable_pulsatile_10s_count}</span>

            <span className="kv-label">ECG vs pulsatile rate diff (10s)</span>
            <span className={`kv-val ${ev.ecg_pulsatile_rate_diff_10s_bpm !== null ? "" : "missing"}`}>
              {ev.ecg_pulsatile_rate_diff_10s_bpm !== null
                ? `${ev.ecg_pulsatile_rate_diff_10s_bpm.toFixed(1)} bpm`
                : "Unavailable"}
            </span>

            <span className="kv-label">ECG rate shift (10s vs 60s)</span>
            <span className="kv-val">
              {ev.ecg_rate_delta_10v60_bpm !== null
                ? `${ev.ecg_rate_delta_10v60_bpm > 0 ? "+" : ""}${ev.ecg_rate_delta_10v60_bpm.toFixed(1)} bpm`
                : "—"}
            </span>

            <span className="kv-label">Min 5-beat ECG HR (30s)</span>
            <span className="kv-val">{fmt(ev.best_ecg_min_5beat_30s_bpm, " bpm", 1)}</span>

            <span className="kv-label">Max 17-beat ECG HR (30s)</span>
            <span className="kv-val">{fmt(ev.best_ecg_max_17beat_30s_bpm, " bpm", 1)}</span>

            <span className="kv-label">Max ECG pause (10s)</span>
            <span className="kv-val">{fmt(ev.best_ecg_max_pause_10s_sec, " s", 2)}</span>

            <span className="kv-label">ECG 3–9 Hz spectral ratio (10s)</span>
            <span className="kv-val">{fmt(ev.best_ecg_vf_spectral_ratio_10s, "", 3)}</span>

            <span className="kv-label">ABP pulse pressure ratio (10v60)</span>
            <span className={`kv-val ${ev.abp_pp_ratio_10v60 !== null ? "" : "missing"}`}>
              {ev.abp_pp_ratio_10v60 !== null ? ev.abp_pp_ratio_10v60.toFixed(2) : "Not recorded"}
            </span>
          </div>
        </details>

        {/* Rationale & Inference Input Provenance */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>Evidence Rationale</span>
          </div>
          <ul className="rationale-list">
            {resp.rationale.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          {resp.processing_warnings.length > 0 && (
            <div className="helper-note" style={{ borderTop: "1px solid var(--ws-border)", paddingTop: 6 }}>
              {resp.processing_warnings.join(" ")}
            </div>
          )}
        </section>

        <section className="inspector-section">
          <div className="section-heading">
            <span>Input &amp; Replay Provenance</span>
            <button type="button" className="tool-btn" onClick={onOpenPassport} style={{ fontSize: 12, padding: "4px 10px" }}>
              Evidence Passport
            </button>
          </div>
          <div className="kv-grid">
            <span className="kv-label">Displayed waveform window</span>
            <span className="kv-val">
              [{caseData.window_start_sec.toFixed(0)}–{caseData.window_end_sec.toFixed(0)}s] (60s)
            </span>
            <span className="kv-label">Inference input evaluated</span>
            <span className="kv-val">
              {prov.samples_used.toLocaleString()} samples ({prov.duration_used_sec.toFixed(0)}s @ {caseData.fs} Hz)
            </span>
            <span className="kv-label">Prediction source</span>
            <span className="kv-val">{liveMode ? "Live FastAPI" : "Precomputed Artifact"}</span>
            <span className="kv-label">Protocol / Schema</span>
            <span className="kv-val">
              v{prov.protocol_version} / v{prov.feature_schema_version}
            </span>
            <span className="kv-label">Data source &amp; license</span>
            <span className="kv-val">
              {caseData.split === "external_vtac_test"
                ? "PhysioNet VTaC v1.1 · CC BY-SA 4.0"
                : "PhysioNet 2015 · ODC-By v1.0"}
            </span>
          </div>
          {caseData.dataset_attribution && (
            <div className="helper-note">{caseData.dataset_attribution}</div>
          )}

          <details className="historical-disclosure">
            <summary>4. Historical Ground Truth (Retrospective Audit Label)</summary>
            <div style={{ paddingTop: 5 }} className="mono">
              {caseData.historical_adjudication?.label_text ?? "Adjudication metadata unavailable"}
            </div>
          </details>
        </section>
      </div>
    </aside>
  );
}
