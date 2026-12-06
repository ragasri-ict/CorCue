import { useEffect, useState } from "react";
import type { BaselineMetricsBlock, EvidenceLabData, ResilienceShowcaseCase } from "../../types/contract";
import { ResilienceSignalCanvas } from "./ResilienceSignalCanvas";

interface EvidenceLabProps {
  data: EvidenceLabData | null;
  loading: boolean;
  onInspectCase: (recordId: string) => void;
  onOpenChallenge?: () => void;
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function pct2(v: number): string {
  return `${(v * 100).toFixed(2)}%`;
}

function fmtCi(ci?: [number, number]): string {
  if (!ci) return "";
  return ` [${pct(ci[0])}–${pct(ci[1])}]`;
}

function ConfusionMatrixBox({ title, trueLabel, falseLabel, m }: { title: string; trueLabel: string; falseLabel: string; m: BaselineMetricsBlock }) {
  return (
    <div>
      <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
        {title} <span className="lab-tag">(n={m.records ?? m.tp + m.fp + m.tn + m.fn})</span>
      </div>
      <div className="cm-grid">
        <div className="cm-cell cm-head">Actual \ Output</div>
        <div className="cm-cell cm-head">Corroborating / Insuff. (1)</div>
        <div className="cm-cell cm-head">Discordant Review (0)</div>

        <div className="cm-cell cm-head">{trueLabel}</div>
        <div className="cm-cell">
          <div className="cm-val">{m.tp}</div>
          <div className="cm-sub">TP (Retained)</div>
        </div>
        <div className="cm-cell" style={{ background: m.fn > 0 ? "#fef2f2" : undefined }}>
          <div className="cm-val">{m.fn}</div>
          <div className="cm-sub">FN (Missed True)</div>
        </div>

        <div className="cm-cell cm-head">{falseLabel}</div>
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

function HorizontalMetricsChart({ rows, title }: { rows: ChartRow[]; title: string }) {
  const width = 620;
  const rowHeight = 46;
  const topPad = 32;
  const height = topPad + rows.length * rowHeight + 18;
  const labelW = 218;
  const barW = 280;

  return (
    <svg className="lab-chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
      <text x={labelW} y={13} fontSize={10.5} fill="#475261" fontWeight={600}>
        {title}
      </text>
      <text x={labelW} y={26} fontSize={9.5} fill="#6e7785">0%</text>
      <text x={labelW + barW * 0.5 - 8} y={26} fontSize={9.5} fill="#6e7785">50%</text>
      <text x={labelW + barW - 18} y={26} fontSize={9.5} fill="#6e7785">100%</text>
      <line x1={labelW} y1={topPad - 2} x2={labelW} y2={height - 10} stroke="#dad6cb" />
      <line x1={labelW + barW * 0.5} y1={topPad - 2} x2={labelW + barW * 0.5} y2={height - 10} stroke="#e5e2d9" strokeDasharray="2 2" />
      <line x1={labelW + barW} y1={topPad - 2} x2={labelW + barW} y2={height - 10} stroke="#dad6cb" strokeDasharray="3 3" />

      {rows.map((r, i) => {
        const y = topPad + i * rowHeight;
        const sensW = Math.max(2, Math.min(barW, r.sensitivity * barW));
        const specW = Math.max(2, Math.min(barW, r.specificity * barW));
        return (
          <g key={r.label}>
            <text x={4} y={y + 15} fontSize={11.5} fontWeight={r.highlight ? 700 : 500} fill="#151921">
              {r.label}
            </text>
            <text x={4} y={y + 30} fontSize={10} fill="#6e7785">
              Challenge Score {r.score.toFixed(4)}
            </text>

            <rect x={labelW} y={y + 6} width={barW} height={10} fill="#efece4" rx={1} />
            <rect x={labelW} y={y + 6} width={sensW} height={10} fill={r.highlight ? "#0f4c81" : "#64748b"} rx={1} />
            <text x={labelW + barW + 8} y={y + 15} fontSize={10.5} fill="#151921">
              Sens {(r.sensitivity * 100).toFixed(1)}%
            </text>

            <rect x={labelW} y={y + 21} width={barW} height={10} fill="#efece4" rx={1} />
            <rect x={labelW} y={y + 21} width={specW} height={10} fill={r.highlight ? "#2f855a" : "#94a3b8"} rx={1} />
            <text x={labelW + barW + 8} y={y + 30} fontSize={10.5} fill="#151921">
              Spec {(r.specificity * 100).toFixed(1)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const EXPORTED_CASES = new Set(["v579l", "v179l", "a185l", "v221l", "f543l", "f545l", "v815l", "t383l"]);

interface PairedComparisonBlock {
  n_episodes: number;
  bootstrap_replicates: number;
  delta_sensitivity_pp: { point: number; ci_95: [number, number] };
  delta_specificity_pp: { point: number; ci_95: [number, number] };
  delta_challenge_score: { point: number; ci_95: [number, number] };
  paired_mcnemar: {
    overall_corcue_only_right: number;
    overall_comp_only_right: number;
    overall_exact_p: number;
    false_alarms_exact_p: number;
    true_alarms_exact_p: number;
  };
}

interface Per100Bucket {
  count: number;
  denominator: number;
  per_100: number;
  per_100_95ci: [number, number];
}

interface OperatingSweepRow {
  threshold: number;
  is_frozen_operating_point: boolean;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  sensitivity: number;
  specificity: number;
  challenge_score: number;
  abstentions: number;
  coverage_rate: number;
  covered_selective_fn_risk: number;
}

interface CalibrationCohortBlock {
  note: string;
  n_episodes: number;
  brier_uncalibrated: number;
  ece_quantile_8bin: number;
  mce_quantile_8bin: number;
  bins: Array<{
    bin: number;
    count: number;
    true_events: number;
    score_min: number;
    score_max: number;
    mean_score: number;
    observed_true_rate: number;
    abs_gap: number;
  }>;
}

interface CostRatioPolicyRow {
  policy_key: string;
  label: string;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  fn_per_100_alarms: number;
  fp_per_100_alarms: number;
  cost_per_100_at_ratio: Record<string, number>;
}

interface StatisticalSupplementData {
  paired_holdout_comparisons: Record<string, PairedComparisonBlock>;
  per_100_tradeoff: Record<
    string,
    {
      n_episodes: number;
      ci_method: string;
      clinical_caveat: string;
      breakdown: Record<string, Per100Bucket>;
    }
  >;
  operating_point_sweep_posthoc: {
    note: string;
    holdout_375: OperatingSweepRow[];
  };
  calibration_descriptive: {
    holdout_375: CalibrationCohortBlock;
    external_vtac_482: CalibrationCohortBlock;
  };
  cost_ratio_sensitivity_holdout: {
    disclaimer: string;
    noisy_ecg_stress_note: string;
    policies_clean_holdout_375: CostRatioPolicyRow[];
  };
}

interface RedteamVerificationData {
  future_leakage_invariance: {
    scope: string;
    ch2015_records_tested: number;
    vtac_records_tested: number;
    total_records_tested: number;
    max_abs_feature_diff: number;
    max_abs_score_diff: number;
    float64_rounding_note: string;
    decision_mismatches: number;
    invariance_passed: boolean;
  };
  split_and_waveform_separation: {
    dev_records: number;
    holdout_records: number;
    overlapping_record_ids: string[];
    overlapping_numeric_stems: string[];
    cross_split_duplicate_prealarm_waveforms: number;
    dev_unique_waveform_hashes: number;
    holdout_unique_waveform_hashes: number;
    run_phase2_uses_holdout_manifest: boolean;
    freeze_final_loads_only_dev_subset: boolean;
    patient_id_limitation: string;
  };
  deterministic_dev_retraining_check: {
    frozen_model_unmodified: boolean;
    frozen_pipeline_sha256: string;
    retrained_joblib_sha256: string;
    joblib_bytes_identical: boolean;
    note_on_pickle_hash: string;
    feature_importance_max_abs_diff: number;
    holdout_375_max_abs_prob_diff: number;
    holdout_375_identical_binary_decisions: number;
    scope: string;
  };
}

const PAIRED_LABELS: Record<string, string> = {
  vs_li_silva_v05_adapted: "vs. Li & Silva v0.5 Adaptation (16s Pulsatile Rule)",
  vs_baseline_1_rule: "vs. Baseline 1 Multi-Window Deterministic Rule",
  vs_baseline_0_all_genuine: "vs. Baseline 0 All-Genuine Pass-Through",
  vs_c0_histgb_v11: "vs. C0 Frozen HistGB v1.1.0",
};

function fmtSignedPp(b: { point: number; ci_95: [number, number] }, suffix = " pp"): string {
  const sign = b.point >= 0 ? "+" : "";
  const s0 = b.ci_95[0] >= 0 ? "+" : "";
  const s1 = b.ci_95[1] >= 0 ? "+" : "";
  return `${sign}${b.point.toFixed(suffix ? 2 : 4)}${suffix} [${s0}${b.ci_95[0].toFixed(suffix ? 2 : 4)}, ${s1}${b.ci_95[1].toFixed(suffix ? 2 : 4)}]`;
}

function fmtExactP(p: number): string {
  return p < 0.0001 ? "< 0.0001" : p.toFixed(4);
}

export function EvidenceLab({ data, loading, onInspectCase, onOpenChallenge }: EvidenceLabProps) {
  const [resilienceCases, setResilienceCases] = useState<Record<string, ResilienceShowcaseCase> | null>(null);
  const [statSupp, setStatSupp] = useState<StatisticalSupplementData | null>(null);
  const [redteamData, setRedteamData] = useState<RedteamVerificationData | null>(null);
  const [selectedResId, setSelectedResId] = useState<string>("v579l");
  const [selectedResMode, setSelectedResMode] = useState<string>("all_pulsatile_removed");

  useEffect(() => {
    fetch("/data/resilience_cases.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Record<string, ResilienceShowcaseCase> | null) => {
        if (d) {
          setResilienceCases(d);
          const keys = Object.keys(d);
          if (keys.length > 0 && !d[selectedResId]) setSelectedResId(keys[0]);
        }
      })
      .catch(() => setResilienceCases(null));

    fetch("/data/statistical_supplement.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((s: StatisticalSupplementData | null) => setStatSupp(s))
      .catch(() => setStatSupp(null));

    fetch("/data/redteam_verification.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((rt: RedteamVerificationData | null) => setRedteamData(rt))
      .catch(() => setRedteamData(null));
  }, []);

  if (loading || !data || !data.protocol || !data.dataset_audit || !data.dev_baselines) {
    return (
      <div className="evidence-lab-page">
        <div className="lab-container" style={{ padding: "56px 24px", textAlign: "center" }}>
          <div className="loading-brand-box">
            <img src="/brand/corcue-monogram.png" alt="CorCue" width={40} height={40} />
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--lab-ink)" }}>
              {loading ? "Loading frozen empirical monograph..." : "Research artifacts unavailable."}
            </div>
            <div style={{ fontSize: 12, color: "var(--lab-ink-secondary)" }}>
              CorCue &middot; Beyond the beep.
            </div>
          </div>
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
    baselines_comparison: baseComp,
    external_validation: extVal,
    failure_atlas: atlas,
    external_failure_atlas: extAtlas,
    signal_resilience: resilience,
    safety_failure_investigation: safetyAudit,
    cpu_latency_profile: cpuLat,
  } = data;

  const phase2Candidates = phase2 ? Object.entries(phase2.candidates) : [];
  const ablationEntries = phase2 ? Object.entries(phase2.ablation_ecg_only_vs_multisignal) : [];
  const officialAdaptHold = baseComp?.official_sample_adaptation?.locked_holdout_375;

  const holdoutChartRows: ChartRow[] = holdout
    ? [
        {
          label: "All-Genuine (Baseline 0)",
          sensitivity: holdout.comparators_holdout.baseline_0_all_genuine.sensitivity,
          specificity: holdout.comparators_holdout.baseline_0_all_genuine.specificity,
          score: holdout.comparators_holdout.baseline_0_all_genuine.challenge_2015_score,
        },
        ...(officialAdaptHold
          ? [
              {
                label: "Ch. 2015 Official Sample (Adapt.)",
                sensitivity: officialAdaptHold.sensitivity,
                specificity: officialAdaptHold.specificity,
                score: officialAdaptHold.challenge_2015_score,
              },
            ]
          : []),
        {
          label: "Deterministic Multi-Window (B1)",
          sensitivity: holdout.comparators_holdout.baseline_1_deterministic_rule.sensitivity,
          specificity: holdout.comparators_holdout.baseline_1_deterministic_rule.specificity,
          score: holdout.comparators_holdout.baseline_1_deterministic_rule.challenge_2015_score,
        },
        {
          label: "Original HistGB (C0, v1.1.0)",
          sensitivity: holdout.comparators_holdout.c0_frozen_histgb_v11.sensitivity,
          specificity: holdout.comparators_holdout.c0_frozen_histgb_v11.specificity,
          score: holdout.comparators_holdout.c0_frozen_histgb_v11.challenge_2015_score,
        },
        {
          label: "CorCue Hybrid RF (C3b, Frozen)",
          sensitivity: holdout.final_model_holdout.sensitivity,
          specificity: holdout.final_model_holdout.specificity,
          score: holdout.final_model_holdout.challenge_2015_score,
          highlight: true,
        },
      ]
    : [];

  const activeShowcase = resilienceCases?.[selectedResId] ?? null;
  const cleanCond = activeShowcase?.conditions?.["clean"] ?? null;
  const stressCond = activeShowcase?.conditions?.[selectedResMode] ?? null;

  return (
    <div className="evidence-lab-page">
      <article className="lab-container lab-publication">
        <header className="lab-masthead">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <img src="/brand/corcue-logo-light.png" alt="CorCue" style={{ height: 24, width: "auto" }} />
              <span style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)", borderLeft: "1px solid var(--lab-rule)", paddingLeft: 10 }}>
                Beyond the beep.
              </span>
            </div>
            <div className="lab-kicker">CORCUE RESEARCH MONOGRAPH &middot; FROZEN EMPIRICAL AUDIT</div>
            <h1 className="lab-title">Secondary Verification of Critical ICU Arrhythmia Alarms</h1>
            <p className="lab-subtitle">
              Retrospective evaluation of <code>corcue-hybrid-rf-v1.2.0</code> (operating threshold &tau; = 0.3736)
              on PhysioNet Challenge 2015 holdout (n=375) and untouched US multi-hospital VTaC v1.1 transfer testing.
              Not clinically validated; never suppresses or delays bedside alarms. RF outputs are uncalibrated operating scores.
            </p>
          </div>
          <div className="lab-meta-box">
            <div>Protocol v{protocol.protocol_version}</div>
            <div>{holdout ? holdout.model_metadata.model_id : `Schema v${dev.feature_schema_version}`}</div>
            <div>Frozen Commit: a678f73</div>
            <div style={{ marginTop: 6 }}>
              <a
                href="/data/SCIENTIFIC_INTEGRITY_REPORT.md"
                download="CORCUE_SCIENTIFIC_INTEGRITY_REPORT.md"
                className="lab-action-btn"
                style={{ textDecoration: "none", display: "inline-block" }}
              >
                Download Scientific Report (.md) &darr;
              </a>
            </div>
          </div>
        </header>

        {/* Interactive Publication TOC */}
        <nav className="pub-toc" aria-label="Evidence Lab Sections">
          <a href="#sec-holdout">&sect;1 Holdout &amp; Baselines</a>
          <a href="#sec-stats">&sect;1b Paired Stats, Costs &amp; Calibration</a>
          <a href="#sec-external">&sect;2 External VTaC Validation</a>
          <a href="#sec-atlas">&sect;3 Clinical Failure Atlas</a>
          <a href="#sec-resilience">&sect;4 Signal Resilience &amp; Mitigation</a>
          <a href="#sec-ablation">&sect;5 Dev Ablation &amp; CV</a>
          <a href="#sec-repro">&sect;6 Latency, Leakage &amp; Reproducibility</a>
        </nav>

        {/* Headline Empirical Summary Strip */}
        {holdout && (
          <section className="evidence-hero-strip" aria-label="Principal held-out findings">
            <div className="hero-stat-card">
              <div className="hero-stat-label">False Alarms Flagged (Ch. 2015 *l)</div>
              <div className="hero-stat-value">{pct2(holdout.final_model_holdout.specificity)}</div>
              <div className="hero-stat-sub">
                TN=118 / 234 false {fmtCi(holdout.final_model_holdout.ci_95_episode_level.specificity_95ci)}
              </div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Genuine Retention (Ch. 2015 *l)</div>
              <div className="hero-stat-value">{pct2(holdout.final_model_holdout.sensitivity)}</div>
              <div className="hero-stat-sub">TP=137 / 141 true (missed 99% dev target; FN=4)</div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">External VTaC Test Transfer (US)</div>
              <div className="hero-stat-value">
                {extVal ? pct2(extVal.vtac_test_metrics.sensitivity) : "Syncing"}
              </div>
              <div className="hero-stat-sub">
                {extVal
                  ? `Spec ${pct2(extVal.vtac_test_metrics.specificity)} across ${extVal.vtac_test_metrics.episodes} VT (${extVal.vtac_test_metrics.patient_records} pts)`
                  : "482 official VTaC test events downloading"}
              </div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Abstention / Challenge Score</div>
              <div className="hero-stat-value">{holdout.final_model_holdout.challenge_2015_score.toFixed(4)}</div>
              <div className="hero-stat-sub">
                AUROC {holdout.final_model_holdout.auroc.toFixed(4)} &middot; {holdout.final_model_holdout.abstention_count}/375 abstained
              </div>
            </div>
          </section>
        )}

        {/* §1. Locked Holdout Evaluation & Official Baselines */}
        <section id="sec-holdout" className="pub-section">
          <div className="pub-section-head">
            <h2 className="lab-card-title">
              <span>&sect;1. Principal Held-Out Results &amp; Challenge 2015 Baselines (n=375 <code>*l</code>, &le;300s)</span>
              <span className="lab-tag">Single Untouched Run</span>
            </h2>
          </div>

          {!holdout ? (
            <div className="lab-pending-box">Evaluation pending</div>
          ) : (
            <>
              <div className="lab-grid-2">
                <div>
                  <HorizontalMetricsChart
                    rows={holdoutChartRows}
                    title="Locked Holdout *l: Genuine Sensitivity (n=141) & False-Alarm Specificity (n=234)"
                  />
                </div>
                <div className="lab-alert-box">
                  <strong>Safety &amp; Scientific Limitations (Prominent Disclosure):</strong>
                  <ul className="lab-list" style={{ marginTop: 6 }}>
                    <li>
                      <strong>99% retention target NOT met:</strong> Holdout sensitivity was <code>97.16%</code> (
                      <code>137/141</code>, FN=<code>4</code>) vs <code>100.0%</code> in dev CV.
                    </li>
                    <li>
                      <strong>Ventricular Flutter/Fibrillation (2/4 = 50.0%):</strong> Only 2 true VF episodes existed
                      in development, leaving rare VF poorly constrained.
                    </li>
                    <li>
                      <strong>Extreme Tachycardia specificity (0/5 = 0.0%):</strong> All 5 false Tachycardia alarms on
                      holdout were retained (only 4 false Tachycardia training cases).
                    </li>
                    <li>
                      <strong>Official Baseline Comparison:</strong> Li &amp; Silva&rsquo;s 16s pulsatile-only Challenge
                      2015 sample rule (Python adaptation) scored <code>0.4087</code> (Sens <code>72.34%</code>,
                      <code>39</code> missed genuine alarms!) vs CorCue <code>0.6522</code> (<code>4</code> FNs).
                    </li>
                  </ul>
                </div>
              </div>

              <div style={{ overflowX: "auto", marginTop: 12 }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Locked Holdout Model (*l, n=375, Pre-Alarm &le; 300s Only)</th>
                      <th className="num">TP / 141</th>
                      <th className="num">FP</th>
                      <th className="num">TN / 234</th>
                      <th className="num">FN</th>
                      <th className="num">Sensitivity (95% CI)</th>
                      <th className="num">Specificity (95% CI)</th>
                      <th className="num">Challenge Score</th>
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
                    {officialAdaptHold && (
                      <tr>
                        <td>Challenge 2015 Official Sample Entry (Li &amp; Silva v0.5, Python Adapt.)</td>
                        <td className="num">{officialAdaptHold.tp}</td>
                        <td className="num">{officialAdaptHold.fp}</td>
                        <td className="num">{officialAdaptHold.tn}</td>
                        <td className="num">{officialAdaptHold.fn}</td>
                        <td className="num">{pct(officialAdaptHold.sensitivity)}</td>
                        <td className="num">{pct(officialAdaptHold.specificity)}</td>
                        <td className="num">{officialAdaptHold.challenge_2015_score.toFixed(4)}</td>
                        <td className="num">—</td>
                      </tr>
                    )}
                    <tr>
                      <td>Deterministic Multi-Window Rule (Baseline 1)</td>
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
                    <tr style={{ fontWeight: 600, background: "#eef5fa" }}>
                      <td>Final CorCue Hybrid Model (C3b, {holdout.model_metadata.model_id})</td>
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

              {baseComp && (
                <p style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)", marginTop: 8 }}>
                  <strong>Baseline Adaptation Disclosure:</strong> {baseComp.official_sample_adaptation.attribution}{" "}
                  Differences: {baseComp.official_sample_adaptation.implementation_differences.join(" ")} Not compared
                  directly against historical hidden Challenge test leaderboard scores.
                </p>
              )}

              <div className="lab-grid-2" style={{ marginTop: 12 }}>
                <ConfusionMatrixBox
                  title={`Holdout Confusion Matrix (${holdout.model_metadata.model_id})`}
                  trueLabel="True Alarm (n=141)"
                  falseLabel="False Alarm (n=234)"
                  m={{ ...holdout.final_model_holdout, records: holdout.episodes_evaluated }}
                />
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Per-Alarm Holdout Category</th>
                      <th className="num">n</th>
                      <th className="num">TP / FN</th>
                      <th className="num">TN / FP</th>
                      <th className="num">Sens</th>
                      <th className="num">Spec</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(holdout.per_alarm_type).map(([alarm, m]) => (
                      <tr key={alarm}>
                        <td>{alarm.replace(/_/g, " ")}</td>
                        <td className="num">{m.episodes}</td>
                        <td className="num">{m.tp} / {m.fn}</td>
                        <td className="num">{m.tn} / {m.fp}</td>
                        <td className="num">{pct(m.sensitivity)}</td>
                        <td className="num">{pct(m.specificity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* §1b. Statistical Rigor: Paired Baselines, Cost-Ratio Sensitivity & Calibration */}
        {statSupp && (
          <section id="sec-stats" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>&sect;1b. Paired Baseline Statistics, Operating Trade-Offs, Cost Ratios &amp; Calibration</span>
                <span className="lab-tag">Statistical Supplement (2,000 Bootstraps &middot; McNemar Exact)</span>
              </h2>
            </div>

            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                Paired Holdout Comparisons vs. Frozen CorCue v1.2.0 (&tau;=0.3736, n=375)
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Comparator (Identical 375 Holdout Episodes)</th>
                      <th className="num">&Delta; Sensitivity [95% CI]</th>
                      <th className="num">&Delta; Specificity [95% CI]</th>
                      <th className="num">&Delta; Challenge Score [95% CI]</th>
                      <th className="num">Discordant (CorCue+ / Comp+)</th>
                      <th className="num">Exact McNemar p (Overall / True)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(statSupp.paired_holdout_comparisons).map(([key, cmp]) => (
                      <tr key={key}>
                        <td>{PAIRED_LABELS[key] ?? key}</td>
                        <td className="num">{fmtSignedPp(cmp.delta_sensitivity_pp)}</td>
                        <td className="num">{fmtSignedPp(cmp.delta_specificity_pp)}</td>
                        <td className="num">{fmtSignedPp(cmp.delta_challenge_score, "")}</td>
                        <td className="num">
                          {cmp.paired_mcnemar.overall_corcue_only_right} / {cmp.paired_mcnemar.overall_comp_only_right}
                        </td>
                        <td className="num">
                          {fmtExactP(cmp.paired_mcnemar.overall_exact_p)} / {fmtExactP(cmp.paired_mcnemar.true_alarms_exact_p)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ marginTop: 10 }}>
              <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                Retrospective Per-100 Alarm State Breakdown &amp; Explicit Abstention Convention
              </div>
              <p style={{ margin: "0 0 6px 0", fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
                <strong>Abstention Handling:</strong> Episodes routed to <code>Insufficient evidence &mdash; manual review</code>{" "}
                (12/375 on Holdout; 48/482 on VTaC) are conservative positive retentions inside binary TP+FP metrics so zero alarms are
                suppressed. {statSupp.per_100_tradeoff.challenge_2015_holdout_375?.clinical_caveat}
              </p>
              <div style={{ overflowX: "auto" }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Cohort (Denominator)</th>
                      <th className="num">Corroborating (Retained) / 100</th>
                      <th className="num">False Pass-Through FP / 100</th>
                      <th className="num">Discordant Flagged TN / 100</th>
                      <th className="num">Missed Genuine FN / 100</th>
                      <th className="num">Abstained (Insufficient) / 100 [95% CI]</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { key: "challenge_2015_holdout_375", name: "Challenge 2015 Holdout (n=375, Wilson CI)" },
                      { key: "challenge_2015_holdout_vt_only_172", name: "Challenge 2015 Holdout VT Only (n=172, Wilson CI)" },
                      { key: "external_vtac_482", name: "External VTaC Test (n=482, Patient-Clustered CI)" },
                    ].map((row) => {
                      const blk = statSupp.per_100_tradeoff[row.key]?.breakdown;
                      if (!blk) return null;
                      return (
                        <tr key={row.key}>
                          <td>{row.name}</td>
                          <td className="num">
                            {blk.corroborating_total_per_100.per_100.toFixed(1)} ({blk.corroborating_total_per_100.count})
                          </td>
                          <td className="num">
                            {blk.corroborating_false_passthrough_per_100.per_100.toFixed(1)} ({blk.corroborating_false_passthrough_per_100.count})
                          </td>
                          <td className="num">
                            {blk.discordant_true_false_alarm_per_100.per_100.toFixed(1)} ({blk.discordant_true_false_alarm_per_100.count})
                          </td>
                          <td className="num">
                            {blk.discordant_missed_genuine_fn_per_100.per_100.toFixed(2)} ({blk.discordant_missed_genuine_fn_per_100.count})
                          </td>
                          <td className="num">
                            {blk.insufficient_manual_review_per_100.per_100.toFixed(1)} ({blk.insufficient_manual_review_per_100.count}){" "}
                            [{blk.insufficient_manual_review_per_100.per_100_95ci[0].toFixed(1)}&ndash;
                            {blk.insufficient_manual_review_per_100.per_100_95ci[1].toFixed(1)}]
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lab-grid-2" style={{ marginTop: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                  Sensitivity vs. Specificity Sweep (Post-Hoc Descriptive Only)
                </div>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th className="num">Threshold &tau;</th>
                      <th className="num">Sens</th>
                      <th className="num">Spec</th>
                      <th className="num">FN</th>
                      <th className="num">Score</th>
                      <th className="num">Covered FN Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statSupp.operating_point_sweep_posthoc.holdout_375.map((r) => (
                      <tr
                        key={r.threshold}
                        style={r.is_frozen_operating_point ? { fontWeight: 700, background: "#eef5fa" } : undefined}
                      >
                        <td className="num">
                          {r.threshold.toFixed(r.is_frozen_operating_point ? 4 : 2)}
                          {r.is_frozen_operating_point ? " (Frozen)" : ""}
                        </td>
                        <td className="num">{pct(r.sensitivity)}</td>
                        <td className="num">{pct(r.specificity)}</td>
                        <td className="num">{r.fn}</td>
                        <td className="num">{r.challenge_score.toFixed(4)}</td>
                        <td className="num">{(r.covered_selective_fn_risk * 100).toFixed(2)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 4 }}>
                  {statSupp.operating_point_sweep_posthoc.note} Quality-gate abstentions held constant at 12/375 (96.8% coverage).
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                  FN:FP Decision-Cost Ratio Sensitivity (Per 100 Alarms, Clean Holdout)
                </div>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Policy</th>
                      <th className="num">FN/100</th>
                      <th className="num">FP/100</th>
                      <th className="num">1:1</th>
                      <th className="num">5:1</th>
                      <th className="num">10:1</th>
                      <th className="num">20:1</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statSupp.cost_ratio_sensitivity_holdout.policies_clean_holdout_375.map((p) => (
                      <tr
                        key={p.policy_key}
                        style={p.policy_key === "frozen_corcue_v1_2_0" ? { fontWeight: 700, background: "#eef5fa" } : undefined}
                      >
                        <td>{p.label}</td>
                        <td className="num">{p.fn_per_100_alarms.toFixed(2)}</td>
                        <td className="num">{p.fp_per_100_alarms.toFixed(2)}</td>
                        <td className="num">{p.cost_per_100_at_ratio["1:1"].toFixed(1)}</td>
                        <td className="num">{p.cost_per_100_at_ratio["5:1"].toFixed(1)}</td>
                        <td className="num">{p.cost_per_100_at_ratio["10:1"].toFixed(1)}</td>
                        <td className="num">{p.cost_per_100_at_ratio["20:1"].toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 4 }}>
                  {statSupp.cost_ratio_sensitivity_holdout.disclaimer} {statSupp.cost_ratio_sensitivity_holdout.noisy_ecg_stress_note}
                </div>
              </div>
            </div>

            <div className="lab-warning-box" style={{ marginTop: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                Calibration &amp; ECE Honesty Audit (Uncalibrated RF Operating Scores — NOT Clinical Probabilities)
              </div>
              <p style={{ margin: "0 0 8px 0", fontSize: 11.5 }}>
                Raw Random Forest vote fractions overestimate true-alarm event rates across intermediate bins (1:3 positive class weight in Dev).
                No post-hoc probability calibration was fitted on Holdout or VTaC. Only the discrete 3-state policy around &tau;=0.3736 should be interpreted.
              </p>
              <div className="lab-grid-2">
                {[
                  { label: "Challenge 2015 Holdout (n=375)", cal: statSupp.calibration_descriptive.holdout_375 },
                  { label: "External VTaC Test (n=482)", cal: statSupp.calibration_descriptive.external_vtac_482 },
                ].map((c) => (
                  <div key={c.label}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>
                      {c.label}: Brier {c.cal.brier_uncalibrated.toFixed(4)} &middot; ECE {c.cal.ece_quantile_8bin.toFixed(4)} &middot; MCE{" "}
                      {c.cal.mce_quantile_8bin.toFixed(4)}
                    </div>
                    <table className="lab-table">
                      <thead>
                        <tr>
                          <th className="num">Bin</th>
                          <th className="num">n (True)</th>
                          <th className="num">Score Range</th>
                          <th className="num">Mean Score</th>
                          <th className="num">Observed Rate</th>
                          <th className="num">|Gap|</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.cal.bins.map((b) => (
                          <tr key={b.bin}>
                            <td className="num">{b.bin}</td>
                            <td className="num">{b.count} ({b.true_events})</td>
                            <td className="num">{b.score_min.toFixed(2)}&ndash;{b.score_max.toFixed(2)}</td>
                            <td className="num">{b.mean_score.toFixed(3)}</td>
                            <td className="num">{b.observed_true_rate.toFixed(3)}</td>
                            <td className="num">{b.abs_gap.toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* §2. External Multi-Hospital Transfer Evaluation (PhysioNet VTaC v1.1) */}
        <section id="sec-external" className="pub-section">
          <div className="pub-section-head">
            <h2 className="lab-card-title">
              <span>&sect;2. External Multi-Hospital Clinical Transfer Evaluation (PhysioNet VTaC v1.1 Test Split)</span>
              <span className="lab-tag">3 US Hospitals &middot; Zero Tuning</span>
            </h2>
          </div>

          {!extVal ? (
            <div className="lab-pending-box">
              External VTaC v1.1 test evaluation report will populate once the 482-episode download and inference pipeline finish.
            </div>
          ) : (
            <>
              <p style={{ margin: "0 0 10px 0", fontSize: 12.5, color: "var(--lab-ink-secondary)" }}>
                <strong>Retrospective External Transfer Only (NOT prospective clinical validation):</strong> Evaluated
                unchanged <code>{holdout?.model_metadata.model_id}</code> (&tau;=0.3736) on the official VTaC v1.1{" "}
                <code>test</code> split ({extVal.vtac_test_metrics.episodes} VT alarms across{" "}
                {extVal.vtac_test_metrics.patient_records} distinct patient records, three US hospitals, three monitor
                vendors, non-overlapping with Challenge 2015). Predeclared deterministic 2-lead ECG adapter priority (
                <code>II, V, ...</code>) applied strictly to <code>[0, 300.0)s</code> (<code>0</code> post-alarm samples,{" "}
                {extVal.accounting.load_failures} load failures, {extVal.accounting.feature_extraction_failures} extraction failures).
              </p>

              <div className="lab-grid-2">
                <div>
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>VT Metric</th>
                        <th className="num">Ch. 2015 Holdout VT (n=172)</th>
                        <th className="num">External VTaC Test (n={extVal.vtac_test_metrics.episodes}, 226 pts)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>True / False Prevalence</td>
                        <td className="num">
                          {extVal.comparator_cinc2015_holdout_vt_only.true_alarms} /{" "}
                          {extVal.comparator_cinc2015_holdout_vt_only.false_alarms}
                        </td>
                        <td className="num">
                          {extVal.vtac_test_metrics.true_alarms} / {extVal.vtac_test_metrics.false_alarms} (
                          {pct(extVal.vtac_test_metrics.true_prevalence)})
                        </td>
                      </tr>
                      <tr>
                        <td><strong>Sensitivity (True VT Retention)</strong></td>
                        <td className="num">{pct2(extVal.comparator_cinc2015_holdout_vt_only.sensitivity)}</td>
                        <td className="num">
                          <strong>{pct2(extVal.vtac_test_metrics.sensitivity)}</strong>{" "}
                          {fmtCi(extVal.vtac_test_metrics.patient_clustered_95ci_2000boot.sensitivity_95ci)}
                        </td>
                      </tr>
                      <tr>
                        <td><strong>Specificity (False VT Flagged)</strong></td>
                        <td className="num">{pct2(extVal.comparator_cinc2015_holdout_vt_only.specificity)}</td>
                        <td className="num">
                          <strong>{pct2(extVal.vtac_test_metrics.specificity)}</strong>{" "}
                          {fmtCi(extVal.vtac_test_metrics.patient_clustered_95ci_2000boot.specificity_95ci)}
                        </td>
                      </tr>
                      <tr>
                        <td>AUROC / Challenge Score</td>
                        <td className="num">
                          {extVal.comparator_cinc2015_holdout_vt_only.auroc.toFixed(4)} /{" "}
                          {extVal.comparator_cinc2015_holdout_vt_only.challenge_2015_score.toFixed(4)}
                        </td>
                        <td className="num">
                          {extVal.vtac_test_metrics.auroc.toFixed(4)} /{" "}
                          {extVal.vtac_test_metrics.challenge_2015_score.toFixed(4)}
                        </td>
                      </tr>
                      <tr>
                        <td>PPV / NPV</td>
                        <td className="num">—</td>
                        <td className="num">
                          {pct(extVal.vtac_test_metrics.ppv)} / {pct(extVal.vtac_test_metrics.npv)}
                        </td>
                      </tr>
                      <tr>
                        <td>Brier (Uncalib.) / Abstention Rate</td>
                        <td className="num">
                          {extVal.comparator_cinc2015_holdout_vt_only.brier_score.toFixed(4)} /{" "}
                          {pct(extVal.comparator_cinc2015_holdout_vt_only.abstention_rate)}
                        </td>
                        <td className="num">
                          {extVal.vtac_test_metrics.brier_score_uncalibrated.toFixed(4)} /{" "}
                          {pct(extVal.vtac_test_metrics.abstention_rate)} ({extVal.vtac_test_metrics.abstention_count})
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div>
                  <ConfusionMatrixBox
                    title="VTaC v1.1 External Confusion Matrix (226 Patients)"
                    trueLabel={`True VT (n=${extVal.vtac_test_metrics.true_alarms})`}
                    falseLabel={`False VT (n=${extVal.vtac_test_metrics.false_alarms})`}
                    m={extVal.vtac_test_metrics}
                  />
                  {extAtlas && (
                    <table className="lab-table" style={{ marginTop: 10 }}>
                      <thead>
                        <tr>
                          <th>Observational Subgroup</th>
                          <th className="num">Episodes (Pts)</th>
                          <th className="num">Sens [95% CI]</th>
                          <th className="num">Spec [95% CI]</th>
                          <th className="num">Abstain</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>With ABP Channel</td>
                          <td className="num">
                            {extAtlas.observational_abp_subgroups.with_abp.episodes} ({extAtlas.observational_abp_subgroups.with_abp.patient_records})
                          </td>
                          <td className="num">
                            {pct(extAtlas.observational_abp_subgroups.with_abp.sensitivity)}
                            {fmtCi(extAtlas.observational_abp_subgroups.with_abp.patient_clustered_95ci?.sensitivity_95ci)} &middot; FN{" "}
                            {extAtlas.observational_abp_subgroups.with_abp.fn}
                          </td>
                          <td className="num">
                            {pct(extAtlas.observational_abp_subgroups.with_abp.specificity)}
                            {fmtCi(extAtlas.observational_abp_subgroups.with_abp.patient_clustered_95ci?.specificity_95ci)}
                          </td>
                          <td className="num">{pct(extAtlas.observational_abp_subgroups.with_abp.abstention_rate)}</td>
                        </tr>
                        <tr>
                          <td>Without ABP (PLETH Only)</td>
                          <td className="num">
                            {extAtlas.observational_abp_subgroups.without_abp.episodes} ({extAtlas.observational_abp_subgroups.without_abp.patient_records})
                          </td>
                          <td className="num">
                            {pct(extAtlas.observational_abp_subgroups.without_abp.sensitivity)}
                            {fmtCi(extAtlas.observational_abp_subgroups.without_abp.patient_clustered_95ci?.sensitivity_95ci)} &middot; FN{" "}
                            {extAtlas.observational_abp_subgroups.without_abp.fn}
                          </td>
                          <td className="num">
                            {pct(extAtlas.observational_abp_subgroups.without_abp.specificity)}
                            {fmtCi(extAtlas.observational_abp_subgroups.without_abp.patient_clustered_95ci?.specificity_95ci)}
                          </td>
                          <td className="num">{pct(extAtlas.observational_abp_subgroups.without_abp.abstention_rate)}</td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                  <p style={{ fontSize: 11, color: "var(--lab-ink-secondary)", marginTop: 6 }}>
                    <strong>Observational Caution:</strong> {extAtlas?.observational_abp_subgroups.causal_caution ?? "Arterial line (ABP) presence reflects institutional protocol and patient acuity, NOT causal channel proof."}
                  </p>
                </div>
              </div>

              {extAtlas && (
                <div style={{ marginTop: 14 }}>
                  <h3 className="lab-card-title" style={{ fontSize: 14, marginBottom: 8 }}>
                    <span>External VTaC Failure Atlas — All {extAtlas.total_missed_genuine_vtac} Missed Genuine VT Alarms</span>
                    <span className="lab-tag">Zero Post-Alarm Samples · Inspectable Waveforms</span>
                  </h3>
                  <div className="atlas-grid">
                    {extAtlas.missed_genuine_vtac_alarms.map((vfn) => (
                      <div key={vfn.event_id} className="atlas-case-card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div>
                            <strong className="mono">{vfn.event_id}</strong>{" "}
                            <span style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
                              &middot; {vfn.failure_group}
                            </span>
                          </div>
                          <button type="button" className="lab-action-btn" onClick={() => onInspectCase(vfn.event_id)}>
                            Inspect waveform &rarr;
                          </button>
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: "#991b1b" }}>
                          RF {vfn.rf_score.toFixed(4)} (&minus;{vfn.threshold_margin.toFixed(4)} below 0.3736) &middot;{" "}
                          {vfn.adapted_channels} (raw: {vfn.raw_channels})
                        </div>
                        <div style={{ fontSize: 11.5 }}>
                          <strong>Signals:</strong> ECG {vfn.measurements.best_ecg_rate_10s_bpm ?? "—"} bpm (SQI{" "}
                          {vfn.measurements.best_ecg_sqi_10s?.toFixed(2) ?? "—"}, QRS{" "}
                          {vfn.measurements.best_ecg_qrs_width_15s_ms ?? "—"} ms, corr{" "}
                          {vfn.measurements.best_ecg_morph_corr?.toFixed(2) ?? "—"}) vs{" "}
                          {vfn.measurements.best_pulsatile_source ?? "Pulse"}{" "}
                          {vfn.measurements.best_pulsatile_rate_10s_bpm ?? "—"} bpm (SQI{" "}
                          {vfn.measurements.best_pulsatile_sqi_10s?.toFixed(2) ?? "—"}
                          {vfn.measurements.abp_min4s_pp_ratio_15vbase !== null
                            ? `, PP ratio ${vfn.measurements.abp_min4s_pp_ratio_15vbase.toFixed(2)}`
                            : ""}
                          ).
                        </div>
                        <div style={{ fontSize: 11.5 }}>{vfn.failure_explanation}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* §3. Clinical Safety & Failure Atlas */}
        <section id="sec-atlas" className="pub-section">
          <div className="pub-section-head">
            <h2 className="lab-card-title">
              <span>&sect;3. Clinical Failure Atlas &amp; Rare-Category Boundaries</span>
              <span className="lab-tag">Every Holdout FN Audited</span>
            </h2>
          </div>

          {atlas ? (
            <>
              <div className="atlas-grid">
                {atlas.missed_genuine_alarms.map((fn) => (
                  <div key={fn.record_id} className="atlas-case-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div>
                        <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>{fn.record_id}</span>{" "}
                        <span style={{ fontSize: 12, color: "var(--lab-ink-secondary)" }}>
                          &middot; {fn.alarm_type.replace(/_/g, " ")} ({fn.failure_group})
                        </span>
                      </div>
                      {EXPORTED_CASES.has(fn.record_id) && (
                        <button type="button" className="lab-action-btn" onClick={() => onInspectCase(fn.record_id)}>
                          Inspect waveform &rarr;
                        </button>
                      )}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: "#9b1c1c" }}>
                      Model score {fn.rf_score?.toFixed(3)} (&lt; {fn.threshold}) &rarr; {fn.model_status} &middot; Ground
                      Truth: {fn.historical_label}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)" }}>
                      <strong>Signals:</strong> ECG ({fn.measurements.ecg_leads}) SQI{" "}
                      {fn.measurements.best_ecg_sqi_10s?.toFixed(2) ?? "—"} (
                      {fn.measurements.best_ecg_rate_10s_bpm?.toFixed(0) ?? "—"} bpm, QRS{" "}
                      {fn.measurements.best_ecg_qrs_width_15s_ms?.toFixed(0) ?? "—"} ms, VF ratio{" "}
                      {fn.measurements.best_ecg_vf_spectral_ratio_10s?.toFixed(2) ?? "—"}) vs{" "}
                      {fn.measurements.best_pulsatile_source ?? "Puls"} SQI{" "}
                      {fn.measurements.best_pulsatile_sqi_10s?.toFixed(2) ?? "—"} (
                      {fn.measurements.best_pulsatile_rate_10s_bpm?.toFixed(0) ?? "—"} bpm).
                    </div>
                    <div style={{ fontSize: 11.5 }}>
                      <strong>Failure hypothesis:</strong> {fn.failure_hypothesis}
                    </div>
                    <div style={{ fontSize: 11, color: "#7a4f01", background: "#fef7e6", padding: "4px 7px", borderRadius: 2 }}>
                      <strong>Clinical guard principle:</strong> {fn.safety_lesson}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 12 }}>
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                  Zero-Specificity Extreme Tachycardia False-Alarm Subset (TN=0 / 5 = 0.0%) &nbsp;
                  <button type="button" className="lab-action-btn" onClick={() => onInspectCase("t383l")}>
                    Inspect t383l waveform &rarr;
                  </button>
                </div>
                <p style={{ margin: "0 0 6px 0", fontSize: 12, color: "var(--lab-ink-secondary)" }}>
                  {atlas.tachycardia_zero_specificity_subset.summary}
                </p>
                <div style={{ overflowX: "auto" }}>
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Record</th>
                        <th>Output State</th>
                        <th className="num">RF Score</th>
                        <th className="num">ECG 10s (SQI)</th>
                        <th className="num">17-Beat Max</th>
                        <th className="num">Pulsatile 10s (SQI)</th>
                        <th>Retention Cause</th>
                      </tr>
                    </thead>
                    <tbody>
                      {atlas.tachycardia_zero_specificity_subset.cases.map((tc) => (
                        <tr key={tc.record_id}>
                          <td className="mono">{tc.record_id}</td>
                          <td>{tc.model_status}</td>
                          <td className="num">{tc.rf_score?.toFixed(3) ?? "—"}</td>
                          <td className="num">
                            {tc.best_ecg_rate_10s_bpm?.toFixed(0) ?? "—"} ({tc.best_ecg_sqi_10s?.toFixed(2) ?? "—"})
                          </td>
                          <td className="num">{tc.best_ecg_max_17beat_30s_bpm?.toFixed(0) ?? "—"}</td>
                          <td className="num">
                            {tc.best_pulsatile_source ?? "—"} {tc.best_pulsatile_rate_10s_bpm?.toFixed(0) ?? "—"} (
                            {tc.best_pulsatile_sqi_10s?.toFixed(2) ?? "—"})
                          </td>
                          <td>{tc.why_retained}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            failure && <div className="lab-pending-box">Detailed Failure Atlas loading...</div>
          )}

          {demos && demos.examples.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                4-Case Holdout Demo Tour (Qualitative Examples — Not Performance Estimates):
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {demos.examples.map((ex) => (
                  <button key={ex.record_id} type="button" className="lab-action-btn" onClick={() => onInspectCase(ex.record_id)}>
                    {ex.record_id}: {ex.alarm_type.replace(/_/g, " ")} ({ex.final_status.split(" ")[0]}) &rarr;
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* §4. Signal Resilience Stress Lab */}
        <section id="sec-resilience" className="pub-section">
          <div className="pub-section-head">
            <h2 className="lab-card-title">
              <span>&sect;4. Synthetic Signal Resilience Stress Benchmark (In-Memory on Holdout *l, n=375)</span>
              <span className="lab-tag">Frozen Threshold &tau;=0.3736</span>
            </h2>
          </div>

          {!resilience ? (
            <div className="lab-pending-box">Signal Resilience stress suite results pending completion...</div>
          ) : (
            <>
              <p style={{ margin: "0 0 8px 0", fontSize: 12, color: "var(--lab-ink-secondary)" }}>
                {resilience.disclosure} Measures sensitivity, specificity, newly missed true alarms, abstentions, and{" "}
                <strong>high-confidence errors</strong> (instances where RF confidence remains high despite corrupted evidence).
              </p>

              <div style={{ overflowX: "auto" }}>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Synthetic Stress Condition (n=375 Holdout)</th>
                      <th className="num">Sens</th>
                      <th className="num">Spec</th>
                      <th className="num">FN</th>
                      <th className="num">Score</th>
                      <th className="num">Abstain</th>
                      <th className="num">Flipped</th>
                      <th className="num">High-Conf Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resilience.scenarios.map((s) => (
                      <tr key={s.mode} style={s.mode === "clean" ? { fontWeight: 600, background: "#eef5fa" } : undefined}>
                        <td>{s.title}</td>
                        <td className="num">{pct(s.sensitivity)}</td>
                        <td className="num">{pct(s.specificity)}</td>
                        <td className="num">{s.fn}</td>
                        <td className="num">{s.challenge_2015_score.toFixed(4)}</td>
                        <td className="num">{s.abstentions} ({pct(s.abstention_rate)})</td>
                        <td className="num">{s.decisions_changed_vs_clean}</td>
                        <td className="num">{s.high_confidence_errors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {safetyAudit && (
                <div className="lab-warning-box" style={{ marginTop: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>Safety Failure Audit &amp; Experimental Dev Mitigation (v1.3.0-exp)</strong>
                    {onOpenChallenge && (
                      <button type="button" className="lab-action-btn" onClick={onOpenChallenge}>
                        Explore Live in Challenge CorCue &rarr;
                      </button>
                    )}
                  </div>
                  <p style={{ margin: "6px 0", fontSize: 12 }}>
                    <strong>Root Cause:</strong> {safetyAudit.root_cause_summary}{" "}
                    ({safetyAudit.holdout_noisy_ecg_failure_mechanism.fns_with_clean_pulsatile_masking_ecg}/
                    {safetyAudit.holdout_noisy_ecg_failure_mechanism.total_noisy_holdout_fns} noisy holdout FNs had clean
                    pulsatile channels [median SQI {safetyAudit.holdout_noisy_ecg_failure_mechanism.noisy_holdout_fn_median_puls_sqi_10s.toFixed(2)}] masking degraded ECG [median SQI {safetyAudit.holdout_noisy_ecg_failure_mechanism.noisy_holdout_fn_median_ecg_sqi_10s.toFixed(3)}]).
                    Experimental gate <code>v1.3.0-exp</code> reduced noisy-ECG Dev (*s) FNs from 13 to 1 (Sens{" "}
                    <code>91.50% &rarr; 99.35%</code>) and on <em>post-hoc exploratory</em> Holdout reduced noisy FNs
                    from 26 to 12 (<code>81.56% &rarr; 91.49%</code>), at the cost of a major manual-review abstention increase
                    (<code>58.7%</code> abstention under Holdout 0.35 mV ECG noise). Frozen <code>v1.2.0</code> remains unchanged.
                  </p>
                  <div style={{ overflowX: "auto", marginTop: 8 }}>
                    <table className="lab-table">
                      <thead>
                        <tr>
                          <th>Safety Policy &amp; Condition Scope</th>
                          <th className="num">Frozen Sens (FN)</th>
                          <th className="num">Frozen Abstain</th>
                          <th className="num">Exp v1.3 Sens (FN)</th>
                          <th className="num">Exp v1.3 Spec</th>
                          <th className="num">Exp v1.3 Abstention Burden</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          {
                            label: "Dev Clean (*s, n=375 — Dev-Designed)",
                            f: safetyAudit.development_only_mitigation_results.dev_clean.frozen_v1_2_0,
                            e: safetyAudit.development_only_mitigation_results.dev_clean.experimental_v1_3_0,
                          },
                          {
                            label: "Dev 0.35 mV ECG Noise (*s, n=375 — Dev-Designed)",
                            f: safetyAudit.development_only_mitigation_results.dev_ecg_gaussian_noise_30s.frozen_v1_2_0,
                            e: safetyAudit.development_only_mitigation_results.dev_ecg_gaussian_noise_30s.experimental_v1_3_0,
                          },
                          {
                            label: "Holdout Clean (*l, n=375 — Post-Hoc Exploratory ONLY)",
                            f: safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.holdout_clean.frozen_v1_2_0,
                            e: safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.holdout_clean.experimental_v1_3_0,
                          },
                          {
                            label: "Holdout 0.35 mV ECG Noise (*l, n=375 — Post-Hoc Exploratory ONLY)",
                            f: safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.holdout_ecg_gaussian_noise_30s.frozen_v1_2_0,
                            e: safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.holdout_ecg_gaussian_noise_30s.experimental_v1_3_0,
                          },
                        ].map((row) => (
                          <tr key={row.label}>
                            <td>{row.label}</td>
                            <td className="num">{pct(row.f.sensitivity)} ({row.f.fn})</td>
                            <td className="num">{row.f.abstentions}/{row.f.episodes} ({pct(row.f.abstention_rate)})</td>
                            <td className="num">{pct(row.e.sensitivity)} ({row.e.fn})</td>
                            <td className="num">{pct(row.e.specificity)}</td>
                            <td className="num" style={{ fontWeight: 600 }}>
                              {row.e.abstentions}/{row.e.episodes} ({pct(row.e.abstention_rate)})
                            </td>
                          </tr>
                        ))}
                        {safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.external_vtac_test_482?.experimental_v1_3_0 && extVal && (
                          <tr>
                            <td>External VTaC Test (n=482 — Post-Hoc Exploratory ONLY)</td>
                            <td className="num">{pct(extVal.vtac_test_metrics.sensitivity)} ({extVal.vtac_test_metrics.fn})</td>
                            <td className="num">{extVal.vtac_test_metrics.abstention_count}/482 ({pct(extVal.vtac_test_metrics.abstention_rate)})</td>
                            <td className="num">
                              {pct(safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.external_vtac_test_482.experimental_v1_3_0.sensitivity)} (
                              {safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.external_vtac_test_482.experimental_v1_3_0.fn})
                            </td>
                            <td className="num">
                              {pct(safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.external_vtac_test_482.experimental_v1_3_0.specificity)}
                            </td>
                            <td className="num" style={{ fontWeight: 600 }}>
                              {safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.external_vtac_test_482.experimental_v1_3_0.abstentions}/482 (
                              {pct(safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.external_vtac_test_482.experimental_v1_3_0.abstention_rate)})
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeShowcase && cleanCond && stressCond && (
                <div className="resilience-compare-box">
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <strong>Interactive Original vs. Synthetic Corrupted Signal Explorer</strong>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select
                        className="lab-select"
                        aria-label="Select showcase record"
                        value={selectedResId}
                        onChange={(e) => setSelectedResId(e.target.value)}
                      >
                        {Object.values(resilienceCases ?? {}).map((rc) => (
                          <option key={rc.record_id} value={rc.record_id}>
                            {rc.record_id} ({rc.alarm_type.replace(/_/g, " ")})
                          </option>
                        ))}
                      </select>
                      <select
                        className="lab-select"
                        aria-label="Select synthetic perturbation"
                        value={selectedResMode}
                        onChange={(e) => setSelectedResMode(e.target.value)}
                      >
                        {Object.entries(activeShowcase.conditions)
                          .filter(([k]) => k !== "clean")
                          .map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.title}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="lab-grid-2" style={{ marginTop: 8 }}>
                    <div>
                      <div style={{ fontSize: 11.5, marginBottom: 4 }}>
                        <strong>Original Clean:</strong> {cleanCond.status} (RF score {cleanCond.corroboration_score.toFixed(3)})
                      </div>
                      {cleanCond.channels.slice(0, 2).map((ch) => (
                        <div key={`orig-${ch.name}`} style={{ marginBottom: 4 }}>
                          <ResilienceSignalCanvas
                            label={`${ch.name} (Original)`}
                            samples={ch.samples}
                            color={ch.name === "ABP" || ch.name === "PLETH" ? "#38bdf8" : "#2ee59d"}
                            fs={activeShowcase.fs}
                            startSec={270}
                            endSec={300}
                          />
                        </div>
                      ))}
                    </div>
                    <div>
                      <div style={{ fontSize: 11.5, marginBottom: 4 }}>
                        <strong>Corrupted ({stressCond.title}):</strong> {stressCond.status} (RF score{" "}
                        {stressCond.corroboration_score.toFixed(3)})
                      </div>
                      {stressCond.channels.slice(0, 2).map((ch) => (
                        <div key={`str-${ch.name}`} style={{ marginBottom: 4 }}>
                          <ResilienceSignalCanvas
                            label={`${ch.name} (Corrupted)`}
                            samples={ch.samples}
                            color={ch.name === "ABP" || ch.name === "PLETH" ? "#f87171" : "#fbbf24"}
                            fs={activeShowcase.fs}
                            startSec={270}
                            endSec={300}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* §5. Development-Only Ablation & Nested CV */}
        {phase2 && (
          <section id="sec-ablation" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>&sect;5. Development-Only Ablation &amp; 5-Fold Nested CV Candidates (*s, n=375)</span>
                <span className="lab-tag">Development Split Only</span>
              </h2>
            </div>

            <div className="lab-grid-2">
              <div>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Modality Ablation (Identical Dev Splits)</th>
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
                          <td className="num">{m.tp} / {m.fn}</td>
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

              <div>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Dev CV Candidate (5-Fold Nested CV)</th>
                      <th className="num">Sens</th>
                      <th className="num">Spec</th>
                      <th className="num">Score</th>
                      <th className="num">AUROC</th>
                      <th className="num">Abstain</th>
                    </tr>
                  </thead>
                  <tbody>
                    {phase2Candidates.map(([k, v]) => (
                      <tr key={k} style={k.startsWith("C3b") ? { fontWeight: 600, background: "#eef5fa" } : undefined}>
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
            </div>
          </section>
        )}

        {/* §6. CPU Latency Profile & Reproducibility */}
        <section id="sec-repro" className="pub-section">
          <div className="pub-section-head">
            <h2 className="lab-card-title">
              <span>&sect;6. Measured CPU Latency, Dataset Provenance &amp; Reproducibility</span>
              <span className="lab-tag">Verified Checkpoints</span>
            </h2>
          </div>

          <div className="lab-grid-2">
            <div>
              {cpuLat ? (
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Stage (Single-Episode CPU, n=375)</th>
                      <th className="num">Median</th>
                      <th className="num">Mean</th>
                      <th className="num">p95</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(cpuLat.stages).map(([stage, st]) => (
                      <tr key={stage} style={stage.includes("end_to_end") ? { fontWeight: 600 } : undefined}>
                        <td>{stage.replace(/_/g, " ")}</td>
                        <td className="num">{st.median_ms.toFixed(2)} ms</td>
                        <td className="num">{st.mean_ms.toFixed(2)} ms</td>
                        <td className="num">{st.p95_ms.toFixed(2)} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="lab-pending-box">CPU single-episode latency benchmark pending...</div>
              )}
              {cpuLat && (
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 6 }}>
                  Environment: Python {cpuLat.environment.python_version} &middot; sklearn{" "}
                  {cpuLat.environment.sklearn_version} &middot; scipy {cpuLat.environment.scipy_version} &middot;{" "}
                  {cpuLat.environment.logical_cpus} logical CPUs ({cpuLat.environment.os})
                </div>
              )}
            </div>

            <div>
              <table className="lab-table">
                <tbody>
                  <tr>
                    <td>Challenge 2015 Dataset &amp; Split Audit</td>
                    <td className="num">
                      {audit.loaded_ok_count}/{audit.total_alarms_rows} ({protocol.splits.development.record_count} dev /{" "}
                      {protocol.splits.locked_holdout.record_count} holdout)
                    </td>
                  </tr>
                  <tr>
                    <td>Frozen Model &amp; Threshold</td>
                    <td className="num">{holdout?.model_metadata.model_id ?? "corcue-hybrid-rf-v1.2.0"} (&tau;=0.3736)</td>
                  </tr>
                  <tr>
                    <td>Pipeline Artifact SHA-256</td>
                    <td className="num">{holdout?.model_metadata.pipeline_sha256.slice(0, 20)}&hellip;</td>
                  </tr>
                  <tr>
                    <td>Licenses (Strictly Separated)</td>
                    <td className="num">Core Code: Proposed MIT (excl. GPL-v3 adaptation) &middot; Ch2015: ODC-By &middot; VTaC: CC BY-SA 4.0</td>
                  </tr>
                </tbody>
              </table>
              <div className="lab-code-block" style={{ marginTop: 10 }}>
                <div><strong>Reproduce Results (Separated Scopes):</strong></div>
                <div>&bull; Inference &amp; Parity Check: <code>python scripts/verify_clean_repro.py --scope full</code></div>
                <div>&bull; Paired Stats &amp; Calibration: <code>python scripts/compute_statistical_supplement.py</code></div>
                <div>&bull; Test Suite: <code>python -m unittest discover -s tests -v</code></div>
                <div>&bull; Dev-Only Model Fitting (*s): <code>python scripts/run_phase2_experiments.py</code></div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                <a
                  href="/data/SCIENTIFIC_INTEGRITY_REPORT.md"
                  download="CORCUE_SCIENTIFIC_INTEGRITY_REPORT.md"
                  className="lab-action-btn"
                  style={{ textDecoration: "none" }}
                >
                  Download Integrity Report (.md)
                </a>
                <a
                  href="/data/statistical_supplement.json"
                  target="_blank"
                  rel="noreferrer"
                  className="lab-action-btn"
                  style={{ textDecoration: "none" }}
                >
                  Paired CIs &amp; Calibration (.json)
                </a>
                <a
                  href="/data/redteam_verification.json"
                  target="_blank"
                  rel="noreferrer"
                  className="lab-action-btn"
                  style={{ textDecoration: "none" }}
                >
                  Leakage &amp; Retraining Verification (.json)
                </a>
              </div>
            </div>
          </div>

          {redteamData && (
            <div className="lab-grid-2" style={{ marginTop: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                  Post-Alarm Leakage Invariance &amp; Split Governance Audit
                </div>
                <table className="lab-table">
                  <tbody>
                    <tr>
                      <td>Real Post-Alarm Poisoning Check (&ge;300s overwritten)</td>
                      <td className="num">
                        {redteamData.future_leakage_invariance.total_records_tested} real records (
                        {redteamData.future_leakage_invariance.ch2015_records_tested} Ch2015 +{" "}
                        {redteamData.future_leakage_invariance.vtac_records_tested} VTaC)
                      </td>
                    </tr>
                    <tr>
                      <td>Max Feature Delta / Decision Mismatches</td>
                      <td className="num">
                        {redteamData.future_leakage_invariance.max_abs_feature_diff.toFixed(1)} feature diff &middot;{" "}
                        {redteamData.future_leakage_invariance.decision_mismatches} flips (Passed:{" "}
                        {String(redteamData.future_leakage_invariance.invariance_passed)})
                      </td>
                    </tr>
                    <tr>
                      <td>Dev (*s) vs Holdout (*l) Overlap / Hash Duplicates</td>
                      <td className="num">
                        {redteamData.split_and_waveform_separation.overlapping_record_ids.length} IDs &middot;{" "}
                        {redteamData.split_and_waveform_separation.overlapping_numeric_stems.length} stems &middot;{" "}
                        {redteamData.split_and_waveform_separation.cross_split_duplicate_prealarm_waveforms} waveform hashes
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 4 }}>
                  <strong>Subject ID Limitation:</strong> {redteamData.split_and_waveform_separation.patient_id_limitation}
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 4 }}>
                  Deterministic Development-Only RF Retraining Evidence (*s Only)
                </div>
                <table className="lab-table">
                  <tbody>
                    <tr>
                      <td>Training Data Source &amp; Threshold</td>
                      <td className="num">Dev *s features only (n=375) &middot; &tau;=0.3736 preserved</td>
                    </tr>
                    <tr>
                      <td>Feature Importance Max |&Delta;| vs Frozen Artifact</td>
                      <td className="num">{redteamData.deterministic_dev_retraining_check.feature_importance_max_abs_diff.toExponential(1)}</td>
                    </tr>
                    <tr>
                      <td>Holdout 375 Score Max |&Delta;| / Binary Verdict Match</td>
                      <td className="num">
                        {redteamData.deterministic_dev_retraining_check.holdout_375_max_abs_prob_diff.toExponential(2)} &middot;{" "}
                        <strong>{redteamData.deterministic_dev_retraining_check.holdout_375_identical_binary_decisions}/375 identical</strong>
                      </td>
                    </tr>
                    <tr>
                      <td>Frozen Model Artifact Modified?</td>
                      <td className="num">
                        {redteamData.deterministic_dev_retraining_check.frozen_model_unmodified ? "No (SHA-256 unchanged)" : "Modified"}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 4 }}>
                  {redteamData.deterministic_dev_retraining_check.note_on_pickle_hash}
                </div>
              </div>
            </div>
          )}
        </section>
      </article>
    </div>
  );
}
