import { useEffect, useState } from "react";
import type { BaselineMetricsBlock, EvidenceLabData, ResilienceShowcaseCase } from "../../types/contract";
import { ResilienceSignalCanvas } from "./ResilienceSignalCanvas";

export type LabTab = "holdout" | "external" | "calibration" | "failures" | "repro";

interface EvidenceLabProps {
  data: EvidenceLabData | null;
  loading: boolean;
  initialTab?: LabTab;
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
    <div className="lab-card-panel">
      <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 8, color: "var(--lab-ink)" }}>
        {title} <span className="lab-tag">(n={m.records ?? m.tp + m.fp + m.tn + m.fn})</span>
      </div>
      <div className="cm-grid">
        <div className="cm-cell cm-head">Actual \ Verdict</div>
        <div className="cm-cell cm-head">Corroborating / Insuff. (1)</div>
        <div className="cm-cell cm-head">Discordant Review (0)</div>

        <div className="cm-cell cm-head">{trueLabel}</div>
        <div className="cm-cell">
          <div className="cm-val">{m.tp}</div>
          <div className="cm-sub">TP (Retained)</div>
        </div>
        <div className="cm-cell" style={{ background: m.fn > 0 ? "var(--state-discordant-bg)" : undefined }}>
          <div className="cm-val">{m.fn}</div>
          <div className="cm-sub">FN (Missed True)</div>
        </div>

        <div className="cm-cell cm-head">{falseLabel}</div>
        <div className="cm-cell">
          <div className="cm-val">{m.fp}</div>
          <div className="cm-sub">FP (Unflagged False)</div>
        </div>
        <div className="cm-cell" style={{ background: "var(--teal-tint)" }}>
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
  const width = 660;
  const rowHeight = 48;
  const topPad = 36;
  const height = topPad + rows.length * rowHeight + 14;
  const labelW = 218;
  const barW = 280;

  return (
    <svg className="lab-chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
      <text x={10} y={14} fontSize={12} fill="#101828" fontWeight={600}>
        {title}
      </text>
      <text x={labelW} y={26} fontSize={11} fill="#667085">0%</text>
      <text x={labelW + barW * 0.5 - 8} y={26} fontSize={11} fill="#667085">50%</text>
      <text x={labelW + barW - 18} y={26} fontSize={11} fill="#667085">100%</text>
      <line x1={labelW} y1={topPad - 2} x2={labelW} y2={height - 10} stroke="#D0D5DD" />
      <line x1={labelW + barW * 0.5} y1={topPad - 2} x2={labelW + barW * 0.5} y2={height - 10} stroke="#EEF2F6" strokeDasharray="2 2" />
      <line x1={labelW + barW} y1={topPad - 2} x2={labelW + barW} y2={height - 10} stroke="#D0D5DD" strokeDasharray="3 3" />

      {rows.map((r, i) => {
        const y = topPad + i * rowHeight;
        const sensW = Math.max(2, Math.min(barW, r.sensitivity * barW));
        const specW = Math.max(2, Math.min(barW, r.specificity * barW));
        return (
          <g key={r.label}>
            <text x={4} y={y + 15} fontSize={12} fontWeight={r.highlight ? 700 : 500} fill="#101828">
              {r.label}
            </text>
            <text x={4} y={y + 30} fontSize={11} fill="#667085">
              Challenge Score {r.score.toFixed(4)}
            </text>

            <rect x={labelW} y={y + 6} width={barW} height={10} fill="#EEF2F6" rx={3} />
            <rect x={labelW} y={y + 6} width={sensW} height={10} fill={r.highlight ? "#155EEF" : "#667085"} rx={3} />
            <text x={labelW + barW + 8} y={y + 15} fontSize={11.5} fill="#101828" fontWeight={500}>
              Sens {(r.sensitivity * 100).toFixed(1)}%
            </text>

            <rect x={labelW} y={y + 21} width={barW} height={10} fill="#EEF2F6" rx={3} />
            <rect x={labelW} y={y + 21} width={specW} height={10} fill={r.highlight ? "#087F8C" : "#98A2B3"} rx={3} />
            <text x={labelW + barW + 8} y={y + 30} fontSize={11.5} fill="#101828" fontWeight={500}>
              Spec {(r.specificity * 100).toFixed(1)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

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

function CalibrationCurveSvg({
  holdoutCal,
  vtacCal,
}: {
  holdoutCal: CalibrationCohortBlock;
  vtacCal: CalibrationCohortBlock;
}) {
  const W = 500;
  const H = 260;
  const padL = 46;
  const padR = 20;
  const padT = 22;
  const padB = 38;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const x = (v: number) => padL + v * pw;
  const y = (v: number) => padT + (1 - v) * ph;

  const toPoints = (bins: CalibrationCohortBlock["bins"]) =>
    bins.map((b) => `${x(b.mean_score).toFixed(1)},${y(b.observed_true_rate).toFixed(1)}`).join(" ");

  return (
    <svg className="lab-chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="8-bin reliability diagram">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => (
        <g key={t}>
          <line x1={padL} y1={y(t)} x2={padL + pw} y2={y(t)} stroke="#E4E7EC" strokeWidth={1} />
          <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="#667085">
            {(t * 100).toFixed(0)}%
          </text>
          <line x1={x(t)} y1={padT} x2={x(t)} y2={padT + ph} stroke="#EEF2F6" strokeWidth={1} />
          <text x={x(t)} y={padT + ph + 15} textAnchor="middle" fontSize={11} fill="#667085">
            {t.toFixed(2)}
          </text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#98A2B3" strokeDasharray="4 4" strokeWidth={1.5} />
      <line x1={x(0.3736)} y1={padT} x2={x(0.3736)} y2={padT + ph} stroke="#B42318" strokeDasharray="3 3" strokeWidth={1.4} />
      <text x={x(0.3736) + 5} y={padT + 12} fontSize={11} fill="#B42318" fontWeight={600}>
        &tau;=0.3736
      </text>

      <polyline fill="none" stroke="#155EEF" strokeWidth={2.2} points={toPoints(holdoutCal.bins)} />
      {holdoutCal.bins.map((b) => (
        <circle key={`h-${b.bin}`} cx={x(b.mean_score)} cy={y(b.observed_true_rate)} r={4} fill="#155EEF" />
      ))}

      <polyline fill="none" stroke="#087F8C" strokeWidth={2.2} points={toPoints(vtacCal.bins)} />
      {vtacCal.bins.map((b) => (
        <circle key={`v-${b.bin}`} cx={x(b.mean_score)} cy={y(b.observed_true_rate)} r={4} fill="#087F8C" />
      ))}

      <text x={padL + pw / 2} y={H - 5} textAnchor="middle" fontSize={11} fill="#475467">
        Mean Uncalibrated RF Operating Score
      </text>
      <text x={14} y={padT + ph / 2} textAnchor="middle" fontSize={11} fill="#475467" transform={`rotate(-90 14 ${padT + ph / 2})`}>
        Observed True Rate
      </text>

      <circle cx={padL + 12} cy={padT + 10} r={4} fill="#155EEF" />
      <text x={padL + 21} y={padT + 14} fontSize={11} fill="#101828" fontWeight={600}>
        Holdout (ECE {holdoutCal.ece_quantile_8bin.toFixed(3)})
      </text>
      <circle cx={padL + 12} cy={padT + 27} r={4} fill="#087F8C" />
      <text x={padL + 21} y={padT + 31} fontSize={11} fill="#087F8C" fontWeight={600}>
        VTaC Test (ECE {vtacCal.ece_quantile_8bin.toFixed(3)})
      </text>
    </svg>
  );
}

const EXPORTED_CASES = new Set(["v579l", "v179l", "a185l", "v221l", "f543l", "f545l", "v815l", "t383l"]);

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

export function EvidenceLab({ data, loading, initialTab = "holdout", onInspectCase, onOpenChallenge }: EvidenceLabProps) {
  const [activeTab, setActiveTab] = useState<LabTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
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
              {loading ? "Loading frozen empirical evidence..." : "Research artifacts unavailable."}
            </div>
            <div style={{ fontSize: 12, color: "var(--lab-ink-secondary)" }}>CorCue &middot; Beyond the beep.</div>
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

  const TABS: Array<{ id: LabTab; label: string; badge: string }> = [
    { id: "holdout", label: "Holdout & Baselines", badge: "n=375" },
    { id: "external", label: "External VTaC", badge: "n=482" },
    { id: "calibration", label: "Calibration & Cost", badge: "ECE 0.166" },
    { id: "failures", label: "Failure Atlas & Stress", badge: "4+7 FNs" },
    { id: "repro", label: "Ablation & Repro", badge: "0.0 Leak" },
  ];

  return (
    <div className="evidence-lab-page">
      <article className="lab-container lab-publication">
        {/* Masthead */}
        <header className="lab-masthead">
          <div>
            <div className="lab-kicker">CORCUE RESEARCH MONOGRAPH &middot; FROZEN EMPIRICAL EVIDENCE</div>
            <h1 className="lab-title">Secondary Verification of Critical ICU Arrhythmia Alarms</h1>
            <p className="lab-subtitle">
              Retrospective evaluation of <code>corcue-hybrid-rf-v1.2.0</code> (&tau;=0.3736) on PhysioNet Challenge
              2015 holdout (n=375) and untouched US multi-hospital VTaC v1.1 testing (n=482). Sensitivity and specificity
              measure retrospective waveform classification—not clinical accuracy or safe bedside alarm suppression.
            </p>
          </div>
          <div className="lab-meta-box">
            <div>Protocol v{protocol.protocol_version} &middot; Frozen a678f73</div>
            <div className="mono">{holdout ? holdout.model_metadata.model_id : `Schema v${dev.feature_schema_version}`}</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              <a
                href="/data/SCIENTIFIC_INTEGRITY_REPORT.md"
                download="CORCUE_SCIENTIFIC_INTEGRITY_REPORT.md"
                className="lab-action-btn"
                style={{ textDecoration: "none" }}
              >
                Integrity Report (.md) &darr;
              </a>
              <a
                href="/data/statistical_supplement.json"
                target="_blank"
                rel="noreferrer"
                className="lab-action-btn"
                style={{ textDecoration: "none" }}
              >
                Stats JSON
              </a>
            </div>
          </div>
        </header>

        {/* Key Findings & Immediate Safety Limitations Banner */}
        {holdout && (
          <section className="evidence-hero-strip" aria-label="Principal held-out findings">
            <div className="hero-stat-card">
              <div className="hero-stat-label">False Alarms Flagged (Ch. 2015 Holdout)</div>
              <div className="hero-stat-value">{pct2(holdout.final_model_holdout.specificity)}</div>
              <div className="hero-stat-sub">
                TN=118 / 234 false {fmtCi(holdout.final_model_holdout.ci_95_episode_level.specificity_95ci)}
              </div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Genuine Retention (Ch. 2015 Holdout)</div>
              <div className="hero-stat-value">{pct2(holdout.final_model_holdout.sensitivity)}</div>
              <div className="hero-stat-sub">TP=137 / 141 true (missed 99% dev target; FN=4)</div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">External VTaC Transfer (3 US Hosp.)</div>
              <div className="hero-stat-value">{extVal ? pct2(extVal.vtac_test_metrics.sensitivity) : "Syncing"}</div>
              <div className="hero-stat-sub">
                {extVal
                  ? `Spec ${pct2(extVal.vtac_test_metrics.specificity)} across ${extVal.vtac_test_metrics.episodes} VT (${extVal.vtac_test_metrics.patient_records} pts)`
                  : "482 VTaC test events"}
              </div>
            </div>
            <div className="hero-stat-card">
              <div className="hero-stat-label">Challenge Score &amp; Abstention</div>
              <div className="hero-stat-value">{holdout.final_model_holdout.challenge_2015_score.toFixed(4)}</div>
              <div className="hero-stat-sub">
                AUROC {holdout.final_model_holdout.auroc.toFixed(4)} &middot; {holdout.final_model_holdout.abstention_count}/375 abstained
              </div>
            </div>
          </section>
        )}

        {/* Prominent Disclosures & Quick Failure Jump Strip (Always Accessible) */}
        <div className="lab-overview-alerts">
          <div className="lab-warning-box" style={{ flex: 1 }}>
            <strong>Key Limitations Up Front:</strong> Missed 99% dev retention target on holdout (<code>97.16%</code>,{" "}
            <code>4</code> misses); rare-class <code>VF</code> sensitivity <code>2/4 (50.0%)</code> and{" "}
            <code>Tachycardia</code> specificity <code>0/5 (0.0%)</code>; uncalibrated RF scores (ECE <code>0.1658</code>{" "}
            holdout / <code>0.2067</code> VTaC); Ch. 2015 abstentions (<code>12/375</code>) &amp; VTaC abstentions (
            <code>48/482</code>) count as positive retention (<code>TP+FP</code>) so zero alarms are suppressed.
          </div>
          {demos && demos.examples.length > 0 && (
            <div className="lab-quick-cases">
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--lab-ink-secondary)", marginBottom: 4 }}>
                Inspect Qualitative Holdout Cases in Workspace:
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {demos.examples.map((ex) => (
                  <button key={ex.record_id} type="button" className="lab-action-btn" onClick={() => onInspectCase(ex.record_id)}>
                    {ex.record_id}: {ex.final_status.split(" ")[0]} &rarr;
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Progressive Disclosure Evidence Tabs */}
        <nav className="lab-tabs-nav" role="tablist" aria-label="Evidence Lab Sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`lab-tab-btn ${activeTab === t.id ? "active" : ""}`}
              onClick={() => setActiveTab(t.id)}
            >
              <span>{t.label}</span>
              <span className="lab-tab-badge mono">{t.badge}</span>
            </button>
          ))}
        </nav>

        {/* TAB 1: HOLDOUT & PAIRED BASELINES */}
        {activeTab === "holdout" && holdout && (
          <section id="sec-holdout" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>Held-Out Evaluation &amp; Challenge 2015 Baselines (n=375, &le;300s)</span>
                <span className="lab-tag">Single Untouched Holdout Run</span>
              </h2>
            </div>

            {/* CardioAI-Style Clinical Outcome Counts & Denominator Accounting */}
            <div className="lab-card-panel">
              <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 8, color: "var(--lab-ink)" }}>
                Holdout Clinical Outcome Distribution &amp; Denominator Accounting (n=375)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, fontSize: 13 }}>
                <div>
                  <div className="hero-stat-label">Genuine Alarms Retained</div>
                  <strong>137 / 141 (97.16%)</strong>
                  <div className="helper-note">130 Corroborating + 7 Abstained</div>
                </div>
                <div>
                  <div className="hero-stat-label">Genuine Missed (Discordant FN)</div>
                  <strong style={{ color: "var(--brand-burgundy)" }}>4 / 141 (2.84%)</strong>
                  <div className="helper-note">Why bedside alarms remain active</div>
                </div>
                <div>
                  <div className="hero-stat-label">False Alarms Flagged Discordant</div>
                  <strong>118 / 234 (50.43%)</strong>
                  <div className="helper-note">Remaining 116 retained (FP)</div>
                </div>
                <div>
                  <div className="hero-stat-label">Safety Abstentions (Counted TP+FP)</div>
                  <strong>12 / 375 (3.20%)</strong>
                  <div className="helper-note">Coverage 96.80% (363/375)</div>
                </div>
              </div>
            </div>

            <div className="lab-grid-2">
              <div className="lab-card-panel">
                <HorizontalMetricsChart
                  rows={holdoutChartRows}
                  title="Held-Out Sensitivity (n=141) &amp; False-Alarm Specificity (n=234)"
                />
              </div>
              <ConfusionMatrixBox
                title={`Holdout Confusion Matrix (${holdout.model_metadata.model_id})`}
                trueLabel="True Alarm (n=141)"
                falseLabel="False Alarm (n=234)"
                m={{ ...holdout.final_model_holdout, records: holdout.episodes_evaluated }}
              />
            </div>

            <div className="lab-card-panel" style={{ overflowX: "auto" }}>
              <table className="lab-table">
                <thead>
                  <tr>
                    <th>Locked Holdout Model (n=375)</th>
                    <th className="num">TP / 141</th>
                    <th className="num">FP</th>
                    <th className="num">TN / 234</th>
                    <th className="num">FN</th>
                    <th className="num">Sensitivity (95% CI)</th>
                    <th className="num">Specificity (95% CI)</th>
                    <th className="num">Score</th>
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
                      <td>Ch. 2015 Official Sample (Li &amp; Silva v0.5, Python Adapt.)</td>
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
                  <tr style={{ fontWeight: 600, background: "var(--teal-50)" }}>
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
              {baseComp && (
                <p style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)", margin: "8px 0 0 0" }}>
                  <strong>Baseline Adaptation Disclosure:</strong> {baseComp.official_sample_adaptation.attribution}{" "}
                  {baseComp.official_sample_adaptation.implementation_differences.join(" ")} Not compared against hidden leaderboard scores.
                </p>
              )}
            </div>

            {statSupp && (
              <div id="sec-stats" className="lab-card-panel">
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                  Paired Statistical Comparisons vs. Frozen CorCue v1.2.0 (2,000 Bootstraps · McNemar Exact)
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Comparator (Identical 375 Holdout Episodes)</th>
                        <th className="num">&Delta; Sensitivity [95% CI]</th>
                        <th className="num">&Delta; Specificity [95% CI]</th>
                        <th className="num">&Delta; Score [95% CI]</th>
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

                <details className="lab-disclosure" style={{ marginTop: 10 }}>
                  <summary>Expand Per-Alarm Breakdown &amp; Per-100 Retrospective Alarm Distribution</summary>
                  <div className="lab-grid-2" style={{ marginTop: 10 }}>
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

                    <table className="lab-table">
                      <thead>
                        <tr>
                          <th>Per-100 Retrospective Alarms</th>
                          <th className="num">Corrob. / 100</th>
                          <th className="num">FP / 100</th>
                          <th className="num">Flagged TN / 100</th>
                          <th className="num">FN / 100</th>
                          <th className="num">Abstained / 100</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { key: "challenge_2015_holdout_375", name: "Ch. 2015 Holdout (n=375)" },
                          { key: "challenge_2015_holdout_vt_only_172", name: "Ch. 2015 VT Only (n=172)" },
                          { key: "external_vtac_482", name: "External VTaC (n=482)" },
                        ].map((row) => {
                          const blk = statSupp.per_100_tradeoff[row.key]?.breakdown;
                          if (!blk) return null;
                          return (
                            <tr key={row.key}>
                              <td>{row.name}</td>
                              <td className="num">{blk.corroborating_total_per_100.per_100.toFixed(1)}</td>
                              <td className="num">{blk.corroborating_false_passthrough_per_100.per_100.toFixed(1)}</td>
                              <td className="num">{blk.discordant_true_false_alarm_per_100.per_100.toFixed(1)}</td>
                              <td className="num">{blk.discordant_missed_genuine_fn_per_100.per_100.toFixed(2)}</td>
                              <td className="num">
                                {blk.insufficient_manual_review_per_100.per_100.toFixed(1)} [
                                {blk.insufficient_manual_review_per_100.per_100_95ci[0].toFixed(1)}&ndash;
                                {blk.insufficient_manual_review_per_100.per_100_95ci[1].toFixed(1)}]
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: EXTERNAL VTAC EVALUATION */}
        {activeTab === "external" && (
          <section id="sec-external" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>External Multi-Hospital Clinical Transfer (PhysioNet VTaC v1.1 Test Split)</span>
                <span className="lab-tag">3 US Hospitals &middot; Zero Tuning</span>
              </h2>
            </div>

            {!extVal ? (
              <div className="lab-pending-box">External VTaC test evaluation pending...</div>
            ) : (
              <>
                <div className="lab-card-panel">
                  <p style={{ margin: "0 0 10px 0", fontSize: 12.5, color: "var(--lab-ink-secondary)" }}>
                    <strong>Retrospective External Transfer Only:</strong> Unchanged <code>{holdout?.model_metadata.model_id}</code>{" "}
                    (&tau;=0.3736) evaluated on official VTaC v1.1 <code>test</code> split (
                    {extVal.vtac_test_metrics.episodes} VT alarms, {extVal.vtac_test_metrics.patient_records} distinct
                    patient records, 3 US hospitals, 3 monitor vendors; <code>0</code> post-alarm samples,{" "}
                    {extVal.accounting.load_failures} load failures).
                  </p>
                  <div className="lab-grid-2">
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
                          <td>Brier (Uncalib.) / Abstention</td>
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

                    <ConfusionMatrixBox
                      title="VTaC v1.1 External Confusion Matrix (226 Patients)"
                      trueLabel={`True VT (n=${extVal.vtac_test_metrics.true_alarms})`}
                      falseLabel={`False VT (n=${extVal.vtac_test_metrics.false_alarms})`}
                      m={extVal.vtac_test_metrics}
                    />
                  </div>
                </div>

                {extAtlas && (
                  <div className="lab-card-panel">
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                      Observational Arterial Line (ABP) Subgroups &amp; Patient-Clustered 95% CIs
                    </div>
                    <table className="lab-table">
                      <thead>
                        <tr>
                          <th>Observational Subgroup</th>
                          <th className="num">Episodes (Pts)</th>
                          <th className="num">Sensitivity [Clustered 95% CI]</th>
                          <th className="num">Specificity [Clustered 95% CI]</th>
                          <th className="num">Abstain</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>With ABP Channel</td>
                          <td className="num">
                            {extAtlas.observational_abp_subgroups.with_abp.episodes} (
                            {extAtlas.observational_abp_subgroups.with_abp.patient_records})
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
                            {extAtlas.observational_abp_subgroups.without_abp.episodes} (
                            {extAtlas.observational_abp_subgroups.without_abp.patient_records})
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
                    <p style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)", margin: "6px 0 0 0" }}>
                      <strong>Observational Caution:</strong> {extAtlas.observational_abp_subgroups.causal_caution}
                    </p>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* TAB 3: CALIBRATION, SWEEP & COST RATIOS */}
        {activeTab === "calibration" && statSupp && (
          <section id="sec-calibration" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>Calibration Audit, Sensitivity/Specificity Sweep &amp; Decision-Cost Ratios</span>
                <span className="lab-tag">Post-Hoc Descriptive Audit Only</span>
              </h2>
            </div>

            <div className="lab-warning-box">
              <strong>Calibration Warning:</strong> RF outputs are <strong>uncalibrated operating scores</strong> (trained
              with 1:3 class weight in Dev). Intermediate bins systematically overestimate true-event frequencies. Only the
              discrete 3-state policy around &tau;=0.3736 is evaluated.
            </div>

            <div className="lab-grid-2">
              <div className="lab-card-panel">
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                  8-Bin Reliability Curve (Mean Score vs. Observed True Rate)
                </div>
                <CalibrationCurveSvg
                  holdoutCal={statSupp.calibration_descriptive.holdout_375}
                  vtacCal={statSupp.calibration_descriptive.external_vtac_482}
                />
                <div style={{ fontSize: 11.5, color: "var(--lab-ink-secondary)", marginTop: 4 }}>
                  Holdout Brier {statSupp.calibration_descriptive.holdout_375.brier_uncalibrated.toFixed(4)} / ECE{" "}
                  {statSupp.calibration_descriptive.holdout_375.ece_quantile_8bin.toFixed(4)} &middot; VTaC Brier{" "}
                  {statSupp.calibration_descriptive.external_vtac_482.brier_uncalibrated.toFixed(4)} / ECE{" "}
                  {statSupp.calibration_descriptive.external_vtac_482.ece_quantile_8bin.toFixed(4)}
                </div>
              </div>

              <div className="lab-card-panel">
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                  FN:FP Decision-Cost Ratio Sensitivity (Per 100 Clean Holdout Alarms)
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
                      <tr key={p.policy_key} style={p.policy_key === "frozen_corcue_v1_2_0" ? { fontWeight: 700, background: "var(--teal-50)" } : undefined}>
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
                <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 6 }}>
                  {statSupp.cost_ratio_sensitivity_holdout.disclaimer}
                </div>
              </div>
            </div>

            <div className="lab-card-panel">
              <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                Sensitivity vs. Specificity Threshold Sweep (Post-Hoc Descriptive Only)
              </div>
              <table className="lab-table">
                <thead>
                  <tr>
                    <th className="num">Threshold &tau;</th>
                    <th className="num">Sens</th>
                    <th className="num">Spec</th>
                    <th className="num">FN</th>
                    <th className="num">Challenge Score</th>
                    <th className="num">Coverage (Abstained)</th>
                    <th className="num">Covered FN Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {statSupp.operating_point_sweep_posthoc.holdout_375.map((r) => (
                    <tr key={r.threshold} style={r.is_frozen_operating_point ? { fontWeight: 700, background: "var(--teal-50)" } : undefined}>
                      <td className="num">
                        {r.threshold.toFixed(r.is_frozen_operating_point ? 4 : 2)}
                        {r.is_frozen_operating_point ? " (Frozen)" : ""}
                      </td>
                      <td className="num">{pct(r.sensitivity)}</td>
                      <td className="num">{pct(r.specificity)}</td>
                      <td className="num">{r.fn}</td>
                      <td className="num">{r.challenge_score.toFixed(4)}</td>
                      <td className="num">{pct(r.coverage_rate)} ({r.abstentions}/375)</td>
                      <td className="num">{(r.covered_selective_fn_risk * 100).toFixed(2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <details className="lab-disclosure" style={{ marginTop: 10 }}>
                <summary>Expand Exact 8-Bin Reliability Tables (Holdout &amp; VTaC)</summary>
                <div className="lab-grid-2" style={{ marginTop: 10 }}>
                  {[
                    { label: "Holdout (n=375)", cal: statSupp.calibration_descriptive.holdout_375 },
                    { label: "External VTaC (n=482)", cal: statSupp.calibration_descriptive.external_vtac_482 },
                  ].map((c) => (
                    <table key={c.label} className="lab-table">
                      <thead>
                        <tr>
                          <th>{c.label} Bin</th>
                          <th className="num">n (True)</th>
                          <th className="num">Mean Score</th>
                          <th className="num">Observed Rate</th>
                          <th className="num">|Gap|</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.cal.bins.map((b) => (
                          <tr key={b.bin}>
                            <td>#{b.bin} ({b.score_min.toFixed(2)}–{b.score_max.toFixed(2)})</td>
                            <td className="num">{b.count} ({b.true_events})</td>
                            <td className="num">{b.mean_score.toFixed(3)}</td>
                            <td className="num">{b.observed_true_rate.toFixed(3)}</td>
                            <td className="num">{b.abs_gap.toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
                </div>
              </details>
            </div>
          </section>
        )}

        {/* TAB 4: FAILURE ATLAS & SIGNAL RESILIENCE */}
        {activeTab === "failures" && (
          <section id="sec-atlas" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>Failure Atlas, Synthetic Stress Suite &amp; Mitigation Abstention Burden</span>
                <span className="lab-tag">Every Genuine Miss Audited</span>
              </h2>
            </div>

            {safetyAudit && (
              <div className="lab-warning-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  <strong>Safety Failure Root Cause &amp; Experimental Mitigation Burden (v1.3.0-exp)</strong>
                  {onOpenChallenge && (
                    <button type="button" className="lab-action-btn" onClick={onOpenChallenge}>
                      Explore Live in Challenge CorCue &rarr;
                    </button>
                  )}
                </div>
                <p style={{ margin: "0 0 8px 0", fontSize: 12 }}>
                  {safetyAudit.root_cause_summary} ({safetyAudit.holdout_noisy_ecg_failure_mechanism.fns_with_clean_pulsatile_masking_ecg}/
                  {safetyAudit.holdout_noisy_ecg_failure_mechanism.total_noisy_holdout_fns} noisy FNs masked by clean pulse SQI).
                </p>
                <div style={{ overflowX: "auto" }}>
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Condition Scope</th>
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
                          label: "Holdout Clean (n=375 — Post-Hoc Exploratory ONLY)",
                          f: safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.holdout_clean.frozen_v1_2_0,
                          e: safetyAudit.post_hoc_exploratory_only_NOT_independent_validation.holdout_clean.experimental_v1_3_0,
                        },
                        {
                          label: "Holdout 0.35 mV ECG Noise (n=375 — Post-Hoc Exploratory ONLY)",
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
                          <td className="num" style={{ fontWeight: 700 }}>
                            {row.e.abstentions}/{row.e.episodes} ({pct(row.e.abstention_rate)})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {atlas && (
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
                          Inspect &rarr;
                        </button>
                      )}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: "#991b1b" }}>
                      Score {fn.rf_score?.toFixed(3)} (&lt; {fn.threshold}) &rarr; {fn.model_status}
                    </div>
                    <div style={{ fontSize: 12 }}>{fn.failure_hypothesis}</div>
                  </div>
                ))}
              </div>
            )}

            <details className="lab-disclosure">
              <summary>Expand All {extAtlas?.total_missed_genuine_vtac ?? 7} Missed External VTaC Cases &amp; Tachycardia 0% Spec Subset</summary>
              {extAtlas && (
                <div className="atlas-grid" style={{ marginTop: 10 }}>
                  {extAtlas.missed_genuine_vtac_alarms.map((vfn) => (
                    <div key={vfn.event_id} className="atlas-case-card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong className="mono">{vfn.event_id}</strong>
                        <button type="button" className="lab-action-btn" onClick={() => onInspectCase(vfn.event_id)}>
                          Inspect &rarr;
                        </button>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "#991b1b" }}>
                        RF {vfn.rf_score.toFixed(4)} (&minus;{vfn.threshold_margin.toFixed(4)}) &middot; {vfn.adapted_channels}
                      </div>
                      <div style={{ fontSize: 11.5 }}>{vfn.failure_explanation}</div>
                    </div>
                  ))}
                </div>
              )}
              {atlas && (
                <div style={{ marginTop: 12, overflowX: "auto" }}>
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>
                    Zero-Specificity Extreme Tachycardia False Alarms (TN=0/5): {atlas.tachycardia_zero_specificity_subset.summary}
                  </div>
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Record</th>
                        <th className="num">RF Score</th>
                        <th className="num">ECG 10s (SQI)</th>
                        <th className="num">Pulsatile 10s (SQI)</th>
                        <th>Retention Cause</th>
                      </tr>
                    </thead>
                    <tbody>
                      {atlas.tachycardia_zero_specificity_subset.cases.map((tc) => (
                        <tr key={tc.record_id}>
                          <td className="mono">{tc.record_id}</td>
                          <td className="num">{tc.rf_score?.toFixed(3) ?? "—"}</td>
                          <td className="num">{tc.best_ecg_rate_10s_bpm?.toFixed(0) ?? "—"} ({tc.best_ecg_sqi_10s?.toFixed(2) ?? "—"})</td>
                          <td className="num">{tc.best_pulsatile_source ?? "—"} {tc.best_pulsatile_rate_10s_bpm?.toFixed(0) ?? "—"}</td>
                          <td>{tc.why_retained}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>

            {resilience && (
              <div className="lab-card-panel">
                <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                  9-Scenario Synthetic Stress Matrix (Holdout n=375, Frozen &tau;=0.3736)
                </div>
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Synthetic Stress Condition</th>
                      <th className="num">Sens</th>
                      <th className="num">Spec</th>
                      <th className="num">FN</th>
                      <th className="num">Score</th>
                      <th className="num">Abstain</th>
                      <th className="num">Flipped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resilience.scenarios.map((s) => (
                      <tr key={s.mode} style={s.mode === "clean" ? { fontWeight: 600, background: "var(--teal-50)" } : undefined}>
                        <td>{s.title}</td>
                        <td className="num">{pct(s.sensitivity)}</td>
                        <td className="num">{pct(s.specificity)}</td>
                        <td className="num">{s.fn}</td>
                        <td className="num">{s.challenge_2015_score.toFixed(4)}</td>
                        <td className="num">{s.abstentions} ({pct(s.abstention_rate)})</td>
                        <td className="num">{s.decisions_changed_vs_clean}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {activeShowcase && cleanCond && stressCond && (
                  <div className="resilience-compare-box">
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                      <strong>Interactive Signal Corruption Preview</strong>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <select className="lab-select" value={selectedResId} onChange={(e) => setSelectedResId(e.target.value)}>
                          {Object.values(resilienceCases ?? {}).map((rc) => (
                            <option key={rc.record_id} value={rc.record_id}>
                              {rc.record_id} ({rc.alarm_type.replace(/_/g, " ")})
                            </option>
                          ))}
                        </select>
                        <select className="lab-select" value={selectedResMode} onChange={(e) => setSelectedResMode(e.target.value)}>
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
                          <strong>Original Clean:</strong> {cleanCond.status} (RF {cleanCond.corroboration_score.toFixed(3)})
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
                          <strong>Corrupted:</strong> {stressCond.status} (RF {stressCond.corroboration_score.toFixed(3)})
                        </div>
                        {stressCond.channels.slice(0, 2).map((ch) => (
                          <div key={`str-${ch.name}`} style={{ marginBottom: 4 }}>
                            <ResilienceSignalCanvas
                              label={`${ch.name} (Corrupted)`}
                              samples={ch.samples}
                              color={ch.name === "ABP" || ch.name === "PLETH" ? "#97234B" : "#D97706"}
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
              </div>
            )}
          </section>
        )}

        {/* TAB 5: ABLATION, LATENCY & REPRODUCIBILITY PROOF */}
        {activeTab === "repro" && (
          <section id="sec-repro" className="pub-section">
            <div className="pub-section-head">
              <h2 className="lab-card-title">
                <span>Dev Ablation (*s), Measured CPU Latency, Leakage &amp; Reproducibility Proof</span>
                <span className="lab-tag">Verified Checkpoints</span>
              </h2>
            </div>

            {/* CARDION-Style Judge Start Here Quick-Inspect Strip */}
            <div className="lab-card-panel">
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8, color: "var(--lab-ink)" }}>
                Judge Start Here — Direct Protocol, Artifacts &amp; Reproduction Reference
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, fontSize: 13 }}>
                <div>
                  <strong>Frozen Pipeline &amp; Protocol:</strong>
                  <div className="helper-note">
                    <code>{holdout ? holdout.model_metadata.model_id : "corcue-hybrid-rf-v1.2.0"}</code> (&tau; 0.3736) ·{" "}
                    <code>protocol.json</code> (v{protocol.protocol_version})
                  </div>
                </div>
                <div>
                  <strong>Cohorts &amp; Licenses:</strong>
                  <div className="helper-note">
                    Ch. 2015 Dev <code>n=375</code> / Holdout <code>n=375</code> (ODC-By) · VTaC <code>n=482</code> (CC BY-SA)
                  </div>
                </div>
                <div>
                  <strong>Audited Failure Cases (Inspect):</strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    {["f543l", "v221l", "v133l"].map((rid) => (
                      <button key={rid} type="button" className="tool-btn" style={{ minHeight: 28, padding: "0 8px", fontSize: 12 }} onClick={() => onInspectCase(rid)}>
                        {rid}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <strong>CLI Repro Commands:</strong>
                  <div className="helper-note">
                    <code>python scripts/verify_clean_repro.py --scope full</code> · <code>python -m unittest discover -s tests</code>
                  </div>
                </div>
              </div>
            </div>

            {phase2 && (
              <div className="lab-grid-2">
                <div className="lab-card-panel">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Dev Modality Ablation (*s, n=375)</th>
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

                <div className="lab-card-panel">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Dev 5-Fold Nested CV Candidate</th>
                        <th className="num">Sens</th>
                        <th className="num">Spec</th>
                        <th className="num">Score</th>
                        <th className="num">AUROC</th>
                        <th className="num">Abstain</th>
                      </tr>
                    </thead>
                    <tbody>
                      {phase2Candidates.map(([k, v]) => (
                        <tr key={k} style={k.startsWith("C3b") ? { fontWeight: 600, background: "var(--teal-50)" } : undefined}>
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
            )}

            {redteamData && (
              <div className="lab-grid-2">
                <div className="lab-card-panel">
                  <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                    Post-Alarm Leakage Invariance &amp; Split Governance
                  </div>
                  <table className="lab-table">
                    <tbody>
                      <tr>
                        <td>Post-Alarm Poisoning Check (&ge;300s overwritten)</td>
                        <td className="num">
                          {redteamData.future_leakage_invariance.total_records_tested} real records (
                          {redteamData.future_leakage_invariance.ch2015_records_tested} Ch2015 +{" "}
                          {redteamData.future_leakage_invariance.vtac_records_tested} VTaC)
                        </td>
                      </tr>
                      <tr>
                        <td>Feature Diff / Decision Mismatches</td>
                        <td className="num">
                          {redteamData.future_leakage_invariance.max_abs_feature_diff.toFixed(1)} feature diff &middot;{" "}
                          {redteamData.future_leakage_invariance.decision_mismatches} flips
                        </td>
                      </tr>
                      <tr>
                        <td>Dev vs Holdout ID / Stem / Waveform Hash Overlap</td>
                        <td className="num">
                          {redteamData.split_and_waveform_separation.overlapping_record_ids.length} /{" "}
                          {redteamData.split_and_waveform_separation.overlapping_numeric_stems.length} /{" "}
                          {redteamData.split_and_waveform_separation.cross_split_duplicate_prealarm_waveforms}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div style={{ fontSize: 11, color: "var(--lab-ink-muted)", marginTop: 6 }}>
                    <strong>Subject ID Limitation:</strong> {redteamData.split_and_waveform_separation.patient_id_limitation}
                  </div>
                </div>

                <div className="lab-card-panel">
                  <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                    Deterministic Dev-Only RF Retraining Evidence (*s Only)
                  </div>
                  <table className="lab-table">
                    <tbody>
                      <tr>
                        <td>Feature Importance Max |&Delta;|</td>
                        <td className="num">{redteamData.deterministic_dev_retraining_check.feature_importance_max_abs_diff.toExponential(1)}</td>
                      </tr>
                      <tr>
                        <td>Holdout 375 Score Max |&Delta;| / Verdict Match</td>
                        <td className="num">
                          {redteamData.deterministic_dev_retraining_check.holdout_375_max_abs_prob_diff.toExponential(2)} &middot;{" "}
                          <strong>{redteamData.deterministic_dev_retraining_check.holdout_375_identical_binary_decisions}/375 identical</strong>
                        </td>
                      </tr>
                      <tr>
                        <td>Licenses (Strictly Separated)</td>
                        <td className="num">Code: GNU GPL v3.0 &middot; Ch2015: ODC-By v1.0 &middot; VTaC: CC BY-SA 4.0</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="lab-grid-2">
              {cpuLat && (
                <div className="lab-card-panel">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Single-Episode CPU Latency (n=375)</th>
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
                </div>
              )}

              <div className="lab-card-panel">
                <div className="lab-code-block">
                  <div><strong>Reproduce Results (Separated Scopes):</strong></div>
                  <div>&bull; Inference &amp; Parity Check: <code>python scripts/verify_clean_repro.py --scope full</code></div>
                  <div>&bull; Paired Stats &amp; Calibration: <code>python scripts/compute_statistical_supplement.py</code></div>
                  <div>&bull; Test Suite: <code>python -m unittest discover -s tests -v</code></div>
                  <div>&bull; Integrity Audit: <code>{audit.loaded_ok_count}/{audit.total_alarms_rows}</code> Ch2015 verified</div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                  <a href="/data/redteam_verification.json" target="_blank" rel="noreferrer" className="lab-action-btn" style={{ textDecoration: "none" }}>
                    Leakage &amp; Retraining JSON
                  </a>
                  <a href="/data/statistical_supplement.json" target="_blank" rel="noreferrer" className="lab-action-btn" style={{ textDecoration: "none" }}>
                    Statistical Supplement JSON
                  </a>
                </div>
              </div>
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
