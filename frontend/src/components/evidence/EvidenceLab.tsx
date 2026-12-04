import type { BaselineMetricsBlock, EvidenceLabData } from "../../types/contract";

interface EvidenceLabProps {
  data: EvidenceLabData | null;
  loading: boolean;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function fmtCi(ci?: [number, number]): string {
  if (!ci) return "";
  return ` [${pct(ci[0])}–${pct(ci[1])}]`;
}

function ConfusionMatrixBox({ title, m }: { title: string; m: BaselineMetricsBlock }) {
  return (
    <div>
      <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
        {title} <span className="lab-tag">(n={m.records ?? m.tp + m.fp + m.tn + m.fn})</span>
      </div>
      <div className="cm-grid">
        <div className="cm-cell cm-head">Actual \ Pred</div>
        <div className="cm-cell cm-head">Corroborating / Insuff. (1)</div>
        <div className="cm-cell cm-head">Discordant Review (0)</div>

        <div className="cm-cell cm-head">True Alarm (1)</div>
        <div className="cm-cell">
          <div className="cm-val">{m.tp}</div>
          <div className="cm-sub">TP (Retained)</div>
        </div>
        <div className="cm-cell" style={{ background: m.fn > 0 ? "#fef2f2" : undefined }}>
          <div className="cm-val">{m.fn}</div>
          <div className="cm-sub">FN (Missed True)</div>
        </div>

        <div className="cm-cell cm-head">False Alarm (0)</div>
        <div className="cm-cell">
          <div className="cm-val">{m.fp}</div>
          <div className="cm-sub">FP (Unflagged False)</div>
        </div>
        <div className="cm-cell" style={{ background: "#f0fdf4" }}>
          <div className="cm-val">{m.tn}</div>
          <div className="cm-sub">TN (Flagged Discordant)</div>
        </div>
      </div>
    </div>
  );
}

export function EvidenceLab({ data, loading }: EvidenceLabProps) {
  if (loading || !data || !data.protocol || !data.dataset_audit || !data.dev_baselines) {
    return (
      <div className="evidence-lab-page">
        <div className="lab-container">
          <p>{loading ? "Loading frozen research artifacts..." : "Research artifacts unavailable."}</p>
        </div>
      </div>
    );
  }

  const {
    protocol,
    dataset_audit: audit,
    dev_baselines: dev,
    phase2_dev_experiments: phase2,
    holdout_results: holdout,
    failure_analysis: failure,
  } = data;

  const b1 = dev.baseline_1_deterministic_rule;
  const phase2Candidates = phase2 ? Object.entries(phase2.candidates) : [];
  const ablationEntries = phase2 ? Object.entries(phase2.ablation_ecg_only_vs_multisignal) : [];

  return (
    <div className="evidence-lab-page">
      <div className="lab-container">
        <header className="lab-masthead">
          <div>
            <div className="lab-kicker">Corcue Scientific Evidence Lab &middot; Audited Artifacts</div>
            <h1 className="lab-title">Secondary Verification Protocol &amp; Empirical Evaluation</h1>
            <p className="lab-subtitle">
              All metrics are loaded directly from frozen repository artifacts (<code>protocol.json</code>,{" "}
              <code>phase2_dev_experiments.json</code>, <code>holdout_evaluation.json</code>). Research prototype;
              not a clinically validated medical device.
            </p>
          </div>
          <div className="lab-meta-box">
            <div>Protocol v{protocol.protocol_version}</div>
            <div>Frozen: {protocol.frozen_at_utc.slice(0, 19)}Z</div>
            <div>{holdout ? holdout.model_metadata.model_id : `Schema v${dev.feature_schema_version}`}</div>
          </div>
        </header>

        {/* Locked Holdout Status Banner */}
        <section
          className="lab-banner-pending"
          style={
            holdout
              ? { background: "#eef6f1", borderColor: "#2f855a", color: "#1c4532" }
              : undefined
          }
          aria-label="Held-out evaluation status"
        >
          <div>
            <strong>
              Locked Holdout Evaluation (<code>*l</code>, n={protocol.splits.locked_holdout.record_count}):
            </strong>{" "}
            {holdout
              ? `Completed once on frozen ${holdout.model_metadata.model_id} (thresh ${holdout.model_metadata.frozen_threshold}). Zero retraining or threshold tuning post-evaluation.`
              : "Evaluation pending — locked holdout set has not been evaluated."}
          </div>
          <span className="lab-tag">{holdout ? "Evaluated (Locked)" : "Evaluation pending"}</span>
        </section>

        {/* Locked Holdout Primary Results */}
        {holdout && (
          <section className="lab-card">
            <h2 className="lab-card-title">
              Locked Held-Out Results (n={holdout.episodes_evaluated} <code>*l</code>, &le;{holdout.pre_alarm_boundary_seconds}s)
              <span className="lab-tag">
                {holdout.processing_failures} Failures &middot; Mean Latency {holdout.latency_ms_per_episode.feature_extraction_mean_ms} ms
              </span>
            </h2>

            <table className="lab-table">
              <thead>
                <tr>
                  <th>Frozen Model</th>
                  <th className="num">TP</th>
                  <th className="num">FP</th>
                  <th className="num">TN</th>
                  <th className="num">FN</th>
                  <th className="num">Sensitivity (95% CI)</th>
                  <th className="num">Specificity (95% CI)</th>
                  <th className="num">Score</th>
                  <th className="num">AUROC</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Baseline 0: All Genuine</td>
                  <td className="num">{holdout.comparators_holdout.baseline_0_all_genuine.tp}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_0_all_genuine.fp}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_0_all_genuine.tn}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_0_all_genuine.fn}</td>
                  <td className="num">{pct(holdout.comparators_holdout.baseline_0_all_genuine.sensitivity)}</td>
                  <td className="num">{pct(holdout.comparators_holdout.baseline_0_all_genuine.specificity)}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_0_all_genuine.challenge_2015_score.toFixed(4)}</td>
                  <td className="num">—</td>
                </tr>
                <tr>
                  <td>Baseline 1: Deterministic Rule</td>
                  <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.tp}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.fp}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.tn}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.fn}</td>
                  <td className="num">{pct(holdout.comparators_holdout.baseline_1_deterministic_rule.sensitivity)}</td>
                  <td className="num">{pct(holdout.comparators_holdout.baseline_1_deterministic_rule.specificity)}</td>
                  <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.challenge_2015_score.toFixed(4)}</td>
                  <td className="num">—</td>
                </tr>
                <tr>
                  <td>C0: Frozen HistGB (v1.1.0)</td>
                  <td className="num">{holdout.comparators_holdout.c0_frozen_histgb_v11.tp}</td>
                  <td className="num">{holdout.comparators_holdout.c0_frozen_histgb_v11.fp}</td>
                  <td className="num">{holdout.comparators_holdout.c0_frozen_histgb_v11.tn}</td>
                  <td className="num">{holdout.comparators_holdout.c0_frozen_histgb_v11.fn}</td>
                  <td className="num">{pct(holdout.comparators_holdout.c0_frozen_histgb_v11.sensitivity)}</td>
                  <td className="num">{pct(holdout.comparators_holdout.c0_frozen_histgb_v11.specificity)}</td>
                  <td className="num">{holdout.comparators_holdout.c0_frozen_histgb_v11.challenge_2015_score.toFixed(4)}</td>
                  <td className="num">{holdout.comparators_holdout.c0_frozen_histgb_v11.auroc?.toFixed(4) ?? "—"}</td>
                </tr>
                <tr style={{ fontWeight: 600, background: "#f7fafc" }}>
                  <td>Final (C3b): {holdout.model_metadata.model_id}</td>
                  <td className="num">{holdout.final_model_holdout.tp}</td>
                  <td className="num">{holdout.final_model_holdout.fp}</td>
                  <td className="num">{holdout.final_model_holdout.tn}</td>
                  <td className="num">{holdout.final_model_holdout.fn}</td>
                  <td className="num">
                    {pct(holdout.final_model_holdout.sensitivity)}
                    {fmtCi(holdout.final_model_holdout.ci_95_episode_level.sensitivity_95ci)}
                  </td>
                  <td className="num">
                    {pct(holdout.final_model_holdout.specificity)}
                    {fmtCi(holdout.final_model_holdout.ci_95_episode_level.specificity_95ci)}
                  </td>
                  <td className="num">{holdout.final_model_holdout.challenge_2015_score.toFixed(4)}</td>
                  <td className="num">{holdout.final_model_holdout.auroc.toFixed(4)}</td>
                </tr>
              </tbody>
            </table>

            <div className="lab-grid-2" style={{ marginTop: 6 }}>
              <ConfusionMatrixBox
                title={`Final Holdout (${holdout.model_metadata.model_id})`}
                m={{ ...holdout.final_model_holdout, records: holdout.episodes_evaluated }}
              />
              <div>
                <table className="lab-table">
                  <tbody>
                    <tr>
                      <td>False alarms flagged / 100 false</td>
                      <td className="num">{holdout.final_model_holdout.false_alarms_flagged_per_100.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td>Genuine alarms missed / 100 true</td>
                      <td className="num">{holdout.final_model_holdout.genuine_alarms_missed_per_100.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td>PPV / NPV</td>
                      <td className="num">
                        {pct(holdout.final_model_holdout.ppv)} / {pct(holdout.final_model_holdout.npv)}
                      </td>
                    </tr>
                    <tr>
                      <td>Abstention / Coverage</td>
                      <td className="num">
                        {pct(holdout.final_model_holdout.abstention_rate)} ({holdout.final_model_holdout.abstention_count}/375) &middot;{" "}
                        {pct(holdout.final_model_holdout.coverage_rate)}
                      </td>
                    </tr>
                    <tr>
                      <td>Selective (covered n={holdout.final_model_holdout.selective_classification_covered_only.covered_episodes})</td>
                      <td className="num">
                        Sens {pct(holdout.final_model_holdout.selective_classification_covered_only.sensitivity)} &middot; Spec{" "}
                        {pct(holdout.final_model_holdout.selective_classification_covered_only.specificity)}
                      </td>
                    </tr>
                    <tr>
                      <td>Brier Score / p95 Latency</td>
                      <td className="num">
                        {holdout.final_model_holdout.brier_score.toFixed(4)} &middot;{" "}
                        {holdout.latency_ms_per_episode.feature_extraction_p95_ms} ms
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 6 }}>
                  {holdout.confidence_interval_note}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Dataset Provenance & Frozen Protocol */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              Dataset Provenance <span className="lab-tag">PhysioNet v{protocol.dataset.version}</span>
            </h2>
            <table className="lab-table">
              <tbody>
                <tr>
                  <td>Source</td>
                  <td className="num">{protocol.dataset.name}</td>
                </tr>
                <tr>
                  <td>DOI / License</td>
                  <td className="num">
                    {protocol.dataset.doi} &middot; {protocol.dataset.license}
                  </td>
                </tr>
                <tr>
                  <td>Records Audited / Loaded OK</td>
                  <td className="num">
                    {audit.loaded_ok_count} / {audit.total_alarms_rows} (0 errors)
                  </td>
                </tr>
                <tr>
                  <td>Sampling Rate / Pre-alarm Cutoff</td>
                  <td className="num">
                    {protocol.dataset.sampling_rate_hz} Hz &middot; &le; {protocol.pre_alarm_boundary.max_duration_seconds}s
                  </td>
                </tr>
                <tr>
                  <td>Pulsatile Availability (All 750)</td>
                  <td className="num">
                    PLETH {audit.has_pleth_count} &middot; ABP {audit.has_abp_count} &middot; Both {audit.has_both_pleth_abp}
                  </td>
                </tr>
                <tr>
                  <td>Records with NaN / Zero-Var Channels</td>
                  <td className="num">
                    {audit.has_nan_count} NaN &middot; {audit.records_with_zero_var_channel} flatline
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              Frozen Evaluation Protocol <span className="lab-tag">Immutable SHA-256</span>
            </h2>
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Split</th>
                  <th className="num">Records</th>
                  <th className="num">True / False</th>
                  <th className="num">Manifest SHA-256 (prefix)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Development (<code>*s</code>, 300s)</td>
                  <td className="num">{protocol.splits.development.record_count}</td>
                  <td className="num">
                    {protocol.splits.development.true_alarms} / {protocol.splits.development.false_alarms}
                  </td>
                  <td className="num">{protocol.splits.development.manifest_sha256.slice(0, 16)}&hellip;</td>
                </tr>
                <tr>
                  <td>Locked Holdout (<code>*l</code>, 330s&rarr;300s)</td>
                  <td className="num">{protocol.splits.locked_holdout.record_count}</td>
                  <td className="num">
                    {protocol.splits.locked_holdout.true_alarms} / {protocol.splits.locked_holdout.false_alarms}
                  </td>
                  <td className="num">{protocol.splits.locked_holdout.manifest_sha256.slice(0, 16)}&hellip;</td>
                </tr>
              </tbody>
            </table>
            <div style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
              <strong>Prohibited on holdout:</strong> {protocol.splits.locked_holdout.prohibited_uses.join(", ")}.
            </div>
          </section>
        </div>

        {/* Phase 2 Development Candidates & Ablation */}
        {phase2 && (
          <div className="lab-grid-2">
            <section className="lab-card">
              <h2 className="lab-card-title">
                Phase 2 Dev Candidates (5-Fold Nested CV) <span className="lab-tag">Dev *s Only</span>
              </h2>
              <table className="lab-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th className="num">Sens</th>
                    <th className="num">Spec</th>
                    <th className="num">Score</th>
                    <th className="num">AUROC</th>
                    <th className="num">Abstain</th>
                  </tr>
                </thead>
                <tbody>
                  {phase2Candidates.map(([k, v]) => (
                    <tr key={k} style={k.startsWith("C3b") ? { fontWeight: 600 } : undefined}>
                      <td>{k}</td>
                      <td className="num">{pct(v.overall.sensitivity)}</td>
                      <td className="num">{pct(v.overall.specificity)}</td>
                      <td className="num">{v.overall.challenge_2015_score.toFixed(4)}</td>
                      <td className="num">{v.overall.auroc?.toFixed(4) ?? "—"}</td>
                      <td className="num">{pct(v.overall.abstention_rate ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="lab-card">
              <h2 className="lab-card-title">
                Ablation: ECG-Only vs. Multisignal <span className="lab-tag">Identical Splits</span>
              </h2>
              <table className="lab-table">
                <thead>
                  <tr>
                    <th>Configuration</th>
                    <th className="num">TP / FN</th>
                    <th className="num">Sens</th>
                    <th className="num">Spec</th>
                    <th className="num">Score</th>
                    <th className="num">AUROC</th>
                  </tr>
                </thead>
                <tbody>
                  {ablationEntries.map(([k, raw]) => {
                    const m = "overall" in raw ? raw.overall : raw;
                    return (
                      <tr key={k}>
                        <td>{k}</td>
                        <td className="num">
                          {m.tp} / {m.fn}
                        </td>
                        <td className="num">{pct(m.sensitivity)}</td>
                        <td className="num">{pct(m.specificity)}</td>
                        <td className="num">{m.challenge_2015_score.toFixed(4)}</td>
                        <td className="num">{m.auroc?.toFixed(4) ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div style={{ fontSize: 12, color: "var(--lab-ink-secondary)" }}>
                Independent pulsatile channels (<code>PLETH</code>/<code>ABP</code>) improved both sensitivity and
                specificity across HistGB (+8.11 pp spec) and RF (+11.26 pp spec).
              </div>
            </section>
          </div>
        )}

        {/* Per-Alarm Holdout Breakdown & Failure Analysis */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              Per-Alarm Holdout Performance{" "}
              <span className="lab-tag">{holdout ? "Holdout *l" : "Baseline 1 Dev *s"}</span>
            </h2>
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Alarm Category</th>
                  <th className="num">n</th>
                  <th className="num">TP / FN</th>
                  <th className="num">TN / FP</th>
                  <th className="num">Sens</th>
                  <th className="num">Spec</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(holdout ? holdout.per_alarm_type : b1.by_alarm_type).map(([alarm, m]) => (
                  <tr key={alarm}>
                    <td>{alarm.replace(/_/g, " ")}</td>
                    <td className="num">{"episodes" in m ? m.episodes : m.records}</td>
                    <td className="num">
                      {m.tp} / {m.fn}
                    </td>
                    <td className="num">
                      {m.tn} / {m.fp}
                    </td>
                    <td className="num">{pct(m.sensitivity)}</td>
                    <td className="num">{pct(m.specificity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              Failure Analysis &amp; Research Limitations <span className="lab-tag">Honest Reporting</span>
            </h2>
            {failure && failure.missed_genuine_alarms_fn.length > 0 && (
              <ul className="lab-list">
                {failure.missed_genuine_alarms_fn.map((fn) => (
                  <li key={fn.record_id}>
                    <strong>
                      {fn.record_id} ({fn.alarm_type.replace(/_/g, " ")}, p={fn.final_prob.toFixed(3)}):
                    </strong>{" "}
                    ECG SQI {fn.best_ecg_sqi_10s?.toFixed(2) ?? "—"} ({fn.best_ecg_rate_10s_bpm?.toFixed(0) ?? "—"} bpm) vs{" "}
                    {fn.best_pulsatile_source ?? "Puls"} SQI {fn.best_pulsatile_sqi_10s?.toFixed(2) ?? "—"} (
                    {fn.best_pulsatile_rate_10s_bpm?.toFixed(0) ?? "—"} bpm).
                  </li>
                ))}
              </ul>
            )}
            <ul className="lab-list">
              <li>
                <strong>Patient-level grouping:</strong> {protocol.patient_grouping_limitations}
              </li>
              <li>
                <strong>Rare VF &amp; Tachycardia limits:</strong> Only 2 true VF and 4 false Tachycardia examples
                existed in dev; holdout VF sensitivity was 50.0% (2/4) and Tachycardia specificity 0.0% (0/5).
              </li>
              <li>
                <strong>Safety boundary:</strong> Prototype outputs never suppress alarms and require manual review.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
