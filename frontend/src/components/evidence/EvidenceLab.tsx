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
        <div className="cm-cell cm-head">Actual \ Output</div>
        <div className="cm-cell cm-head">Corroborating / Insuff. (1)</div>
        <div className="cm-cell cm-head">Discordant Review (0)</div>

        <div className="cm-cell cm-head">True Alarm (1, n=141)</div>
        <div className="cm-cell">
          <div className="cm-val">{m.tp}</div>
          <div className="cm-sub">TP (Retained)</div>
        </div>
        <div className="cm-cell" style={{ background: m.fn > 0 ? "#fef2f2" : undefined }}>
          <div className="cm-val">{m.fn}</div>
          <div className="cm-sub">FN (Missed True)</div>
        </div>

        <div className="cm-cell cm-head">False Alarm (0, n=234)</div>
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

interface ChartRow {
  label: string;
  sensitivity: number;
  specificity: number;
  score: number;
  highlight?: boolean;
}

function HoldoutComparisonChart({ rows }: { rows: ChartRow[] }) {
  const width = 620;
  const rowHeight = 48;
  const topPad = 24;
  const height = topPad + rows.length * rowHeight + 16;
  const labelW = 205;
  const barW = 300;

  return (
    <svg
      className="lab-chart-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Locked holdout comparison of genuine alarm sensitivity (n=141) and false alarm specificity (n=234)"
    >
      <text x={labelW} y={14} fontSize={10.5} fill="#475261" fontWeight={600}>
        Genuine Retention / Sensitivity (n=141) &amp; False-Alarm Specificity (n=234)
      </text>
      <line x1={labelW} y1={topPad - 4} x2={labelW} y2={height - 10} stroke="#dad6cb" />
      <line x1={labelW + barW} y1={topPad - 4} x2={labelW + barW} y2={height - 10} stroke="#dad6cb" strokeDasharray="3 3" />

      {rows.map((r, i) => {
        const y = topPad + i * rowHeight;
        const sensW = Math.max(2, r.sensitivity * barW);
        const specW = Math.max(2, r.specificity * barW);
        return (
          <g key={r.label}>
            <text
              x={4}
              y={y + 15}
              fontSize={11.5}
              fontWeight={r.highlight ? 700 : 500}
              fill="#151921"
            >
              {r.label}
            </text>
            <text x={4} y={y + 31} fontSize={10} fill="#6e7785">
              Challenge Score {r.score.toFixed(4)}
            </text>

            <rect x={labelW} y={y + 6} width={barW} height={11} fill="#efece4" rx={1} />
            <rect x={labelW} y={y + 6} width={sensW} height={11} fill={r.highlight ? "#0f4c81" : "#64748b"} rx={1} />
            <text x={labelW + barW + 8} y={y + 15} fontSize={10.5} fill="#151921">
              Sens {(r.sensitivity * 100).toFixed(1)}%
            </text>

            <rect x={labelW} y={y + 22} width={barW} height={11} fill="#efece4" rx={1} />
            <rect x={labelW} y={y + 22} width={specW} height={11} fill={r.highlight ? "#2f855a" : "#94a3b8"} rx={1} />
            <text x={labelW + barW + 8} y={y + 31} fontSize={10.5} fill="#151921">
              Spec {(r.specificity * 100).toFixed(1)}%
            </text>
          </g>
        );
      })}
    </svg>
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

  const holdoutChartRows: ChartRow[] = holdout
    ? [
        {
          label: "All-Genuine Baseline",
          sensitivity: holdout.comparators_holdout.baseline_0_all_genuine.sensitivity,
          specificity: holdout.comparators_holdout.baseline_0_all_genuine.specificity,
          score: holdout.comparators_holdout.baseline_0_all_genuine.challenge_2015_score,
        },
        {
          label: "Deterministic Rule (B1)",
          sensitivity: holdout.comparators_holdout.baseline_1_deterministic_rule.sensitivity,
          specificity: holdout.comparators_holdout.baseline_1_deterministic_rule.specificity,
          score: holdout.comparators_holdout.baseline_1_deterministic_rule.challenge_2015_score,
        },
        {
          label: "Original HistGB (C0)",
          sensitivity: holdout.comparators_holdout.c0_frozen_histgb_v11.sensitivity,
          specificity: holdout.comparators_holdout.c0_frozen_histgb_v11.specificity,
          score: holdout.comparators_holdout.c0_frozen_histgb_v11.challenge_2015_score,
        },
        {
          label: `Corcue Hybrid RF (C3b)`,
          sensitivity: holdout.final_model_holdout.sensitivity,
          specificity: holdout.final_model_holdout.specificity,
          score: holdout.final_model_holdout.challenge_2015_score,
          highlight: true,
        },
      ]
    : [];

  return (
    <div className="evidence-lab-page">
      <div className="lab-container">
        <header className="lab-masthead">
          <div>
            <div className="lab-kicker">Corcue Scientific Evidence Lab &middot; Frozen Empirical Report</div>
            <h1 className="lab-title">Secondary Verification Evaluation &amp; Failure Audit</h1>
            <p className="lab-subtitle">
              Research prototype evaluated once on 375 previously unseen PhysioNet Challenge 2015 holdout recordings (
              <code>*l</code>). Not clinically validated; never suppresses or overrides bedside alarms. RF score outputs
              are uncalibrated operating scores, not calibrated probabilities.
            </p>
          </div>
          <div className="lab-meta-box">
            <div>Protocol v{protocol.protocol_version}</div>
            <div>{holdout ? holdout.model_metadata.model_id : `Schema v${dev.feature_schema_version}`}</div>
            <div>Threshold &tau; = {holdout?.model_metadata.frozen_threshold ?? 0.3736}</div>
          </div>
        </header>

        {/* 1. Principal Findings First */}
        {holdout && (
          <section className="evidence-hero-strip" aria-label="Principal held-out findings">
            <div className="hero-stat-card">
              <div className="hero-stat-label">False Alarms Flagged (Specificity)</div>
              <div className="hero-stat-value">{(holdout.final_model_holdout.specificity * 100).toFixed(2)}%</div>
              <div className="hero-stat-sub">
                TN=118 / 234 false alarms {fmtCi(holdout.final_model_holdout.ci_95_episode_level.specificity_95ci)}
              </div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Genuine Alarms Retained (Sensitivity)</div>
              <div className="hero-stat-value">{(holdout.final_model_holdout.sensitivity * 100).toFixed(2)}%</div>
              <div className="hero-stat-sub">
                TP=137 / 141 true alarms (below 99% dev target)
              </div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Missed True Alarms (Holdout FN)</div>
              <div className="hero-stat-value" style={{ color: "#9b1c1c" }}>
                {holdout.final_model_holdout.fn} / 141
              </div>
              <div className="hero-stat-sub">f543l, f545l, v221l, v815l reviewed below</div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Holdout Abstention (Insufficient)</div>
              <div className="hero-stat-value">{holdout.final_model_holdout.abstention_count} / 375</div>
              <div className="hero-stat-sub">
                {(holdout.final_model_holdout.abstention_rate * 100).toFixed(2)}% abstained · 0 errors
              </div>
            </div>
          </section>
        )}

        {/* 2. Locked Holdout Evaluation + Prominent Limitations Side-by-Side */}
        <section className="lab-card">
          <h2 className="lab-card-title">
            <span>
              1. Principal Held-Out Results &amp; Baseline Comparison (n={holdout?.episodes_evaluated ?? 375} <code>*l</code>,{" "}
              &le;{holdout?.pre_alarm_boundary_seconds ?? 300}s)
            </span>
            <span className="lab-tag">
              {holdout
                ? `AUROC ${holdout.final_model_holdout.auroc.toFixed(4)} · Mean ${holdout.latency_ms_per_episode.feature_extraction_mean_ms} ms`
                : "Evaluation pending"}
            </span>
          </h2>

          {!holdout ? (
            <div className="lab-pending-box">Evaluation pending</div>
          ) : (
            <>
              <div className="lab-grid-2">
                <div>
                  <HoldoutComparisonChart rows={holdoutChartRows} />
                </div>
                <div className="lab-alert-box">
                  <strong>Critical Scientific &amp; Safety Limitations (Read Alongside Results):</strong>
                  <ul className="lab-list" style={{ marginTop: 6 }}>
                    <li>
                      <strong>99% retention target missed:</strong> Holdout sensitivity was <code>97.16%</code>{" "}
                      (<code>137/141</code>, FN=<code>4</code>) vs <code>100.0%</code> in development CV.
                    </li>
                    <li>
                      <strong>Ventricular Flutter/Fibrillation (2/4, 50.0%):</strong> Only 2 true VF cases existed in
                      development, leaving rare VF categories under-constrained.
                    </li>
                    <li>
                      <strong>Tachycardia specificity (0/5, 0.0%):</strong> All 5 false Tachycardia alarms were
                      retained (only 4 false Tachycardia episodes in development).
                    </li>
                    <li>
                      <strong>Uncalibrated RF outputs &amp; patient clustering:</strong> Model scores are uncalibrated RF
                      scores (Brier <code>{holdout.final_model_holdout.brier_score.toFixed(4)}</code>), and within-split
                      patient IDs are not published in WFDB headers.
                    </li>
                  </ul>
                </div>
              </div>

              <div style={{ overflowX: "auto", marginTop: 6 }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Frozen Model (Trained on Dev *s Only, n=375)</th>
                      <th className="num">TP / 141</th>
                      <th className="num">FP</th>
                      <th className="num">TN / 234</th>
                      <th className="num">FN</th>
                      <th className="num">Sensitivity (95% CI, n=141)</th>
                      <th className="num">Specificity (95% CI, n=234)</th>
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
                      <td className="num">
                        {holdout.comparators_holdout.baseline_0_all_genuine.challenge_2015_score.toFixed(4)}
                      </td>
                      <td className="num">—</td>
                    </tr>
                    <tr>
                      <td>Deterministic Physiological Baseline (Baseline 1)</td>
                      <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.tp}</td>
                      <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.fp}</td>
                      <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.tn}</td>
                      <td className="num">{holdout.comparators_holdout.baseline_1_deterministic_rule.fn}</td>
                      <td className="num">
                        {pct(holdout.comparators_holdout.baseline_1_deterministic_rule.sensitivity)}
                      </td>
                      <td className="num">
                        {pct(holdout.comparators_holdout.baseline_1_deterministic_rule.specificity)}
                      </td>
                      <td className="num">
                        {holdout.comparators_holdout.baseline_1_deterministic_rule.challenge_2015_score.toFixed(4)}
                      </td>
                      <td className="num">—</td>
                    </tr>
                    <tr>
                      <td>Original HistGB (C0, v1.1.0, parity-verified with v1.2.0)</td>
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
                        <td>Genuine alarm retention (137 / 141 true)</td>
                        <td className="num">{(holdout.final_model_holdout.sensitivity * 100).toFixed(2)}%</td>
                      </tr>
                      <tr>
                        <td>False alarm identification (118 / 234 false)</td>
                        <td className="num">{(holdout.final_model_holdout.specificity * 100).toFixed(2)}%</td>
                      </tr>
                      <tr>
                        <td>PPV / NPV (all 375 episodes in denom.)</td>
                        <td className="num">
                          {pct(holdout.final_model_holdout.ppv)} / {pct(holdout.final_model_holdout.npv)}
                        </td>
                      </tr>
                      <tr>
                        <td>Abstention / Coverage (all 375 episodes)</td>
                        <td className="num">
                          {holdout.final_model_holdout.abstention_count}/375 ({pct(holdout.final_model_holdout.abstention_rate)}) &middot;{" "}
                          {pct(holdout.final_model_holdout.coverage_rate)}
                        </td>
                      </tr>
                      <tr>
                        <td>
                          Selective (covered n={holdout.final_model_holdout.selective_classification_covered_only.covered_episodes}, 12 excluded)
                        </td>
                        <td className="num">
                          Sens {pct(holdout.final_model_holdout.selective_classification_covered_only.sensitivity)} &middot; Spec{" "}
                          {pct(holdout.final_model_holdout.selective_classification_covered_only.specificity)}
                        </td>
                      </tr>
                      <tr>
                        <td>Brier Score (uncalibrated) / p95 Extraction Latency</td>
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

        {/* 3. Failure Analysis & Per-Alarm Breakdown */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>2. Failure Analysis &amp; Demonstration Journeys</span>
              <span className="lab-tag">Post-Eval Inspection</span>
            </h2>

            {failure && failure.missed_genuine_alarms_fn.length > 0 && (
              <div>
                <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>
                  All 4 Missed Genuine Alarms on Holdout (FN=4 / 141 true alarms):
                </div>
                <ul className="lab-list">
                  {failure.missed_genuine_alarms_fn.map((fn) => (
                    <li key={fn.record_id}>
                      <strong>
                        {fn.record_id} ({fn.alarm_type.replace(/_/g, " ")}, RF score={fn.final_prob.toFixed(3)}):
                      </strong>{" "}
                      Best ECG SQI {fn.best_ecg_sqi_10s?.toFixed(2) ?? "—"} ({fn.best_ecg_rate_10s_bpm?.toFixed(0) ?? "—"} bpm)
                      vs {fn.best_pulsatile_source ?? "Puls"} SQI {fn.best_pulsatile_sqi_10s?.toFixed(2) ?? "—"} (
                      {fn.best_pulsatile_rate_10s_bpm?.toFixed(0) ?? "—"} bpm).{" "}
                      {EXPORTED_DEMO_IDS.has(fn.record_id) && (
                        <button
                          type="button"
                          className="lab-action-btn"
                          onClick={() => onInspectCase(fn.record_id)}
                        >
                          Inspect {fn.record_id} &rarr;
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {demos && demos.examples.length > 0 && (
              <div>
                <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                  4-Case Holdout Demonstration Journey (Qualitative Only — Not Performance Estimates):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {demos.examples.map((ex) => (
                    <button
                      key={ex.record_id}
                      type="button"
                      className="lab-action-btn"
                      onClick={() => onInspectCase(ex.record_id)}
                    >
                      {ex.record_id}: {ex.alarm_type.replace(/_/g, " ")} ({ex.final_status.split(" ")[0]}) &rarr;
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

        {/* 4. Multisignal Ablation & Dev CV */}
        {phase2 && (
          <div className="lab-grid-2">
            <section className="lab-card">
              <h2 className="lab-card-title">
                <span>3. Ablation Study: ECG-Only vs. Multisignal</span>
                <span className="lab-tag">Dev CV Only (*s, n=375)</span>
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
                <strong>Scope note:</strong> Ablation was measured on 5-fold development CV (<code>*s</code>, n=375),
                showing zero dev FNs and higher dev specificity (+8.11 pp HistGB, +11.26 pp RF) when adding{" "}
                <code>PLETH</code>/<code>ABP</code>. Holdout generalizes the frozen multisignal C3b model only.
              </p>
            </section>

            <section className="lab-card">
              <h2 className="lab-card-title">
                <span>Development CV Candidates (5-Fold Nested CV)</span>
                <span className="lab-tag">Dev CV Only (*s, n=375)</span>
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

        {/* 5. Methodology, Dataset Separation & Reproducibility */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>4. Dataset Audit &amp; Split Isolation</span>
              <span className="lab-tag">PhysioNet v{protocol.dataset.version}</span>
            </h2>
            <div style={{ overflowX: "auto" }}>
              <table className="lab-table">
                <tbody>
                  <tr>
                    <td>Primary Dataset &amp; License</td>
                    <td className="num">
                      {protocol.dataset.doi} &middot; {protocol.dataset.license}
                    </td>
                  </tr>
                  <tr>
                    <td>Records Audited / Sampling</td>
                    <td className="num">
                      {audit.loaded_ok_count} / {audit.total_alarms_rows} &middot; {protocol.dataset.sampling_rate_hz} Hz
                      (&le;{protocol.pre_alarm_boundary.max_duration_seconds}s)
                    </td>
                  </tr>
                  <tr>
                    <td>Development Split (<code>*s</code>, 300s)</td>
                    <td className="num">
                      n={protocol.splits.development.record_count} ({protocol.splits.development.true_alarms}T /{" "}
                      {protocol.splits.development.false_alarms}F)
                    </td>
                  </tr>
                  <tr>
                    <td>Locked Holdout Split (<code>*l</code>, &le;300s)</td>
                    <td className="num">
                      n={protocol.splits.locked_holdout.record_count} ({protocol.splits.locked_holdout.true_alarms}T /{" "}
                      {protocol.splits.locked_holdout.false_alarms}F)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ margin: 0, fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
              <strong>Cross-split disclosure:</strong> Milestone 1 audit recorded aggregate <code>*l</code> label counts
              and 2 header strings (<code>v101l</code>, <code>a103l</code>); zero holdout waveforms were plotted or
              inspected prior to model freeze.
            </p>
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              <span>Reproducibility &amp; Frozen Checkpoints</span>
              <span className="lab-tag">Artifact Integrity</span>
            </h2>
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
            <pre className="lab-code-block">
              {`.\\.venv\\Scripts\\python.exe -m unittest discover -s tests -v\n.\\.venv\\Scripts\\python.exe scripts\\evaluate_holdout.py\n.\\.venv\\Scripts\\uvicorn.exe corcue.api:app --port 8000`}
            </pre>
            <div style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
              Portable Python requirements in UTF-8 <code>requirements.txt</code>; exact frozen snapshot preserved in{" "}
              <code>requirements-pinned.txt</code>.
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
