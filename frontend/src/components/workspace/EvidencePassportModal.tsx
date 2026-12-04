import type { CaseDetail, VerificationResponse } from "../../types/contract";

interface EvidencePassportModalProps {
  caseData: CaseDetail;
  response: VerificationResponse;
  liveMode: boolean;
  onClose: () => void;
}

export function EvidencePassportModal({ caseData, response, liveMode, onClose }: EvidencePassportModalProps) {
  const prov = response.provenance;
  const ev = response.physiological_evidence;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Printable Evidence Passport">
      <div className="passport-sheet">
        <div className="passport-toolbar no-print">
          <strong>Evidence Passport Preview</strong>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="lab-action-btn" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button type="button" className="lab-action-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <header className="passport-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <img src="/brand/corcue-logo-light.png" alt="CorCue" style={{ height: 24, width: "auto" }} />
              <span style={{ fontSize: 11.5, color: "#475261", borderLeft: "1px solid #dad6cb", paddingLeft: 10 }}>
                Beyond the beep.
              </span>
            </div>
            <div className="passport-kicker">SECONDARY ALARM EVIDENCE PASSPORT &middot; RETROSPECTIVE AUDIT</div>
            <h2 className="passport-title">
              Episode {caseData.record_id} &mdash; {caseData.alarm_type.replace(/_/g, " ")}
            </h2>
          </div>
          <div className="passport-meta">
            <div>Model: {prov.model_id}</div>
            <div>Source: {liveMode ? "Live FastAPI (300s)" : "Frozen Precomputed Replay"}</div>
            <div>Evaluated: {prov.samples_used.toLocaleString()} samples ({prov.duration_used_sec.toFixed(0)}s @ {caseData.fs} Hz)</div>
          </div>
        </header>

        <div className="passport-safety">
          <strong>CLINICAL SAFETY MANDATE:</strong> Research prototype ONLY &mdash; NOT clinically validated. Bedside
          monitor alarm remains unchanged and active. Signal discordance never proves an alarm is false.
        </div>

        <section className="passport-grid">
          <div>
            <div className="passport-label">Corcue Verification Output</div>
            <div className="passport-value">{response.status}</div>
          </div>
          <div>
            <div className="passport-label">Uncalibrated RF Model Score</div>
            <div className="passport-value">
              {response.corroboration_score !== null ? response.corroboration_score.toFixed(4) : "—"} (Threshold{" "}
              {prov.calibrated_threshold ?? "—"})
            </div>
          </div>
          <div>
            <div className="passport-label">Original Bedside Alarm</div>
            <div className="passport-value">{caseData.alarm_type.replace(/_/g, " ")} (Urgency Unchanged)</div>
          </div>
          <div>
            <div className="passport-label">Best Pulsatile / Rate Diff</div>
            <div className="passport-value">
              {ev.best_pulsatile_source ?? "None usable"} &middot;{" "}
              {ev.ecg_pulsatile_rate_diff_10s_bpm !== null ? `${ev.ecg_pulsatile_rate_diff_10s_bpm.toFixed(1)} bpm diff` : "N/A"}
            </div>
          </div>
        </section>

        <section style={{ marginTop: 12 }}>
          <div className="passport-section-title">Per-Channel Physiological Measurements (10s / 30s / 60s Pre-Alarm)</div>
          <table className="lab-table">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Unit</th>
                <th className="num">SQI 10s</th>
                <th className="num">HR 10s (bpm)</th>
                <th className="num">HR 30s (bpm)</th>
                <th className="num">HR 60s (bpm)</th>
                <th className="num">Max Pause 10s</th>
              </tr>
            </thead>
            <tbody>
              {response.channel_assessments.map((ca) => (
                <tr key={ca.channel_name}>
                  <td>{ca.channel_name}</td>
                  <td>{ca.unit ?? "—"}</td>
                  <td className="num">{ca.present && ca.sqi_10s !== null ? ca.sqi_10s.toFixed(2) : "Missing"}</td>
                  <td className="num">{ca.present && ca.rate_10s_bpm !== null ? ca.rate_10s_bpm.toFixed(0) : "—"}</td>
                  <td className="num">{ca.present && ca.rate_30s_bpm !== null ? ca.rate_30s_bpm.toFixed(0) : "—"}</td>
                  <td className="num">{ca.present && ca.rate_60s_bpm !== null ? ca.rate_60s_bpm.toFixed(0) : "—"}</td>
                  <td className="num">{ca.present && ca.max_pause_10s_sec !== null ? `${ca.max_pause_10s_sec.toFixed(2)}s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section style={{ marginTop: 12 }}>
          <div className="passport-section-title">Deterministic Physiological Rationale</div>
          <ul className="lab-list">
            {response.rationale.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>

        <footer className="passport-footer">
          <div>
            <strong>Historical Adjudication (Retrospective Reference Only):</strong> {caseData.historical_adjudication.label_text}
          </div>
          {caseData.dataset_attribution && <div>{caseData.dataset_attribution}</div>}
        </footer>
      </div>
    </div>
  );
}
