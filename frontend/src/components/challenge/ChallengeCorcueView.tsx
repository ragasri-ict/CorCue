import { useEffect, useState } from "react";
import { ResilienceSignalCanvas } from "../evidence/ResilienceSignalCanvas";
import { StatusBadge } from "../ui/StatusBadge";
import type {
  ChallengeCorcueLiveResponse,
  EvidenceLabData,
  ResilienceShowcaseCase,
} from "../../types/contract";

interface ChallengeCorcueViewProps {
  labData: EvidenceLabData | null;
  apiOnline: boolean;
  apiBaseUrl: string;
  onJumpToWorkspace: (recordId: string) => void;
  onJumpToEvidenceLab: () => void;
}

const STATIC_DEMO_BUILD = import.meta.env.VITE_STATIC_DEMO === "true";

const RECORD_DESCRIPTIONS: Record<string, string> = {
  v579l: "True VT (Retained): ECG 138 bpm coupled to ABP 126 bpm",
  v133l: "True VT (ECG-Noise Failure Showcase): Clean Retained -> Frozen Discordant under 0.35 mV ECG noise",
  b659l: "True Bradycardia (ECG-Noise Failure Showcase): Masked by clean pulse SQI under 0.35 mV ECG noise",
  v179l: "False VT (Discordant): Noisy ECG contradicted by clean ~79 bpm ABP/PLETH",
  a161l: "Asystole: Cross-channel pause vs onset perturbation audit",
  v221l: "True VT (Clean Borderline FN): Clean baseline score 0.322 < 0.3736",
};

const PERTURBATION_CHOICES: Array<{ mode: string; shortLabel: string; tag: string }> = [
  { mode: "ecg_gaussian_noise_30s", shortLabel: "Severe ECG Noise (0.35 mV, [270-300]s)", tag: "Failure Boundary" },
  { mode: "all_pulsatile_removed", shortLabel: "Remove All Pulsatile (PLETH & ABP Dropped)", tag: "Abstention Gate" },
  { mode: "pulsatile_flatline_onset_10s", shortLabel: "Pulsatile Sensor Detachment ([290-300]s Flatline)", tag: "Abstention Gate" },
  { mode: "nan_burst_dropout_20pct_15s", shortLabel: "20% Telemetry Burst NaN Dropout ([285-300]s)", tag: "Abstention Gate" },
  { mode: "ppg_removed", shortLabel: "Remove PPG (PLETH) Channel Only", tag: "Channel Dropout" },
  { mode: "abp_removed", shortLabel: "Remove ABP Channel Only", tag: "Channel Dropout" },
  { mode: "primary_ecg_lead_removed", shortLabel: "Lose Primary ECG Lead", tag: "Lead Loss" },
  { mode: "ecg_adc_clipping_15s", shortLabel: "ECG Rail Clipping (+/-0.30 mV, [285-300]s)", tag: "Saturation" },
  { mode: "clean", shortLabel: "Clean Unperturbed Baseline ([0-300]s)", tag: "Reference" },
];

function fmtPct(v: number | undefined): string {
  return v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;
}

function fmtNum(v: number | null | undefined, digits = 3): string {
  return v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(digits);
}

export function ChallengeCorcueView({
  labData,
  apiOnline,
  apiBaseUrl,
  onJumpToWorkspace,
  onJumpToEvidenceLab,
}: ChallengeCorcueViewProps) {
  const [cases, setCases] = useState<Record<string, ResilienceShowcaseCase> | null>(null);
  const [loadingCases, setLoadingCases] = useState(true);
  const [selectedRecordId, setSelectedRecordId] = useState<string>("v133l");
  const [selectedMode, setSelectedMode] = useState<string>("ecg_gaussian_noise_30s");
  const [policyMode, setPolicyMode] = useState<"frozen_v1_2_0" | "experimental_bilateral_v1_3">("frozen_v1_2_0");
  const [cursorSec, setCursorSec] = useState<number | null>(null);

  const [liveResult, setLiveResult] = useState<ChallengeCorcueLiveResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/data/resilience_cases.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Record<string, ResilienceShowcaseCase> | null) => {
        setCases(d);
        if (d && !d[selectedRecordId]) {
          const firstKey = Object.keys(d)[0];
          if (firstKey) setSelectedRecordId(firstKey);
        }
        setLoadingCases(false);
      })
      .catch(() => setLoadingCases(false));
  }, []);

  // Clear stale live runtime payload whenever controls change unless re-invoked explicitly
  useEffect(() => {
    setLiveResult(null);
    setLiveError(null);
  }, [selectedRecordId, selectedMode, policyMode]);

  const activeCase = cases?.[selectedRecordId] ?? null;
  const cleanStatic = activeCase?.conditions?.clean ?? null;
  const modStatic = activeCase?.conditions?.[selectedMode] ?? null;

  const isLiveActive =
    liveResult !== null &&
    liveResult.record_id === selectedRecordId &&
    liveResult.perturbation_mode === selectedMode &&
    liveResult.policy_mode === policyMode;

  const canRunLive = apiOnline && !STATIC_DEMO_BUILD;

  const handleRunLive = async () => {
    if (!canRunLive) return;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const resp = await fetch(`${apiBaseUrl}/api/v1/challenge-corcue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          record_id: selectedRecordId,
          perturbation_mode: selectedMode,
          policy_mode: policyMode,
        }),
      });
      if (!resp.ok) {
        let msg = `HTTP ${resp.status}`;
        try {
          const j = await resp.json();
          if (j?.detail) msg = String(j.detail);
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const data: ChallengeCorcueLiveResponse = await resp.json();
      setLiveResult(data);
    } catch (e) {
      setLiveError(e instanceof Error ? e.message : "Live Challenge CorCue inference failed.");
    } finally {
      setLiveLoading(false);
    }
  };

  // Resolve Original & Perturbed panels cleanly without ever blending precomputed vs live data
  const origStatus = isLiveActive
    ? liveResult.original.response.status
    : policyMode === "experimental_bilateral_v1_3" && cleanStatic?.experimental_policy
      ? cleanStatic.experimental_policy.status
      : cleanStatic?.status ?? "Insufficient evidence — manual review";

  const origScore = isLiveActive
    ? liveResult.original.response.corroboration_score
    : cleanStatic?.corroboration_score ?? null;

  const origChannels = isLiveActive
    ? liveResult.original.channels_30s
    : cleanStatic?.channels ?? [];

  const origAssessments = isLiveActive
    ? liveResult.original.response.channel_assessments
    : cleanStatic?.channel_assessments ?? [];

  const modStatus = isLiveActive
    ? liveResult.perturbed.response.status
    : policyMode === "experimental_bilateral_v1_3" && modStatic?.experimental_policy
      ? modStatic.experimental_policy.status
      : modStatic?.status ?? "Insufficient evidence — manual review";

  const modScore = isLiveActive
    ? liveResult.perturbed.response.corroboration_score
    : modStatic?.corroboration_score ?? null;

  const modChannels = isLiveActive
    ? liveResult.perturbed.channels_30s
    : modStatic?.channels ?? [];

  const modAssessments = isLiveActive
    ? liveResult.perturbed.response.channel_assessments
    : modStatic?.channel_assessments ?? [];

  const modRationale = isLiveActive
    ? liveResult.perturbed.response.rationale
    : policyMode === "experimental_bilateral_v1_3" && modStatic?.experimental_policy
      ? modStatic.experimental_policy.rationale
      : modStatic?.rationale ?? [];

  const scenarios = labData?.signal_resilience?.scenarios ?? [];
  const safetyAudit = labData?.safety_failure_investigation ?? null;

  return (
    <div className="challenge-shell">
      {/* Header & 8-Beat Narrative Bar */}
      <div className="challenge-top-band">
        <div>
          <div className="challenge-kicker">CORCUE RELIABILITY LAB &middot; BEYOND THE BEEP. &middot; HOLDOUT (*l) &amp; LIVE ENGINE</div>
          <h1 className="challenge-title">
            Challenge CorCue: Sensor Dropout, Severe ECG Noise &amp; Safety Policy Boundaries
          </h1>
          <p className="challenge-lead">
            Inspect how synchronized multi-signal corroboration behaves under missing sensors vs. severe electrical
            degradation — exposing both where frozen quality gating abstains safely and where clean pulsatile channels
            mask unreadable ECG (<code>97.16% &rarr; 81.56%</code> sensitivity collapse, <code>26/26</code> noisy FNs).
          </p>
        </div>

        <div className="challenge-provenance-box">
          {isLiveActive ? (
            <div className="prov-pill prov-live">
              LIVE RUNTIME CPU INFERENCE · {liveResult.runtime_ms.toFixed(1)} ms · 75,000 samples/ch
            </div>
          ) : (
            <div className="prov-pill prov-static">
              {STATIC_DEMO_BUILD || !apiOnline
                ? "PRECOMPUTED EXPERIMENTAL ARTIFACT (STATIC — ZERO RUNTIME INFERENCE)"
                : "PRECOMPUTED PREVIEW · CLICK RUN LIVE CPU INFERENCE FOR 300s RUNTIME EXECUTION"}
            </div>
          )}
          <div className="challenge-nav-links">
            <button type="button" className="btn-control" onClick={() => onJumpToWorkspace(selectedRecordId)}>
              Open {selectedRecordId} in Workspace &rarr;
            </button>
            <button type="button" className="btn-control" onClick={onJumpToEvidenceLab}>
              Evidence Lab &amp; VTaC Transfer &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* 8-Step Narrative Flow Strip (Task 6) */}
      <div className="narrative-strip" role="navigation" aria-label="Research demonstration sequence">
        <button type="button" className="narrative-step" onClick={() => { setSelectedRecordId("v579l"); setSelectedMode("clean"); }}>
          <span className="ns-num">1</span> Critical Alarm (v579l)
        </button>
        <button type="button" className="narrative-step" onClick={() => { setSelectedRecordId("v179l"); setSelectedMode("clean"); }}>
          <span className="ns-num">2</span> Conflicting Pulse (v179l)
        </button>
        <button type="button" className="narrative-step" onClick={() => onJumpToWorkspace("v579l")}>
          <span className="ns-num">3</span> Inspectable Score
        </button>
        <button type="button" className="narrative-step" onClick={() => { setSelectedRecordId("v579l"); setSelectedMode("all_pulsatile_removed"); setPolicyMode("frozen_v1_2_0"); }}>
          <span className="ns-num">4</span> Sensor Failure (No Pulse)
        </button>
        <button type="button" className="narrative-step ns-alert" onClick={() => { setSelectedRecordId("v133l"); setSelectedMode("ecg_gaussian_noise_30s"); setPolicyMode("frozen_v1_2_0"); }}>
          <span className="ns-num">5</span> Unexpected ECG-Noise Failure
        </button>
        <button type="button" className="narrative-step ns-exp" onClick={() => { setSelectedRecordId("v133l"); setSelectedMode("ecg_gaussian_noise_30s"); setPolicyMode("experimental_bilateral_v1_3"); }}>
          <span className="ns-num">6</span> Measured Reliability &amp; Exp Gate
        </button>
        <button type="button" className="narrative-step" onClick={onJumpToEvidenceLab}>
          <span className="ns-num">7</span> External VTaC (n=482)
        </button>
        <button type="button" className="narrative-step" onClick={onJumpToEvidenceLab}>
          <span className="ns-num">8</span> Exact Reproducibility
        </button>
      </div>

      {loadingCases || !activeCase ? (
        <div className="challenge-empty">
          <div className="loading-brand-box">
            <img src="/brand/corcue-monogram-dark.png" alt="CorCue monogram" width={40} height={40} />
            <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--ws-text)" }}>
              Loading Challenge CorCue pre-alarm episodes...
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ws-text-secondary)" }}>
              CorCue &middot; Beyond the beep.
            </div>
          </div>
        </div>
      ) : (
        <div className="challenge-grid">
          {/* LEFT CONTROLS */}
          <aside className="challenge-sidebar">
            <section className="ch-panel">
              <h2 className="ch-panel-title">1. Select Recorded ICU Episode</h2>
              <div className="ch-record-list">
                {Object.values(cases ?? {}).map((c) => {
                  const active = c.record_id === selectedRecordId;
                  return (
                    <button
                      key={c.record_id}
                      type="button"
                      className={`ch-record-btn ${active ? "active" : ""}`}
                      onClick={() => setSelectedRecordId(c.record_id)}
                    >
                      <div className="ch-rec-top">
                        <strong>{c.record_id}</strong>
                        <span className="mono">{c.alarm_type.replace(/_/g, " ")}</span>
                      </div>
                      <div className="ch-rec-sub">
                        {RECORD_DESCRIPTIONS[c.record_id] ??
                          (c.historical_label === 1 ? "Expert Truth: Genuine Alarm" : "Expert Truth: False Alarm")}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="ch-panel">
              <h2 className="ch-panel-title">2. Remove or Corrupt Signals</h2>
              <div className="ch-mode-list">
                {PERTURBATION_CHOICES.map((p) => {
                  const active = p.mode === selectedMode;
                  return (
                    <button
                      key={p.mode}
                      type="button"
                      className={`ch-mode-btn ${active ? "active" : ""} ${p.mode === "ecg_gaussian_noise_30s" ? "ch-mode-warn" : ""}`}
                      onClick={() => setSelectedMode(p.mode)}
                    >
                      <span>{p.shortLabel}</span>
                      <span className="ch-mode-tag">{p.tag}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="ch-panel">
              <h2 className="ch-panel-title">3. Safety Gate Policy Version</h2>
              <div className="ch-policy-toggle">
                <button
                  type="button"
                  className={`ch-pol-btn ${policyMode === "frozen_v1_2_0" ? "active" : ""}`}
                  onClick={() => setPolicyMode("frozen_v1_2_0")}
                >
                  <strong>Frozen Evaluation (v1.2.0)</strong>
                  <span>Pulses-only abstention gate; audited holdout/VTaC model</span>
                </button>
                <button
                  type="button"
                  className={`ch-pol-btn ch-pol-exp ${policyMode === "experimental_bilateral_v1_3" ? "active" : ""}`}
                  onClick={() => setPolicyMode("experimental_bilateral_v1_3")}
                >
                  <strong>Experimental Bilateral (v1.3.0-exp)</strong>
                  <span>Research-only Dev mitigation; blocks clean-pulse masking of noisy ECG</span>
                </button>
              </div>

              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: "100%" }}
                  disabled={!canRunLive || liveLoading}
                  onClick={handleRunLive}
                >
                  {liveLoading
                    ? "Running live 300s perturbation..."
                    : canRunLive
                      ? "Run Live Runtime CPU Inference (300s)"
                      : STATIC_DEMO_BUILD
                        ? "Live Runtime Disabled (Static Deployment)"
                        : "FastAPI Offline — Using Precomputed Results"}
                </button>
                {liveError && <div className="ch-error-note">{liveError}</div>}
              </div>
            </section>
          </aside>

          {/* CENTER SYNCHRONIZED DUAL WAVEFORM COMPARISON */}
          <main className="challenge-main">
            <div className="ch-compare-header">
              <div>
                <strong>Synchronized [270, 300.0]s Pre-Alarm Signals</strong>{" "}
                <span className="mono" style={{ color: "var(--text-secondary)", fontSize: 11.5 }}>
                  (EC13 onset shaded [290, 300]s · {activeCase.fs} Hz · Expert Truth:{" "}
                  {activeCase.historical_label === 1 ? "GENUINE ALARM" : "FALSE ALARM"})
                </span>
              </div>
              <div className="mono" style={{ fontSize: 11.5, color: "#7dd3fc" }}>
                {cursorSec !== null ? `Synchronized Cursor: ${cursorSec.toFixed(2)}s` : "Hover trace to scrub synchronized cursor"}
              </div>
            </div>

            <div className="ch-wave-grid">
              {/* ORIGINAL CLEAN COLUMN */}
              <div className="ch-wave-col">
                <div className="ch-col-head">
                  <div>
                    <span className="ch-col-kicker">ORIGINAL CLEAN BASELINE</span>
                    <StatusBadge status={origStatus} />
                  </div>
                  <div className="mono ch-score-chip">
                    RF {fmtNum(origScore, 3)} / 0.374
                  </div>
                </div>
                {origChannels.map((ch) => (
                  <div key={`orig-${ch.name}`} className="ch-strip-wrap">
                    <ResilienceSignalCanvas
                      label={`${ch.name} (Original)`}
                      samples={ch.samples}
                      color={ch.name === "ABP" || ch.name === "PLETH" ? "#38bdf8" : "#2ee59d"}
                      fs={activeCase.fs}
                      startSec={270}
                      endSec={300}
                      dataStartSec={isLiveActive ? 270 : activeCase.window_start_sec}
                      cursorSec={cursorSec}
                      onHoverSec={setCursorSec}
                    />
                  </div>
                ))}
              </div>

              {/* PERTURBED COLUMN */}
              <div className="ch-wave-col ch-wave-col-mod">
                <div className="ch-col-head">
                  <div>
                    <span className="ch-col-kicker">
                      PERTURBED ({PERTURBATION_CHOICES.find((p) => p.mode === selectedMode)?.tag.toUpperCase()})
                    </span>
                    <StatusBadge status={modStatus} />
                  </div>
                  <div className="mono ch-score-chip">
                    RF {fmtNum(modScore, 3)} / 0.374
                  </div>
                </div>
                {modChannels.length === 0 ? (
                  <div className="ch-channel-absent">All active waveform channels dropped under perturbation.</div>
                ) : (
                  modChannels.map((ch) => (
                    <div key={`mod-${ch.name}`} className="ch-strip-wrap">
                      <ResilienceSignalCanvas
                        label={`${ch.name} (Modified)`}
                        samples={ch.samples}
                        color={ch.name === "ABP" || ch.name === "PLETH" ? "#f87171" : "#fbbf24"}
                        fs={activeCase.fs}
                        startSec={270}
                        endSec={300}
                        dataStartSec={isLiveActive ? 270 : activeCase.window_start_sec}
                        cursorSec={cursorSec}
                        onHoverSec={setCursorSec}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Holdout-Wide Measured Stress Impact Table */}
            <section className="ch-panel" style={{ marginTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
                <h2 className="ch-panel-title" style={{ marginBottom: 0 }}>
                  Measured Cohort-Wide Holdout Reliability Boundaries (n = 375 *l, Frozen v1.2.0)
                </h2>
                <span className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                  Precomputed from locked holdout WFDB slices
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="ch-table">
                  <thead>
                    <tr>
                      <th>Perturbation Scenario</th>
                      <th className="num">Sens</th>
                      <th className="num">Spec</th>
                      <th className="num">FNs (of 141)</th>
                      <th className="num">Abstain</th>
                      <th className="num">Flipped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scenarios.map((s) => {
                      const active = s.mode === selectedMode;
                      const isFailure = s.mode === "ecg_gaussian_noise_30s";
                      return (
                        <tr
                          key={s.mode}
                          onClick={() => setSelectedMode(s.mode)}
                          className={`${active ? "ch-row-active" : ""} ${isFailure ? "ch-row-fail" : ""}`}
                          style={{ cursor: "pointer" }}
                        >
                          <td>{s.title}</td>
                          <td className="num">{fmtPct(s.sensitivity)}</td>
                          <td className="num">{fmtPct(s.specificity)}</td>
                          <td className="num">{s.fn}</td>
                          <td className="num">{s.abstentions} ({fmtPct(s.abstention_rate)})</td>
                          <td className="num">{s.decisions_changed_vs_clean}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </main>

          {/* RIGHT SCIENTIFIC & CLINICAL AUDIT PANEL */}
          <aside className="challenge-audit">
            <section className="ch-panel">
              <h2 className="ch-panel-title">Evidence Shift Comparison</h2>
              <div className="ch-delta-box">
                <div>
                  <span className="ch-delta-label">Original Verdict</span>
                  <div className="ch-delta-val">{origStatus}</div>
                </div>
                <div>
                  <span className="ch-delta-label">Modified ({policyMode === "frozen_v1_2_0" ? "Frozen" : "Exp v1.3"})</span>
                  <div className="ch-delta-val">{modStatus}</div>
                </div>
              </div>

              <div className="ch-metrics-diff">
                <div className="ch-diff-row">
                  <span>RF Operating Score (unc.)</span>
                  <span className="mono">
                    {fmtNum(origScore, 3)} &rarr; {fmtNum(modScore, 3)} (tau 0.374)
                  </span>
                </div>
                <div className="ch-diff-row">
                  <span>Best ECG 10s SQI</span>
                  <span className="mono">
                    {fmtNum(cleanStatic?.best_ecg_sqi_10s, 2)} &rarr; {fmtNum(modStatic?.best_ecg_sqi_10s, 2)}
                  </span>
                </div>
                <div className="ch-diff-row">
                  <span>Best Pulsatile 10s SQI</span>
                  <span className="mono">
                    {fmtNum(cleanStatic?.best_pulsatile_sqi_10s, 2)} &rarr; {fmtNum(modStatic?.best_pulsatile_sqi_10s, 2)}
                  </span>
                </div>
              </div>

              <h3 className="ch-subhead">Per-Channel SQI &amp; Rate Shift</h3>
              <table className="ch-mini-table">
                <thead>
                  <tr>
                    <th>Ch</th>
                    <th className="num">Clean SQI / HR</th>
                    <th className="num">Mod SQI / HR</th>
                  </tr>
                </thead>
                <tbody>
                  {origAssessments.map((oa) => {
                    const ma = modAssessments.find((x) => x.channel_name === oa.channel_name);
                    return (
                      <tr key={oa.channel_name}>
                        <td className="mono">{oa.channel_name}</td>
                        <td className="num mono">
                          {fmtNum(oa.sqi_10s, 2)} · {oa.rate_10s_bpm !== null ? `${oa.rate_10s_bpm.toFixed(0)}` : "—"}
                        </td>
                        <td className="num mono">
                          {ma ? `${fmtNum(ma.sqi_10s, 2)} · ${ma.rate_10s_bpm !== null ? `${ma.rate_10s_bpm.toFixed(0)}` : "Dropped"}` : "Dropped"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            <section className="ch-panel ch-panel-warning">
              <h2 className="ch-panel-title" style={{ color: "#fbbf24" }}>
                Why Severe ECG Noise Breaks Frozen v1.2.0
              </h2>
              <p className="ch-explain">
                In frozen <code>corcue/policy.py</code>, every abstention rule gates on{" "}
                <code>usable_puls_10 == 0</code>. Under <code>0.35 mV</code> ECG noise, electrical leads collapse (
                {safetyAudit ? `median SQI ${safetyAudit.holdout_noisy_ecg_failure_mechanism.noisy_holdout_fn_median_ecg_sqi_10s.toFixed(3)}` : "SQI < 0.35"}),
                yet intact peripheral pulse (<code>SQI ~0.99</code>) suppresses the abstention gate across{" "}
                <strong>
                  {safetyAudit
                    ? `${safetyAudit.holdout_noisy_ecg_failure_mechanism.fns_with_clean_pulsatile_masking_ecg}/${safetyAudit.holdout_noisy_ecg_failure_mechanism.total_noisy_holdout_fns}`
                    : "26/26"}
                </strong>{" "}
                noisy-ECG holdout false negatives.
              </p>
              <p className="ch-explain">
                <strong>Clinical Reason:</strong> Pulsatile waves never rule out compensated VT, 2:1 pulse deficit, or
                motion artifact. Switching to <strong>Experimental v1.3.0-exp</strong> (Dev-designed only;{" "}
                <em>post-hoc exploratory on Holdout</em>) abstains when ECG falls below bilateral quality floor
                (Dev noisy sensitivity <code>91.50% &rarr; 99.35%</code>, Holdout exploratory <code>81.56% &rarr; 91.49%</code>).
              </p>
            </section>

            <section className="ch-panel">
              <h2 className="ch-panel-title">Model Rationale &amp; Warnings</h2>
              <ul className="ch-rationale-list">
                {modRationale.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
