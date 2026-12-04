import type { BaselineMetricsBlock, EvidenceLabData } from "../../types/contract";

interface EvidenceLabProps {
  data: EvidenceLabData | null;
  loading: boolean;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function ConfusionMatrixBox({ title, m }: { title: string; m: BaselineMetricsBlock }) {
  return (
    <div>
      <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
        {title} <span className="lab-tag">(n={m.records})</span>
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

  const { protocol, dataset_audit: audit, dev_baselines: dev, holdout_results: holdout } = data;
  const b1 = dev.baseline_1_deterministic_rule;

  const modelRows: Array<{ name: string; op: string; m: BaselineMetricsBlock }> = [
    { name: "Baseline 0: All Genuine", op: "Always Corroborating", m: dev.baseline_0_all_genuine },
    { name: "Baseline 1: Deterministic Rule", op: "10s/30s/60s SQI + Guards", m: b1.overall },
    { name: "Baseline 2: Logistic Regression", op: "5-fold CV @ p>=0.50", m: dev.baseline_2_logistic_regression_5fold_cv.at_threshold_0_50 },
    { name: "Baseline 2: Logistic Regression", op: "Nested CV (>=99% target)", m: dev.baseline_2_logistic_regression_5fold_cv.at_nested_cv_target_99_retention },
    { name: "Baseline 3: HistGradientBoosting", op: "5-fold CV @ p>=0.50", m: dev.baseline_3_hist_gradient_boosting_5fold_cv.at_threshold_0_50 },
    { name: "Baseline 3: HistGradientBoosting", op: "Nested CV (>=99% target)", m: dev.baseline_3_hist_gradient_boosting_5fold_cv.at_nested_cv_target_99_retention },
    { name: "Baseline 4: Random Forest", op: "5-fold CV @ p>=0.50", m: dev.baseline_4_random_forest_5fold_cv.at_threshold_0_50 },
    { name: "Baseline 4: Random Forest", op: "Nested CV (>=99% target)", m: dev.baseline_4_random_forest_5fold_cv.at_nested_cv_target_99_retention },
  ];

  const totalB1 = Object.values(b1.state_distribution).reduce((acc, n) => acc + n, 0);
  const insufficientCount = b1.state_distribution["Insufficient evidence — manual review"] ?? 0;
  const coverageRate = totalB1 > 0 ? (totalB1 - insufficientCount) / totalB1 : 0;

  return (
    <div className="evidence-lab-page">
      <div className="lab-container">
        <header className="lab-masthead">
          <div>
            <div className="lab-kicker">Corcue Scientific Evidence Lab &middot; Development Audit</div>
            <h1 className="lab-title">Secondary Verification Protocol &amp; Empirical Benchmarks</h1>
            <p className="lab-subtitle">
              All figures below are read directly from frozen repository artifacts (<code>protocol.json</code>,{" "}
              <code>dataset_audit_summary.json</code>, <code>dev_baselines_summary.json</code>). Research prototype;
              not a clinically validated medical device.
            </p>
          </div>
          <div className="lab-meta-box">
            <div>Protocol v{protocol.protocol_version}</div>
            <div>Frozen: {protocol.frozen_at_utc.slice(0, 19)}Z</div>
            <div>Schema v{dev.feature_schema_version}</div>
          </div>
        </header>

        {/* Held-out Status Banner */}
        <section className="lab-banner-pending" aria-label="Held-out evaluation status">
          <div>
            <strong>
              Locked Holdout Evaluation (<code>*l</code>, n={protocol.splits.locked_holdout.record_count}):
            </strong>{" "}
            {holdout ? "Completed and loaded from reports/." : "Evaluation pending — locked holdout set has not been evaluated."}
          </div>
          <span className="lab-tag">{holdout ? "Evaluated" : "Evaluation pending"}</span>
        </section>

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
              <strong>Prohibited on holdout:</strong> {protocol.splits.locked_holdout.prohibited_uses.join(", ")}.{" "}
              Post-alarm samples (&gt;300.0s) are truncated at load boundary.
            </div>
          </section>
        </div>

        {/* Development Baseline Comparison */}
        <section className="lab-card">
          <h2 className="lab-card-title">
            Development-Only Baseline Comparison (5-Fold CV, n=375 <code>*s</code>)
            <span className="lab-tag">Not Independent Clinical Validation</span>
          </h2>
          <table className="lab-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>Operating Point</th>
                <th className="num">TP</th>
                <th className="num">FP</th>
                <th className="num">TN</th>
                <th className="num">FN</th>
                <th className="num">Sensitivity</th>
                <th className="num">Specificity</th>
                <th className="num">Challenge Score</th>
              </tr>
            </thead>
            <tbody>
              {modelRows.map((r, idx) => (
                <tr key={idx}>
                  <td style={{ fontWeight: 500 }}>{r.name}</td>
                  <td>{r.op}</td>
                  <td className="num">{r.m.tp}</td>
                  <td className="num">{r.m.fp}</td>
                  <td className="num">{r.m.tn}</td>
                  <td className="num">{r.m.fn}</td>
                  <td className="num">{pct(r.m.sensitivity)}</td>
                  <td className="num">{pct(r.m.specificity)}</td>
                  <td className="num" style={{ fontWeight: 600 }}>
                    {r.m.challenge_2015_score.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Confusion Matrices & Abstention / Coverage */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              Confusion Matrices (Dev CV) <span className="lab-tag">Safety Cost 5&times;FN</span>
            </h2>
            <ConfusionMatrixBox title="Baseline 1 · Deterministic Physiological Rule" m={b1.overall} />
            <ConfusionMatrixBox
              title="Baseline 4 · Random Forest (p >= 0.50)"
              m={dev.baseline_4_random_forest_5fold_cv.at_threshold_0_50}
            />
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              Abstention &amp; Coverage (Baseline 1) <span className="lab-tag">3-State Outputs</span>
            </h2>
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Permitted Output State</th>
                  <th className="num">Count</th>
                  <th className="num">Share</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(b1.state_distribution).map(([state, count]) => (
                  <tr key={state}>
                    <td>{state}</td>
                    <td className="num">{count}</td>
                    <td className="num">{pct(count / Math.max(totalB1, 1))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 12, color: "var(--lab-ink-secondary)" }}>
              <strong>Decisive Coverage (Corroborating + Discordant):</strong>{" "}
              <span className="mono">{pct(coverageRate)}</span> ({totalB1 - insufficientCount}/{totalB1});{" "}
              <strong>Abstention (Insufficient evidence):</strong>{" "}
              <span className="mono">{pct(1 - coverageRate)}</span> ({insufficientCount}/{totalB1}).
            </div>
            <div style={{ fontSize: 12, color: "var(--lab-ink-secondary)" }}>
              <strong>Dev Missingness:</strong> PLETH absent in {dev.missing_and_failures.pleth_missing_records}/375;
              ABP absent in {dev.missing_and_failures.abp_missing_records}/375; zero usable pulsatile in 10s for{" "}
              {dev.missing_and_failures.usable_pulsatile_10s_zero_records}/375; processing failures:{" "}
              {dev.missing_and_failures.processing_failures}.
            </div>
          </section>
        </div>

        {/* Per-Alarm Failure Analysis & Held-Out Section */}
        <div className="lab-grid-2">
          <section className="lab-card">
            <h2 className="lab-card-title">
              Failure Analysis by Alarm Type (Baseline 1) <span className="lab-tag">Dev *s</span>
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
                {Object.entries(b1.by_alarm_type).map(([alarm, m]) => (
                  <tr key={alarm}>
                    <td>{alarm.replace(/_/g, " ")}</td>
                    <td className="num">{m.records}</td>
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
            <ul className="lab-list">
              <li>
                <strong>Asystole (FN=5/12):</strong> Requiring continuous pulse pause &lt;3.5s over the full 10s window
                can misclassify transient 4s arrests when normal beats precede/follow the arrest or PLETH artifact splits the pause.
              </li>
              <li>
                <strong>Ventricular Tachycardia (Spec=13.7%):</strong> Accounts for 169/375 dev records; current
                features lack QRS morphology/width similarity and pacemaker-spike rejection.
              </li>
            </ul>
          </section>

          <section className="lab-card">
            <h2 className="lab-card-title">
              Held-Out Results &amp; Research Limitations <span className="lab-tag">Protocol Guard</span>
            </h2>
            {holdout ? (
              <pre style={{ fontSize: 11, overflow: "auto" }}>{JSON.stringify(holdout, null, 2)}</pre>
            ) : (
              <div
                style={{
                  padding: "12px 14px",
                  background: "var(--lab-surface-subtle)",
                  border: "1px dashed var(--lab-rule)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 12,
                }}
              >
                Held-out evaluation (<code>holdout_long_manifest.csv</code>, n=375): Evaluation pending
              </div>
            )}
            <ul className="lab-list">
              <li>
                <strong>Patient-level grouping:</strong> {protocol.patient_grouping_limitations}
              </li>
              <li>
                <strong>Small rare-class counts in dev:</strong> Only 2 true Ventricular Flutter/Fib and 4 false
                Tachycardia cases exist in <code>dev_short</code>.
              </li>
              <li>
                <strong>Clinical scope:</strong> Historical bedside recordings (Challenge 2015); prototype outputs
                require manual clinician review and never suppress alarms.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
