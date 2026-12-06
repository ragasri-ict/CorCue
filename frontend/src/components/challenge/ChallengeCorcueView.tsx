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

  const GUIDED_STEPS = [
    {
      step: 1,
      timing: "0–15s",
      title: "1. Real ICU Recording (v579l)",
      takeaway: "Genuine VT: ECG 138 bpm + ABP 126 bpm align -> Corroborating evidence (RF 0.835).",
      recordId: "v579l",
      mode: "clean",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 2,
      timing: "15–30s",
      title: "2. Sensor Corruption (Pulse Lost)",
      takeaway: "Remove ABP/PLETH -> frozen gate safely abstains across 100% (375/375, 0 FNs).",
      recordId: "v579l",
      mode: "all_pulsatile_removed",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 3,
      timing: "30–45s",
      title: "3. Model Failure (0.35 mV ECG Noise)",
      takeaway: "Clean pulse (SQI ~0.99) masks ruined ECG on v133l -> frozen sensitivity drops 97.16% -> 81.56% (26 FNs).",
      recordId: "v133l",
      mode: "ecg_gaussian_noise_30s",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 4,
      timing: "45–60s",
      title: "4. Experimental Mitigation (v1.3.0-exp)",
      takeaway: "Bilateral ECG+pulse gate rescues noisy Dev FNs (13 -> 1) & post-hoc Holdout (26 -> 12), but abstains on 220/375 (58.7%).",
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

  // Clear stale live runtime payload & abort in-flight request whenever controls change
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
            <strong>Problem &amp; Safety Rule:</strong> Secondary ICU alarm verification that <strong>never suppresses or overrides</strong>{" "}
            bedside alarms. <strong>Inputs &amp; Pipeline:</strong> Strictly pre-alarm <code>[0, 300.0)s @ 250 Hz</code> multi-signal{" "}
            <code>ECG + ABP/PLETH</code> waveforms &rarr; SQI gate + 74 cross-channel features + frozen 250-tree RF (<code>&tau;=0.3736</code>).{" "}
            <strong>Held-out (*l, n=375):</strong> <code>97.16%</code> sens / <code>50.43%</code> spec (<code>4</code> FNs, AUROC <code>0.9260</code>).{" "}
            <strong>Failure &amp; Trade-off:</strong> Severe <code>0.35 mV</code> ECG noise collapses sensitivity to <code>81.56%</code> (<code>26/26</code>{" "}
            clean-pulse-masked FNs); Dev mitigation <code>v1.3.0-exp</code> rescues noisy FNs (<code>26 &rarr; 12</code> exploratory) while increasing{" "}
            manual-review abstention to <code>220/375 (58.7%)</code>.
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
                ? "PRECOMPUTED EXPERIMENTAL ARTIFACT (STATIC FALLBACK — RUNTIME UNAVAILABLE)"
                : "PRECOMPUTED PREVIEW · CLICK RUN LIVE CPU INFERENCE FOR 300s RUNTIME EXECUTION"}
            </div>
          )}
          <div className="challenge-nav-links">
            <button
              type="button"
              className="btn-primary"
              disabled={!canRunLive || liveLoading}
              onClick={handleRunLive}
            >
              {liveLoading
                ? "Running 300s..."
                : canRunLive
                  ? "Run Live Runtime CPU Inference (300s)"
                  : "Static Fallback Active"}
            </button>
            <button type="button" className="btn-control" onClick={() => onJumpToWorkspace(selectedRecordId)}>
              Inspect {selectedRecordId} Full 60s &rarr;
            </button>
            <button
              type="button"
              className="btn-control"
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
              Export Passport
            </button>
            <button type="button" className="btn-control" onClick={() => activateGuidedStep(1)} title="Reset Challenge Tour to Step 1 clean baseline">
              Reset
            </button>
            <button type="button" className="btn-control" onClick={onJumpToEvidenceLab}>
              Evidence Lab: Stats, VTaC (n=482) &amp; Repro &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* Flagship 60-Second Guided Experience */}
      <section className="guided-60s-band" aria-label="60-second judge guided walkthrough">
        <div className="guided-60s-head">
          <div>
            <strong>60-Second Flagship Challenge Tour</strong>
            <span className="guided-60s-sub">
              {" "}
              &mdash; {GUIDED_STEPS[guidedStep - 1]?.takeaway}
            </span>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: "5px 12px", fontSize: 12 }}
            onClick={() => activateGuidedStep(guidedStep < 4 ? guidedStep + 1 : 1)}
          >
            {guidedStep < 4 ? `Next Step (${guidedStep + 1}/4) \u2192` : "Restart 60s Tour (1/4) \u21ba"}
          </button>
        </div>
        <div className="guided-60s-grid">
          {GUIDED_STEPS.map((g) => {
            const active = guidedStep === g.step && selectedRecordId === g.recordId && selectedMode === g.mode && policyMode === g.policy;
            return (
              <button
                key={g.step}
                type="button"
                className={`guided-step-card ${active ? "active" : ""} ${g.step === 3 ? "gs-warn" : ""} ${g.step === 4 ? "gs-exp" : ""}`}
                onClick={() => activateGuidedStep(g.step)}
              >
                <div className="gs-top">
                  <span className="gs-time mono">{g.timing}</span>
                  <strong>{g.title}</strong>
                </div>
                <div className="gs-desc">{g.takeaway}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Deep-Dive Reference Strip */}
      <div className="narrative-strip" role="navigation" aria-label="Research reference shortcuts">
        <button type="button" className="narrative-step" onClick={() => { setSelectedRecordId("v179l"); setSelectedMode("clean"); setPolicyMode("frozen_v1_2_0"); }}>
          <span className="ns-num">Alt</span> False VT Conflicting Pulse (v179l)
        </button>
        <button type="button" className="narrative-step" onClick={() => { setSelectedRecordId("b659l"); setSelectedMode("ecg_gaussian_noise_30s"); setPolicyMode("frozen_v1_2_0"); }}>
          <span className="ns-num">Alt</span> Bradycardia Noise Masking (b659l)
        </button>
        <button type="button" className="narrative-step" onClick={() => { setSelectedRecordId("v221l"); setSelectedMode("clean"); setPolicyMode("frozen_v1_2_0"); }}>
          <span className="ns-num">FN</span> Borderline Clean Holdout FN (v221l)
        </button>
        <button type="button" className="narrative-step" onClick={onJumpToEvidenceLab}>
          <span className="ns-num">VTaC</span> External US Cohort (n=482) &amp; Clean Repro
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
                  <span>Perturbation &amp; Repro Seed</span>
                  <span className="mono">{selectedMode} &middot; seed 1337</span>
                </div>
                <div className="ch-diff-row">
                  <span>RF Operating Score (unc.)</span>
                  <span className="mono">
                    {fmtNum(origScore, 3)} &rarr; {fmtNum(modScore, 3)} (tau 0.374)
                  </span>
                </div>
                <div className="ch-diff-row">
                  <span>Threshold Margin (Perturbed)</span>
                  <span className="mono">
                    {modScore !== null ? `${modScore - 0.3736 >= 0 ? "+" : ""}${(modScore - 0.3736).toFixed(3)}` : "—"}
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
                <strong>Clinical Reason &amp; Mitigation Trade-off:</strong> Pulsatile waves never rule out compensated VT,
                2:1 pulse deficit, or motion artifact. Switching to <strong>Experimental v1.3.0-exp</strong> (Dev-designed only;{" "}
                <em>post-hoc exploratory on Holdout</em>) abstains when ECG falls below a bilateral quality floor:
                Dev noisy sensitivity <code>91.50% &rarr; 99.35%</code> (FNs <code>13 &rarr; 1</code>) at <code>233/375 (62.1%)</code>{" "}
                abstentions; exploratory Holdout <code>81.56% &rarr; 91.49%</code> (FNs <code>26 &rarr; 12</code>) at{" "}
                <code>220/375 (58.7%)</code> abstentions and lower clean specificity (<code>50.43% &rarr; 41.03%</code>).
              </p>
            </section>

            <section className="ch-panel">
              <h2 className="ch-panel-title">Model Rationale &amp; Warnings</h2>
              <ul className="ch-rationale-list">
                {modRationale.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              {topFeatures.length > 0 && (
                <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--ws-border)" }}>
                  <div className="ch-subhead" style={{ marginTop: 0 }}>
                    Frozen RF Global Split Importances (Gini &mdash; Not Causal)
                  </div>
                  <div className="ch-metrics-diff">
                    {topFeatures.map((tf) => (
                      <div key={tf.feature} className="ch-diff-row" style={{ fontSize: 11 }}>
                        <span className="mono">{tf.feature}</span>
                        <span className="mono">{(tf.gini_importance * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                <a
                  href="/data/SCIENTIFIC_INTEGRITY_REPORT.md"
                  download="CORCUE_SCIENTIFIC_INTEGRITY_REPORT.md"
                  className="btn-control"
                  style={{ textDecoration: "none", fontSize: 11 }}
                >
                  Download Research Report (.md)
                </a>
                <a
                  href="/data/statistical_supplement.json"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-control"
                  style={{ textDecoration: "none", fontSize: 11 }}
                >
                  Statistical Supplement (.json)
                </a>
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
