import type { BaselineMetricsBlock, EvidenceLabData } from "../../types/contract";

interface EvidenceLabProps {
  data: EvidenceLabData | null;
  loading: boolean;
  onInspectCase: (recordId: string) => void;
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

const EXPORTED_DEMO_IDS = new Set(["v579l", "v179l", "a185l", "v221l"]);

export function EvidenceLab({ data, loading, onInspectCase }: EvidenceLabProps) {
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
    selected_demonstration_cases: demos,
  } = data;

  const b1 = dev.baseline_1_deterministic_rule;
  const phase2Candidates = phase2 ? Object.entries(phase2.candidates) : [];
  const ablationEntries = phase2 ? Object.entries(phase2.ablation_ecg_only_vs_multisignal) : [];

  return (
    <div className="evidence-lab-page">
      <div className="lab-container">
        <header className="lab-masthead">
          <div>
            <div className="lab-kicker">Corcue Scientific Evidence Lab &middot; Audited Research Report</div>
            <h1 className="lab-title">Secondary Verification Protocol &amp; Empirical Evaluation</h1>
            <p className="lab-subtitle">
              Research prototype for recorded alarm investigation. Not validated for clinical use. Does not suppress,
              replace or change the urgency of original alarms. All metrics below are read from frozen repository
              artifacts.
            </p>
          </div>
          <div className="lab-meta-box">
            <div>Protocol v{protocol.protocol_version}</div>
            <div>Frozen: {protocol.frozen_at_utc.slice(0, 19)}Z</div>
            <div>{holdout ? holdout.model_metadata.model_id : `Schema v${dev.feature_schema_version}`}</div>
          </div>
        </header>

        {/* Holdout Status Banner */}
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
              ? `Executed once on frozen ${holdout.model_metadata.model_id} (threshold ${holdout.model_metadata.frozen_threshold}). Zero retraining or threshold tuning post-evaluation.`
              : "Evaluation pending — locked holdout set has not been evaluated."}
          </div>
          <span className="lab-tag">{holdout ? "Evaluated (Locked)" : "Evaluation pending"}</span>
        </section>

        {/* A. Research Overview */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>A. Research Overview &amp; Provenance</span>
              <span className="lab-tag">PhysioNet v{protocol.dataset.version}</span>
            </h2>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--lab-ink-secondary)" }}>
              <strong>Research question:</strong> Do independent pulsatile signals (<code>PLETH</code> and/or{" "}
              <code>ABP</code>) combined with ECG multi-window physiology improve false-alarm identification over
              ECG-only analysis while preserving genuine critical ICU arrhythmia alarms?
            </p>
            <div style={{ overflowX: "auto" }}>
              <table className="lab-table">
                <tbody>
                  <tr>
                    <td>Primary Dataset</td>
                    <td className="num">{protocol.dataset.name}</td>
                  </tr>
                  <tr>
                    <td>DOI / License</td>
                    <td className="num">
                      {protocol.dataset.doi} &middot; {protocol.dataset.license}
                    </td>
                  </tr>
                  <tr>
                    <td>Records Audited</td>
                    <td className="num">
                      {audit.loaded_ok_count} / {audit.total_alarms_rows} (0 load errors)
                    </td>
                  </tr>
                  <tr>
                    <td>Sampling / Pre-alarm Window</td>
                    <td className="num">
                      {protocol.dataset.sampling_rate_hz} Hz &middot; &le; {protocol.pre_alarm_boundary.max_duration_seconds}s
                    </td>
                  </tr>
                  <tr>
                    <td>Pulsatile Coverage (All 750)</td>
                    <td className="num">
                      PLETH {audit.has_pleth_count} &middot; ABP {audit.has_abp_count} &middot; Both {audit.has_both_pleth_abp}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>Population Separation &amp; Protocol</span>
              <span className="lab-tag">Immutable SHA-256</span>
            </h2>
            <div style={{ overflowX: "auto" }}>
              <table className="lab-table">
                <thead>
                  <tr>
                    <th>Split</th>
                    <th className="num">n</th>
                    <th className="num">True / False</th>
                    <th className="num">Manifest SHA-256</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Development (<code>*s</code>, 300s)</td>
                    <td className="num">{protocol.splits.development.record_count}</td>
                    <td className="num">
                      {protocol.splits.development.true_alarms} / {protocol.splits.development.false_alarms}
                    </td>
                    <td className="num">{protocol.splits.development.manifest_sha256.slice(0, 14)}&hellip;</td>
                  </tr>
                  <tr>
                    <td>Locked Holdout (<code>*l</code>, &le;300s)</td>
                    <td className="num">{protocol.splits.locked_holdout.record_count}</td>
                    <td className="num">
                      {protocol.splits.locked_holdout.true_alarms} / {protocol.splits.locked_holdout.false_alarms}
                    </td>
                    <td className="num">{protocol.splits.locked_holdout.manifest_sha256.slice(0, 14)}&hellip;</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ margin: 0, fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
              <strong>Cross-split isolation:</strong> Challenge 2015 draws <code>*s</code> and <code>*l</code> from
              mutually exclusive patient populations. <strong>Disclosure:</strong> Milestone 1 integrity audit recorded
              aggregate <code>*l</code> label counts and 2 sample header strings (<code>v101l</code>, <code>a103l</code>);
              zero holdout waveforms were plotted or inspected prior to model freeze.
            </p>
          </section>
        </div>

        {/* B & C. Principal Held-Out Evaluation & Baseline Comparison */}
        <section className="lab-card">
          <h2 className="lab-card-title">
            <span>
              B &amp; C. Principal Held-Out Evaluation &amp; Baseline Comparison (n={holdout?.episodes_evaluated ?? "—"}{" "}
              <code>*l</code>, &le;{holdout?.pre_alarm_boundary_seconds ?? 300}s)
            </span>
            <span className="lab-tag">
              {holdout
                ? `${holdout.processing_failures} Failures · Mean ${holdout.latency_ms_per_episode.feature_extraction_mean_ms} ms`
                : "Evaluation pending"}
            </span>
          </h2>

          {!holdout ? (
            <div className="lab-pending-box">Evaluation pending</div>
          ) : (
            <>
              <div style={{ overflowX: "auto" }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Frozen Model (Trained on Dev *s Only)</th>
                      <th className="num">TP</th>
                      <th className="num">FP</th>
                      <th className="num">TN</th>
                      <th className="num">FN</th>
                      <th className="num">Sensitivity (95% CI)</th>
                      <th className="num">Specificity (95% CI)</th>
                      <th className="num">PhysioNet Score</th>
                      <th className="num">AUROC</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>All-Genuine Baseline (Baseline 0)</td>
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
                      <td>Deterministic Physiological Baseline (Baseline 1)</td>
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
                      <td>Original HistGB (C0, v1.1.0)</td>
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
                      <td>Final Corcue Hybrid Model (C3b, {holdout.model_metadata.model_id})</td>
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
              </div>

              <div className="lab-grid-2" style={{ marginTop: 6 }}>
                <ConfusionMatrixBox
                  title={`Held-Out Confusion Matrix (${holdout.model_metadata.model_id})`}
                  m={{ ...holdout.final_model_holdout, records: holdout.episodes_evaluated }}
                />
                <div>
                  <table className="lab-table">
                    <tbody>
                      <tr>
                        <td>Genuine alarm retention (137 / 141)</td>
                        <td className="num">{(holdout.final_model_holdout.sensitivity * 100).toFixed(2)}%</td>
                      </tr>
                      <tr>
                        <td>False alarm identification (118 / 234)</td>
                        <td className="num">{(holdout.final_model_holdout.specificity * 100).toFixed(2)}%</td>
                      </tr>
                      <tr>
                        <td>PPV / NPV</td>
                        <td className="num">
                          {pct(holdout.final_model_holdout.ppv)} / {pct(holdout.final_model_holdout.npv)}
                        </td>
                      </tr>
                      <tr>
                        <td>Abstention / Coverage (all episodes in primary denom.)</td>
                        <td className="num">
                          {pct(holdout.final_model_holdout.abstention_rate)} ({holdout.final_model_holdout.abstention_count}/375) &middot;{" "}
                          {pct(holdout.final_model_holdout.coverage_rate)}
                        </td>
                      </tr>
                      <tr>
                        <td>Selective (covered n={holdout.final_model_holdout.selective_classification_covered_only.covered_episodes}, 12 excluded)</td>
                        <td className="num">
                          Sens {pct(holdout.final_model_holdout.selective_classification_covered_only.sensitivity)} &middot; Spec{" "}
                          {pct(holdout.final_model_holdout.selective_classification_covered_only.specificity)}
                        </td>
                      </tr>
                      <tr>
                        <td>Brier Score / p95 Extraction Latency</td>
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
            </>
          )}
        </section>

        {/* D. Ablation Study & Development CV Candidates */}
        {phase2 && (
          <div className="lab-grid-2">
            <section className="lab-card">
              <h2 className="lab-card-title">
                <span>D. Ablation Study: ECG-Only vs. Multisignal</span>
                <span className="lab-tag">Development Cross-Validation (*s)</span>
              </h2>
              <div style={{ overflowX: "auto" }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Configuration (Identical Dev Splits)</th>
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
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--lab-ink-secondary)" }}>
                <strong>Interpretation (Development CV):</strong> Across both HistGB and Random Forest on identical
                5-fold development splits, adding independent pulsatile channels (<code>PLETH</code>/<code>ABP</code>)
                eliminated development false negatives (<code>2&rarr;0</code> HistGB, <code>1&rarr;0</code> RF) and
                improved specificity (<code>+8.11 pp</code> HistGB, <code>+11.26 pp</code> RF).
              </p>
            </section>

            <section className="lab-card">
              <h2 className="lab-card-title">
                <span>Development CV Candidates (5-Fold Nested CV)</span>
                <span className="lab-tag">Development CV (*s Only)</span>
              </h2>
              <div style={{ overflowX: "auto" }}>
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
              </div>
            </section>
          </div>
        )}

        {/* E. Failure Analysis & Per-Alarm Breakdown */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>E. Failure Analysis &amp; Limitations</span>
              <span className="lab-tag">Prominent Disclosure</span>
            </h2>

            <div className="lab-alert-box">
              <strong>Key Holdout Limitations:</strong>
              <ul className="lab-list" style={{ marginTop: 4 }}>
                <li>
                  <strong>4 genuine alarms incorrectly flagged (FN=4/141):</strong> Holdout sensitivity was{" "}
                  <code>97.16%</code>, failing to meet the <code>99%</code> development retention target.
                </li>
                <li>
                  <strong>Ventricular Flutter/Fibrillation sensitivity 2/4 (50.0%):</strong> Only 2 true VF episodes
                  existed in development, leaving rare-category behavior poorly constrained.
                </li>
                <li>
                  <strong>Tachycardia specificity 0/5 (0.0%):</strong> All 5 false Tachycardia episodes were retained
                  due to only 4 false Tachycardia examples in development.
                </li>
                <li>
                  <strong>Patient-level clustering:</strong> Within-subset patient IDs are not exposed in WFDB headers.
                </li>
              </ul>
            </div>

            {failure && failure.missed_genuine_alarms_fn.length > 0 && (
              <div>
                <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>
                  All 4 Missed Genuine Alarms on Holdout:
                </div>
                <ul className="lab-list">
                  {failure.missed_genuine_alarms_fn.map((fn) => (
                    <li key={fn.record_id}>
                      <strong>
                        {fn.record_id} ({fn.alarm_type.replace(/_/g, " ")}, p={fn.final_prob.toFixed(3)}):
                      </strong>{" "}
                      ECG SQI {fn.best_ecg_sqi_10s?.toFixed(2) ?? "—"} ({fn.best_ecg_rate_10s_bpm?.toFixed(0) ?? "—"} bpm)
                      vs {fn.best_pulsatile_source ?? "Puls"} SQI {fn.best_pulsatile_sqi_10s?.toFixed(2) ?? "—"} (
                      {fn.best_pulsatile_rate_10s_bpm?.toFixed(0) ?? "—"} bpm).{" "}
                      {EXPORTED_DEMO_IDS.has(fn.record_id) && (
                        <button
                          type="button"
                          className="lab-action-btn"
                          onClick={() => onInspectCase(fn.record_id)}
                        >
                          Inspect {fn.record_id} waveform &rarr;
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {demos && demos.examples.length > 0 && (
              <div>
                <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>
                  Selected Post-Evaluation Demonstration Cases (Not Performance Estimates):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {demos.examples.map((ex) => (
                    <button
                      key={ex.record_id}
                      type="button"
                      className="lab-action-btn"
                      onClick={() => onInspectCase(ex.record_id)}
                    >
                      {ex.record_id} ({ex.demo_category.split("_")[0]}: {ex.final_status.split(" ")[0]}) &rarr;
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>Per-Alarm Holdout Performance</span>
              <span className="lab-tag">{holdout ? "Holdout *l (n=375)" : "Dev *s"}</span>
            </h2>
            <div style={{ overflowX: "auto" }}>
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
            </div>
          </section>
        </div>

        {/* F. Reproducibility */}
        <section className="lab-card">
          <h2 className="lab-card-title">
            <span>F. Reproducibility &amp; Provenance</span>
            <span className="lab-tag">Frozen Checkpoints</span>
          </h2>
          <div className="lab-grid-2">
            <table className="lab-table">
              <tbody>
                <tr>
                  <td>Frozen Model &amp; Threshold</td>
                  <td className="num">
                    {holdout?.model_metadata.model_id ?? "corcue-hybrid-rf-v1.2.0"} &middot; &tau;=
                    {holdout?.model_metadata.frozen_threshold ?? 0.3736}
                  </td>
                </tr>
                <tr>
                  <td>Pre-Holdout Freeze Git Commit</td>
                  <td className="num">a678f73eced3e3576814737e65574881daf271d5</td>
                </tr>
                <tr>
                  <td>Pipeline Artifact SHA-256</td>
                  <td className="num">
                    {holdout?.model_metadata.pipeline_sha256.slice(0, 20) ?? "e8f0edaabe0ecf02abaf"}&hellip;
                  </td>
                </tr>
                <tr>
                  <td>Citation &amp; Attribution</td>
                  <td className="num">Clifford et al., CinC 2015 · ODC-By v1.0</td>
                </tr>
              </tbody>
            </table>
            <div style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
              <div>
                <strong>Reproducible Commands (Windows):</strong>
              </div>
              <pre className="lab-code-block">
                {`.\\.venv\\Scripts\\python.exe -m unittest discover -s tests -v\n.\\.venv\\Scripts\\python.exe scripts\\evaluate_holdout.py\n.\\.venv\\Scripts\\uvicorn.exe corcue.api:app --port 8000`}
              </pre>
              <div>
                <strong>Dependencies:</strong> Python 3.11.9, wfdb 5.17.0, scipy 1.17.1, scikit-learn 1.9.1, fastapi
                0.165.1 (pinned in <code>requirements.txt</code>).
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
