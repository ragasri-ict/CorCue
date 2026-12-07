import { useEffect, useRef, useState } from "react";
import { ResilienceSignalCanvas } from "../evidence/ResilienceSignalCanvas";
import { StatusBadge } from "../ui/StatusBadge";
import type { ChallengeAuditMeta } from "../workspace/EvidencePassportModal";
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
  onExportChallengePassport: (recordId: string, audit: ChallengeAuditMeta) => void;
}

const STATIC_DEMO_BUILD = import.meta.env.VITE_STATIC_DEMO === "true";

const RECORD_CHIPS: Array<{ id: string; tag: string; summary: string }> = [
  { id: "v579l", tag: "True VT", summary: "v579l · Coupled ECG 138 bpm & ABP 126 bpm (RF 0.835)" },
  { id: "v133l", tag: "ECG-Noise Failure", summary: "v133l · Clean Corroborating -> Frozen Discordant under 0.35 mV noise" },
  { id: "b659l", tag: "Brady Failure", summary: "b659l · Clean pulse masks ruined ECG under 0.35 mV noise" },
  { id: "v179l", tag: "False VT", summary: "v179l · Noisy ECG contradicted by calm 79 bpm ABP/PLETH" },
  { id: "a161l", tag: "Asystole", summary: "a161l · Cross-channel pause vs onset perturbation audit" },
  { id: "v221l", tag: "Clean FN Audit", summary: "v221l · Genuine clean VT missed below threshold (0.322 < 0.374)" },
];

const PERTURBATION_CHOICES: Array<{ mode: string; shortLabel: string; tag: string }> = [
  { mode: "clean", shortLabel: "Clean Pre-Alarm Baseline ([0, 300]s)", tag: "Reference" },
  { mode: "all_pulsatile_removed", shortLabel: "Drop All Pulsatile Channels (ABP & PLETH Lost)", tag: "Abstention Gate" },
  { mode: "ecg_gaussian_noise_30s", shortLabel: "Severe ECG Noise (0.35 mV, [270–300]s)", tag: "Failure Boundary" },
  { mode: "pulsatile_flatline_onset_10s", shortLabel: "Pulsatile Sensor Detachment ([290–300]s Flatline)", tag: "Abstention Gate" },
  { mode: "nan_burst_dropout_20pct_15s", shortLabel: "20% Telemetry Burst NaN Dropout ([285–300]s)", tag: "Abstention Gate" },
  { mode: "ppg_removed", shortLabel: "Remove PPG (PLETH) Channel Only", tag: "Channel Dropout" },
  { mode: "abp_removed", shortLabel: "Remove ABP Channel Only", tag: "Channel Dropout" },
  { mode: "primary_ecg_lead_removed", shortLabel: "Lose Primary ECG Lead", tag: "Lead Loss" },
  { mode: "ecg_adc_clipping_15s", shortLabel: "ECG Rail Clipping (+/-0.30 mV, [285–300]s)", tag: "Saturation" },
];

const CAPABILITY_PILLARS = [
  {
    title: "Multi-signal corroboration",
    detail: "Pairs electrical ECG leads with mechanical ABP and PPG rhythms.",
  },
  {
    title: "Safety-aware abstention",
    detail: "Flags insufficient signal quality instead of guessing blindly.",
  },
  {
    title: "Explainable evidence",
    detail: "Shows synchronized beats, SQI scores, and per-channel rates.",
  },
  {
    title: "Reproducible research",
    detail: "Locked protocols, external US hospital transfer, and open failure bounds.",
  },
];

function fmtPct(v: number | undefined): string {
  return v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;
}

function fmtNum(v: number | null | undefined, digits = 3): string {
  return v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(digits);
}

function traceColor(name: string, modified = false): string {
  if (modified) {
    if (name === "ABP" || name === "PLETH") return "#B42318";
    return "#D97706";
  }
  if (name === "ABP") return "#087F8C";
  if (name === "PLETH") return "#7F56D9";
  return "#155EEF";
}

interface TopRfFeature {
  feature: string;
  gini_importance: number;
}

export function ChallengeCorcueView({
  labData,
  apiOnline,
  apiBaseUrl,
  onJumpToWorkspace,
  onJumpToEvidenceLab,
  onExportChallengePassport,
}: ChallengeCorcueViewProps) {
  const [cases, setCases] = useState<Record<string, ResilienceShowcaseCase> | null>(null);
  const [topFeatures, setTopFeatures] = useState<TopRfFeature[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [selectedRecordId, setSelectedRecordId] = useState<string>("v579l");
  const [selectedMode, setSelectedMode] = useState<string>("clean");
  const [policyMode, setPolicyMode] = useState<"frozen_v1_2_0" | "experimental_bilateral_v1_3">("frozen_v1_2_0");
  const [guidedStep, setGuidedStep] = useState<number>(1);
  const [cursorSec, setCursorSec] = useState<number | null>(null);

  const [liveResult, setLiveResult] = useState<ChallengeCorcueLiveResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqKeyRef = useRef<string>("");
  const tourRef = useRef<HTMLElement | null>(null);

  const GUIDED_STEPS = [
    {
      step: 1,
      shortTitle: "Real ICU Recording",
      title: "1. Real ICU Recording",
      takeaway:
        "True VT (v579l): 138 bpm ECG and 126 bpm arterial pulse align across modalities -> Corroborating evidence (RF score 0.835).",
      recordId: "v579l",
      mode: "clean",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 2,
      shortTitle: "Sensor Dropout",
      title: "2. Sensor Dropout",
      takeaway:
        "When ABP and PLETH drop out completely, Frozen v1.2.0 abstains cleanly across 375/375 holdout episodes with 0 false negatives.",
      recordId: "v579l",
      mode: "all_pulsatile_removed",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 3,
      shortTitle: "Severe ECG Noise",
      title: "3. Model Failure (0.35 mV ECG Noise)",
      takeaway:
        "Clean pulse (SQI 0.94) masks corrupted ECG on v133l: holdout sensitivity falls from 97.16% to 81.56% (26 missed true events).",
      recordId: "v133l",
      mode: "ecg_gaussian_noise_30s",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 4,
      shortTitle: "Experimental Mitigation",
      title: "4. Experimental Mitigation & Cost",
      takeaway:
        "Bilateral v1.3.0-exp gate rescues missed true events (Dev 13 -> 1; exploratory Holdout 26 -> 12) at 58.7% abstention rate.",
      recordId: "v133l",
      mode: "ecg_gaussian_noise_30s",
      policy: "experimental_bilateral_v1_3" as const,
    },
  ];

  const activateGuidedStep = (stepNumber: number) => {
    const target = GUIDED_STEPS.find((s) => s.step === stepNumber) ?? GUIDED_STEPS[0];
    setGuidedStep(target.step);
    setSelectedRecordId(target.recordId);
    setSelectedMode(target.mode);
    setPolicyMode(target.policy);
  };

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

    fetch("/data/statistical_supplement.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s?.global_rf_feature_importances?.top_15) {
          setTopFeatures(s.global_rf_feature_importances.top_15.slice(0, 6));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    reqKeyRef.current = `${selectedRecordId}:${selectedMode}:${policyMode}`;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setLiveLoading(false);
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
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const reqKey = `${selectedRecordId}:${selectedMode}:${policyMode}`;
    reqKeyRef.current = reqKey;

    setLiveLoading(true);
    setLiveError(null);
    try {
      const resp = await fetch(`${apiBaseUrl}/api/v1/challenge-corcue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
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
      if (controller.signal.aborted || reqKeyRef.current !== reqKey) return;
      setLiveResult(data);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (reqKeyRef.current !== reqKey) return;
      setLiveError(
        e instanceof Error
          ? `${e.message} — displaying labelled static precomputed fallback.`
          : "Live Challenge CorCue inference failed — displaying static precomputed fallback."
      );
    } finally {
      if (reqKeyRef.current === reqKey) {
        setLiveLoading(false);
      }
    }
  };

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
      {/* Compact High-Trust Clinical Hero */}
      <header className="ch-hero-card">
        <div className="ch-hero-top">
          <div className="ch-hero-main">
            <div className="ch-hero-eyebrow">
              Secondary Evidence Verification · Pre-Alarm [0–300s] @ 250 Hz · Holdout (n = 375)
            </div>
            <h1 className="challenge-title">Beyond the alarm. Understand the evidence.</h1>
            <p className="challenge-lead">
              CorCue cross-verifies critical ICU monitor alarms using pre-alarm electrical ECG and mechanical pulse
              waveforms, helping clinicians distinguish likely artifact from physiologically corroborated events without
              ever suppressing an alarm.
            </p>
            <div className="ch-hero-cta-bar">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  activateGuidedStep(1);
                  tourRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                Start 60-Second Demo
              </button>
              <button type="button" className="btn-secondary" onClick={onJumpToEvidenceLab}>
                Explore Research Evidence
              </button>
              <button type="button" className="btn-secondary" onClick={() => onJumpToWorkspace(selectedRecordId)}>
                Open Full Recording ({selectedRecordId})
              </button>
            </div>
          </div>

          <div className="ch-hero-aside">
            <div className="ch-runtime-panel">
              <div className="ch-runtime-label">Inference Mode</div>
              {isLiveActive ? (
                <div className="prov-pill prov-live">
                  Live CPU Runtime · {liveResult.runtime_ms.toFixed(1)} ms (75,000 samples/ch)
                </div>
              ) : (
                <div className="prov-pill prov-static">
                  {STATIC_DEMO_BUILD || !apiOnline
                    ? "Precomputed Replay (Python Engine Offline)"
                    : "Precomputed Replay Ready · Live CPU Available"}
                </div>
              )}
              <div className="ch-runtime-metrics">
                <div>
                  <span>Holdout Sensitivity</span>
                  <strong>97.2%</strong>
                </div>
                <div>
                  <span>Holdout Specificity</span>
                  <strong>50.4%</strong>
                </div>
                <div>
                  <span>VTaC External (n=482)</span>
                  <strong>96.7%</strong>
                </div>
              </div>
              <div className="ch-runtime-btns">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!canRunLive || liveLoading}
                  onClick={handleRunLive}
                >
                  {liveLoading
                    ? "Running 300s CPU Inference..."
                    : canRunLive
                      ? "Run Live Runtime CPU Inference (300s)"
                      : "Static Fallback Active"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!activeCase}
                  onClick={() => {
                    if (!activeCase) return;
                    onExportChallengePassport(selectedRecordId, {
                      title: PERTURBATION_CHOICES.find((p) => p.mode === selectedMode)?.shortLabel ?? selectedMode,
                      mode: selectedMode,
                      seed: 1337,
                      policyMode,
                      origStatus,
                      modStatus,
                      origScore,
                      modScore,
                    });
                  }}
                >
                  Export Audit Passport
                </button>
              </div>
              {liveError && <div className="ch-error-note">{liveError}</div>}
            </div>
          </div>
        </div>

        {/* 4 Concise Differentiation Pillars */}
        <div className="ch-pillars-grid">
          {CAPABILITY_PILLARS.map((pillar) => (
            <div key={pillar.title} className="ch-pillar-card">
              <div className="ch-pillar-title">{pillar.title}</div>
              <div className="ch-pillar-desc">{pillar.detail}</div>
            </div>
          ))}
        </div>
      </header>

      {/* Clean 4-Stage Guided Proof Walkthrough */}
      <section ref={tourRef} className="guided-60s-band" aria-label="4-stage guided demonstration">
        <div className="guided-60s-head">
          <div className="guided-head-text">
            <span className="guided-stage-pill">Stage {guidedStep} of 4</span>
            <strong>{GUIDED_STEPS[guidedStep - 1]?.shortTitle}</strong>
            <span className="guided-60s-sub">{GUIDED_STEPS[guidedStep - 1]?.takeaway}</span>
          </div>
          <div className="guided-nav-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={guidedStep <= 1}
              onClick={() => activateGuidedStep(Math.max(1, guidedStep - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn-primary guided-next-btn"
              onClick={() => activateGuidedStep(guidedStep < 4 ? guidedStep + 1 : 1)}
            >
              {guidedStep < 4 ? "Next" : "Restart"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => activateGuidedStep(1)}>
              Restart Tour
            </button>
          </div>
        </div>

        <div className="guided-60s-grid">
          {GUIDED_STEPS.map((g) => {
            const active =
              guidedStep === g.step &&
              selectedRecordId === g.recordId &&
              selectedMode === g.mode &&
              policyMode === g.policy;
            return (
              <button
                key={g.step}
                type="button"
                className={`guided-step-card ${active ? "active" : ""} ${g.step === 3 ? "gs-warn" : ""} ${g.step === 4 ? "gs-exp" : ""}`}
                onClick={() => activateGuidedStep(g.step)}
              >
                <div className="gs-top">
                  <strong>{g.title}</strong>
                </div>
                <div className="gs-desc">{g.takeaway}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Scenario & Stress Controls */}
      <section className="ch-control-bar" aria-label="Episode, signal perturbation, and policy controls">
        <div className="ch-control-group">
          <span className="ch-control-label">Representative ICU Recording</span>
          <div className="ch-chip-strip">
            {RECORD_CHIPS.map((rc) => (
              <button
                key={rc.id}
                type="button"
                title={rc.summary}
                className={`ch-record-pill ${selectedRecordId === rc.id ? "active" : ""}`}
                onClick={() => setSelectedRecordId(rc.id)}
              >
                <strong className="mono">{rc.id}</strong>
                <span>{rc.tag}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ch-control-row-split">
          <label className="ch-field">
            <span className="ch-control-label">Signal Stress Condition</span>
            <select
              className="ch-select-input"
              aria-label="Sensor perturbation scenario"
              value={selectedMode}
              onChange={(e) => setSelectedMode(e.target.value)}
            >
              {PERTURBATION_CHOICES.map((p) => (
                <option key={p.mode} value={p.mode}>
                  {p.shortLabel} ({p.tag})
                </option>
              ))}
            </select>
          </label>

          <div className="ch-field">
            <span className="ch-control-label">Safety Gate Policy</span>
            <div className="ch-segmented">
              <button
                type="button"
                className={`ch-seg-btn ${policyMode === "frozen_v1_2_0" ? "active" : ""}`}
                onClick={() => setPolicyMode("frozen_v1_2_0")}
              >
                Frozen v1.2.0 (Pulse-Gated)
              </button>
              <button
                type="button"
                className={`ch-seg-btn ${policyMode === "experimental_bilateral_v1_3" ? "active exp" : ""}`}
                onClick={() => setPolicyMode("experimental_bilateral_v1_3")}
              >
                Experimental v1.3.0-exp (Bilateral Gate)
              </button>
            </div>
          </div>
        </div>
      </section>

      {loadingCases || !activeCase ? (
        <div className="challenge-empty">
          <div className="loading-brand-box">
            <img src="/brand/corcue-monogram.png" alt="CorCue monogram" width={40} height={40} />
            <div style={{ fontWeight: 600, fontSize: 15, color: "var(--ws-text)" }}>
              Loading pre-alarm ICU recordings...
            </div>
            <div style={{ fontSize: 13, color: "var(--ws-text-secondary)" }}>CorCue · Beyond the beep.</div>
          </div>
        </div>
      ) : (
        <>
          {/* Main Side-by-Side White Waveform Workstation */}
          <div className="ch-workstation-grid">
            <main className="ch-waveform-stage">
              <div className="ch-compare-header">
                <div>
                  <strong>Synchronized Pre-Alarm Telemetry — {selectedRecordId}</strong>
                  <span className="ch-compare-meta">
                    {activeCase.alarm_type.replace(/_/g, " ")} · [270–300s] @ {activeCase.fs} Hz · Reference Label:{" "}
                    {activeCase.historical_label === 1 ? "Genuine Arrhythmia" : "False Monitor Alarm"}
                  </span>
                </div>
                <div className="ch-cursor-readout">
                  {cursorSec !== null ? `Cursor: ${cursorSec.toFixed(2)}s` : "Hover chart to align waveforms"}
                </div>
              </div>

              <div className="ch-wave-grid">
                <div className="ch-wave-col">
                  <div className="ch-col-head">
                    <div className="ch-col-title-wrap">
                      <span className="ch-col-kicker">ORIGINAL CLEAN RECORDING</span>
                      <StatusBadge status={origStatus} />
                    </div>
                    <div className="mono ch-score-chip">RF {fmtNum(origScore, 3)} / 0.374</div>
                  </div>
                  {origChannels.map((ch) => (
                    <div key={`orig-${ch.name}`} className="ch-strip-wrap">
                      <ResilienceSignalCanvas
                        label={`${ch.name} (Original)`}
                        samples={ch.samples}
                        color={traceColor(ch.name, false)}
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

                <div className="ch-wave-col ch-wave-col-mod">
                  <div className="ch-col-head">
                    <div className="ch-col-title-wrap">
                      <span className="ch-col-kicker">
                        UNDER TEST ({PERTURBATION_CHOICES.find((p) => p.mode === selectedMode)?.tag.toUpperCase()})
                      </span>
                      <StatusBadge status={modStatus} />
                    </div>
                    <div className="mono ch-score-chip">RF {fmtNum(modScore, 3)} / 0.374</div>
                  </div>
                  {modChannels.length === 0 ? (
                    <div className="ch-channel-absent">All active waveform channels unavailable under stress test.</div>
                  ) : (
                    modChannels.map((ch) => (
                      <div key={`mod-${ch.name}`} className="ch-strip-wrap">
                        <ResilienceSignalCanvas
                          label={`${ch.name} (Modified)`}
                          samples={ch.samples}
                          color={traceColor(ch.name, true)}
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
            </main>

            {/* Right Clinical Verdict & Reliability Trade-off Panel */}
            <aside className="challenge-audit">
              <section className="ch-panel">
                <h2 className="ch-panel-title">Evidence Shift Comparison</h2>
                <div className="ch-delta-box">
                  <div className="ch-delta-cell">
                    <span className="ch-delta-label">Original Verdict</span>
                    <div className="ch-delta-val">{origStatus}</div>
                  </div>
                  <div className="ch-delta-cell">
                    <span className="ch-delta-label">
                      Under Stress ({policyMode === "frozen_v1_2_0" ? "Frozen" : "Exp v1.3"})
                    </span>
                    <div className="ch-delta-val">{modStatus}</div>
                  </div>
                </div>

                <div className="ch-metrics-diff">
                  <div className="ch-diff-row">
                    <span>Random Forest Score</span>
                    <span className="mono">
                      {fmtNum(origScore, 3)} &rarr; {fmtNum(modScore, 3)} (&tau; 0.374)
                    </span>
                  </div>
                  <div className="ch-diff-row">
                    <span>Threshold Margin</span>
                    <span className="mono">
                      {modScore !== null ? `${modScore - 0.3736 >= 0 ? "+" : ""}${(modScore - 0.3736).toFixed(3)}` : "—"}
                    </span>
                  </div>
                  <div className="ch-diff-row">
                    <span>Best ECG Quality (10s SQI)</span>
                    <span className="mono">
                      {fmtNum(cleanStatic?.best_ecg_sqi_10s, 2)} &rarr; {fmtNum(modStatic?.best_ecg_sqi_10s, 2)}
                    </span>
                  </div>
                  <div className="ch-diff-row">
                    <span>Best Pulse Quality (10s SQI)</span>
                    <span className="mono">
                      {fmtNum(cleanStatic?.best_pulsatile_sqi_10s, 2)} &rarr; {fmtNum(modStatic?.best_pulsatile_sqi_10s, 2)}
                    </span>
                  </div>
                </div>

                <h3 className="ch-subhead">Per-Channel Quality &amp; Heart Rate</h3>
                <table className="ch-mini-table">
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th className="num">Original SQI / HR</th>
                      <th className="num">Modified SQI / HR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {origAssessments.map((oa) => {
                      const ma = modAssessments.find((x) => x.channel_name === oa.channel_name);
                      return (
                        <tr key={oa.channel_name}>
                          <td className="mono">{oa.channel_name}</td>
                          <td className="num mono">
                            {fmtNum(oa.sqi_10s, 2)} · {oa.rate_10s_bpm !== null ? `${oa.rate_10s_bpm.toFixed(0)} bpm` : "—"}
                          </td>
                          <td className="num mono">
                            {ma
                              ? `${fmtNum(ma.sqi_10s, 2)} · ${ma.rate_10s_bpm !== null ? `${ma.rate_10s_bpm.toFixed(0)} bpm` : "Dropped"}`
                              : "Dropped"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              <section className="ch-panel ch-panel-warning">
                <h2 className="ch-panel-title" style={{ color: "var(--state-insuff-fg)" }}>
                  Known Failure Boundary &amp; Mitigation Trade-Off
                </h2>
                <p className="ch-explain">
                  <strong>Why Frozen v1.2.0 Can Miss Severe ECG Noise:</strong> Abstention rules gate only on pulsatile
                  signal loss (<code>usable_puls_10 == 0</code>). Under <code>0.35 mV</code> ECG noise (median ECG SQI{" "}
                  {safetyAudit
                    ? safetyAudit.holdout_noisy_ecg_failure_mechanism.noisy_holdout_fn_median_ecg_sqi_10s.toFixed(3)
                    : "0.286"}
                  ), intact pulse suppresses abstention across{" "}
                  <strong>
                    {safetyAudit
                      ? `${safetyAudit.holdout_noisy_ecg_failure_mechanism.fns_with_clean_pulsatile_masking_ecg}/${safetyAudit.holdout_noisy_ecg_failure_mechanism.total_noisy_holdout_fns}`
                      : "26/26"}
                  </strong>{" "}
                  noisy false negatives.
                </p>
                <p className="ch-explain" style={{ marginBottom: 0 }}>
                  <strong>Experimental v1.3.0-exp Gate:</strong> Adds bilateral ECG quality checks to rescue noisy misses
                  (Dev <code>13 &rarr; 1</code>, exploratory Holdout <code>26 &rarr; 12</code>) at a{" "}
                  <code>58.7%</code> (<code>220/375</code>) manual-review abstention rate.
                </p>
              </section>

              <details className="ch-panel ch-details">
                <summary className="ch-details-summary">Model Rationale, Top Features &amp; Reports</summary>
                <ul className="ch-rationale-list" style={{ marginTop: 10 }}>
                  {modRationale.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                {topFeatures.length > 0 && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--ws-border)" }}>
                    <div className="ch-subhead" style={{ marginTop: 0 }}>
                      Global Random Forest Importances (Non-Causal)
                    </div>
                    <div className="ch-metrics-diff">
                      {topFeatures.map((tf) => (
                        <div key={tf.feature} className="ch-diff-row">
                          <span className="mono">{tf.feature}</span>
                          <span className="mono">{(tf.gini_importance * 100).toFixed(1)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a
                    href="/data/SCIENTIFIC_INTEGRITY_REPORT.md"
                    download="CORCUE_SCIENTIFIC_INTEGRITY_REPORT.md"
                    className="btn-secondary"
                    style={{ textDecoration: "none", fontSize: 13 }}
                  >
                    Integrity Report (.md)
                  </a>
                  <a
                    href="/data/statistical_supplement.json"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary"
                    style={{ textDecoration: "none", fontSize: 13 }}
                  >
                    Statistical Supplement (.json)
                  </a>
                </div>
              </details>
            </aside>
          </div>

          {/* Cohort Stress Test Table (Progressive Disclosure Details on Mobile/Compact, Always Clean) */}
          <details className="ch-panel ch-details" open>
            <summary className="ch-details-summary">
              Cohort-Wide Holdout Reliability Matrix (n = 375 episodes, Frozen v1.2.0 — click any row to inspect)
            </summary>
            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table className="ch-table">
                <thead>
                  <tr>
                    <th>Perturbation Scenario</th>
                    <th className="num">Sensitivity</th>
                    <th className="num">Specificity</th>
                    <th className="num">Missed True (of 141)</th>
                    <th className="num">Abstained</th>
                    <th className="num">Verdicts Flipped</th>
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
                        <td className="num">
                          {s.abstentions} ({fmtPct(s.abstention_rate)})
                        </td>
                        <td className="num">{s.decisions_changed_vs_clean}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
