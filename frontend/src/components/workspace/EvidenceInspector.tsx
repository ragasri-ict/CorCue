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
  onVerifyLive: () => void;
  onUseCached: () => void;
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
  onVerifyLive,
  onUseCached,
}: EvidenceInspectorProps) {
  if (!caseData || !activeResponse) {
    return (
      <aside className="pane-right" aria-label="Evidence inspector">
        <div className="pane-header">
          <span className="pane-title">Evidence Inspector</span>
        </div>
        <div style={{ padding: 14, color: "var(--ws-text-muted)" }}>No case selected.</div>
      </aside>
    );
  }

  const resp = activeResponse;
  const ev = resp.physiological_evidence;
  const prov = resp.provenance;
  const isDemoFrozen = caseData.split.startsWith("demo_selected");
  const scorePct = resp.corroboration_score !== null ? Math.round(resp.corroboration_score * 100) : null;
  const thresholdPct = prov.calibrated_threshold !== null ? Math.round(prov.calibrated_threshold * 100) : null;

  return (
    <aside className="pane-right" aria-label="Evidence inspector">
      <div className="pane-header">
        <span className="pane-title">Evidence Inspector</span>
        {isDemoFrozen || liveMode ? (
          <span className="mono" style={{ fontSize: 10.5, color: "var(--ws-text-secondary)" }}>
            {prov.model_id}
          </span>
        ) : (
          <select
            className="model-select"
            aria-label="Verification model"
            value={modelId}
            onChange={(e) => onModelChange(e.target.value as ModelId)}
          >
            <option value="baseline_1_rule">Baseline 1 · Physiological Rule</option>
            <option value="baseline_4_rf_cv">Baseline 4 · Random Forest (Dev CV)</option>
          </select>
        )}
      </div>

      <div className="inspector-scroll">
        {/* Replay vs Live API Control */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>Verification Classification</span>
            <span className="mono" style={{ fontSize: 10 }}>
              {liveMode ? "LIVE FASTAPI" : "CACHED REPLAY"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <StatusBadge status={resp.status} />
            <div style={{ display: "flex", gap: 5 }}>
              <button
                type="button"
                className="tool-btn"
                onClick={onVerifyLive}
                disabled={liveLoading}
                title="Send current 60s pre-alarm segment to FastAPI /api/v1/verify-alarm"
              >
                {liveLoading ? "Verifying..." : "Verify Live API"}
              </button>
              {liveMode && (
                <button type="button" className="tool-btn" onClick={onUseCached}>
                  Cached
                </button>
              )}
            </div>
          </div>

          {liveError && (
            <div style={{ fontSize: 11, color: "var(--danger-muted)", background: "rgba(239,68,68,0.08)", padding: "5px 7px", borderRadius: 2 }}>
              {liveError}
            </div>
          )}

          {scorePct !== null && (
            <div className="score-meter-wrap">
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                <span className="kv-label">Model-estimated probability</span>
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
                    title={`Threshold: ${prov.calibrated_threshold}`}
                  />
                )}
              </div>
              <div style={{ fontSize: 10.5, color: "var(--ws-text-muted)" }}>
                Estimate only (not direct physiological proof). A low score never establishes an alarm is false.
              </div>
            </div>
          )}

          <div className="guard-callout">
            Original alarm urgency remains unchanged. Signal discordance flags manual review only.
          </div>
        </section>

        {/* Channel Quality & Missingness */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>Channel Quality &amp; Missingness</span>
            <span className="mono" style={{ fontSize: 10 }}>
              10s / 30s / 60s
            </span>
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
                      <td colSpan={5} style={{ color: "var(--ws-text-muted)", fontFamily: "var(--font-sans)", fontStyle: "italic" }}>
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
          <div style={{ fontSize: 10, color: "var(--ws-text-muted)" }}>
            Measured rates (bpm) across trailing pre-alarm windows; max pause in 10s onset window.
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

        {/* Measured Physiological Observations */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>Measured Physiological Evidence</span>
            <span className="mono" style={{ fontSize: 10 }}>
              Deterministic
            </span>
          </div>
          <div className="kv-grid">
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
        </section>

        {/* Rationale & Provenance */}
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
            <div style={{ fontSize: 11, color: "var(--ws-text-muted)", borderTop: "1px solid var(--ws-border)", paddingTop: 5 }}>
              {resp.processing_warnings.join(" ")}
            </div>
          )}
        </section>

        <section className="inspector-section">
          <div className="section-heading">
            <span>Contract Provenance</span>
          </div>
          <div className="kv-grid">
            <span className="kv-label">Protocol / Schema</span>
            <span className="kv-val">
              v{prov.protocol_version} / v{prov.feature_schema_version}
            </span>
            <span className="kv-label">Samples analyzed</span>
            <span className="kv-val">{prov.samples_used.toLocaleString()}</span>
            <span className="kv-label">Pre-alarm boundary</span>
            <span className="kv-val">
              {prov.pre_alarm_boundary_enforced ? `Enforced (${prov.duration_used_sec.toFixed(0)}s)` : "No"}
            </span>
          </div>
          <details className="historical-disclosure">
            <summary>Historical Benchmark Reference (Retrospective)</summary>
            <div style={{ paddingTop: 5 }} className="mono">
              {caseData.historical_adjudication.label_text}
            </div>
          </details>
        </section>
      </div>
    </aside>
  );
}
