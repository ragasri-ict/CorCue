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
  { mode: "ecg_gaussian_noise_30s", shortLabel: "Severe ECG Noise (0.35 mV, [270-300]s)", tag: "Failure Boundary" },
  { mode: "pulsatile_flatline_onset_10s", shortLabel: "Pulsatile Sensor Detachment ([290-300]s Flatline)", tag: "Abstention Gate" },
  { mode: "nan_burst_dropout_20pct_15s", shortLabel: "20% Telemetry Burst NaN Dropout ([285-300]s)", tag: "Abstention Gate" },
  { mode: "ppg_removed", shortLabel: "Remove PPG (PLETH) Channel Only", tag: "Channel Dropout" },
  { mode: "abp_removed", shortLabel: "Remove ABP Channel Only", tag: "Channel Dropout" },
  { mode: "primary_ecg_lead_removed", shortLabel: "Lose Primary ECG Lead", tag: "Lead Loss" },
  { mode: "ecg_adc_clipping_15s", shortLabel: "ECG Rail Clipping (+/-0.30 mV, [285-300]s)", tag: "Saturation" },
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
      title: "1. Coupled VT Baseline",
      takeaway: "Real v579l: 138 bpm ECG + 126 bpm ABP corroborate -> Corroborating evidence (RF 0.835).",
      recordId: "v579l",
      mode: "clean",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 2,
      timing: "15–30s",
      title: "2. Pulse Sensor Dropout",
      takeaway: "Drop ABP/PLETH -> frozen gate safely abstains across 100% (375/375, 0 FNs).",
      recordId: "v579l",
      mode: "all_pulsatile_removed",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 3,
      timing: "30–45s",
      title: "3. Model Failure (0.35 mV ECG Noise)",
      takeaway: "Clean pulse (SQI 0.94) masks ruined ECG on v133l -> Holdout sens drops 97.16% -> 81.56% (26 FNs).",
      recordId: "v133l",
      mode: "ecg_gaussian_noise_30s",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 4,
      timing: "45–60s",
      title: "4. Mitigation & Abstention Burden",
      takeaway: "v1.3.0-exp bilateral gate rescues FNs (Dev 13->1, exp. Holdout 26->12) at 220/375 (58.7%) abstention cost.",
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
      {/* Compact Hero Orientation Band */}
      <header className="ch-hero-card">
        <div className="ch-hero-main">
          <div className="ch-hero-eyebrow">
            FLAGSHIP VERIFICATION LAB &middot; PRE-ALARM <code>[0, 300.0)s @ 250 Hz</code> &middot; HOLDOUT (<code>n=375</code>)
          </div>
          <h1 className="challenge-title">Verify ICU Arrhythmia Alarms Beyond Single-Lead ECG</h1>
          <p className="challenge-lead">
            ICU false-alarm rates exceed 72%, yet suppressing bedside alerts risks fatal harm. CorCue pairs pre-alarm{" "}
            <strong>ECG leads</strong> with mechanical perfusion (<strong>ABP / PLETH</strong>) via quality-gated{" "}
            <code>74</code>-feature RF (<code>97.16%</code> sens / <code>50.43%</code> spec; <code>τ=0.3736</code>)—then
            exposes where clean pulse masks degraded ECG (<code>81.56%</code> sens, <code>26</code> FNs).
          </p>
        </div>

        <div className="ch-hero-actions">
          {isLiveActive ? (
            <div className="prov-pill prov-live">
              LIVE RUNTIME CPU INFERENCE · {liveResult.runtime_ms.toFixed(1)} ms · 75,000 samples/ch
            </div>
          ) : (
            <div className="prov-pill prov-static">
              {STATIC_DEMO_BUILD || !apiOnline
                ? "STATIC PRECOMPUTED FALLBACK (RUNTIME ENGINE OFFLINE)"
                : "PRECOMPUTED REPLAY · READY FOR 300s LIVE CPU EXECUTION"}
            </div>
          )}

          <div className="ch-cta-row">
            <button
              type="button"
              className="btn-primary"
              disabled={!canRunLive || liveLoading}
              onClick={handleRunLive}
            >
              {liveLoading
                ? "Running 300s Inference..."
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
              Export Passport
            </button>
            <button type="button" className="btn-secondary" onClick={() => onJumpToWorkspace(selectedRecordId)}>
              Open {selectedRecordId} Full 60s &rarr;
            </button>
            <button type="button" className="btn-secondary" onClick={onJumpToEvidenceLab}>
              Evidence Lab (VTaC &amp; Stats) &rarr;
            </button>
          </div>
          {liveError && <div className="ch-error-note">{liveError}</div>}
        </div>
      </header>

      {/* Flagship 4-Step Guided Interactive Tour */}
      <section className="guided-60s-band" aria-label="60-second judge guided walkthrough">
        <div className="guided-60s-head">
          <div>
            <strong>Interactive 60-Second Proof Tour</strong>
            <span className="guided-60s-sub">
              {" "}
              &mdash; Step {guidedStep} of 4: {GUIDED_STEPS[guidedStep - 1]?.takeaway}
            </span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ padding: "5px 12px", fontSize: 12 }}
              onClick={() => activateGuidedStep(guidedStep < 4 ? guidedStep + 1 : 1)}
            >
              {guidedStep < 4 ? `Next Step (${guidedStep + 1}/4) \u2192` : "Restart 60s Tour (1/4) \u21ba"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={() => activateGuidedStep(1)}
            >
              Reset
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
                  <span className="gs-time mono">{g.timing}</span>
                  <strong>{g.title}</strong>
                </div>
                <div className="gs-desc">{g.takeaway}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Direct Experiment Controls Bar (Maximizes Width for Waveforms Below) */}
      <section className="ch-control-bar" aria-label="Episode, signal perturbation, and policy controls">
        <div className="ch-control-group">
          <span className="ch-control-label">Episode</span>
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
            <span className="ch-control-label">Sensor Corruption / Stress Condition</span>
            <select
              className="ch-select-input"
              aria-label="Sensor perturbation scenario"
              value={selectedMode}
              onChange={(e) => setSelectedMode(e.target.value)}
            >
              {PERTURBATION_CHOICES.map((p) => (
                <option key={p.mode} value={p.mode}>
                  [{p.tag}] {p.shortLabel}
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
                Exp v1.3.0-exp (Bilateral Gate)
              </button>
            </div>
          </div>
        </div>
      </section>

      {loadingCases || !activeCase ? (
        <div className="challenge-empty">
          <div className="loading-brand-box">
            <img src="/brand/corcue-monogram.png" alt="CorCue monogram" width={40} height={40} />
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--ws-text)" }}>
              Loading Challenge CorCue pre-alarm episodes...
            </div>
            <div style={{ fontSize: 12, color: "var(--ws-text-secondary)" }}>CorCue &middot; Beyond the beep.</div>
          </div>
        </div>
      ) : (
        <>
          {/* 2-Zone Clinical Workstation Grid: Waveform Centerpiece + Decision Audit */}
          <div className="ch-workstation-grid">
            {/* LEFT / MAIN WAVEFORM CENTERPIECE */}
            <main className="ch-waveform-stage">
              <div className="ch-compare-header">
                <div>
                  <strong>Synchronized Pre-Alarm Telemetry &mdash; {selectedRecordId}</strong>{" "}
                  <span className="mono" style={{ color: "var(--ws-text-secondary)", fontSize: 11.5 }}>
                    {activeCase.alarm_type.replace(/_/g, " ")} &middot; [270, 300.0]s @ {activeCase.fs} Hz &middot; Expert Truth:{" "}
                    {activeCase.historical_label === 1 ? "GENUINE ALARM" : "FALSE ALARM"}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: "var(--teal-700)", fontWeight: 600 }}>
                  {cursorSec !== null ? `Synchronized Cursor: ${cursorSec.toFixed(2)}s` : "Hover trace to align beats"}
                </div>
              </div>

              <div className="ch-wave-grid">
                <div className="ch-wave-col">
                  <div className="ch-col-head">
                    <div>
                      <span className="ch-col-kicker">ORIGINAL CLEAN BASELINE</span>
                      <StatusBadge status={origStatus} />
                    </div>
                    <div className="mono ch-score-chip">RF {fmtNum(origScore, 3)} / 0.374</div>
                  </div>
                  {origChannels.map((ch) => (
                    <div key={`orig-${ch.name}`} className="ch-strip-wrap">
                      <ResilienceSignalCanvas
                        label={`${ch.name} (Original)`}
                        samples={ch.samples}
                        color={ch.name === "ABP" ? "#fb7185" : ch.name === "PLETH" ? "#38bdf8" : "#2ee59d"}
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
                    <div>
                      <span className="ch-col-kicker">
                        PERTURBED ({PERTURBATION_CHOICES.find((p) => p.mode === selectedMode)?.tag.toUpperCase()})
                      </span>
                      <StatusBadge status={modStatus} />
                    </div>
                    <div className="mono ch-score-chip">RF {fmtNum(modScore, 3)} / 0.374</div>
                  </div>
                  {modChannels.length === 0 ? (
                    <div className="ch-channel-absent">All active waveform channels dropped under perturbation.</div>
                  ) : (
                    modChannels.map((ch) => (
                      <div key={`mod-${ch.name}`} className="ch-strip-wrap">
                        <ResilienceSignalCanvas
                          label={`${ch.name} (Perturbed)`}
                          samples={ch.samples}
                          color={ch.name === "ABP" || ch.name === "PLETH" ? "#fb7185" : "#fbbf24"}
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

            {/* RIGHT DECISION, FAILURE & TRADE-OFF AUDIT RAIL */}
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
                      Perturbed ({policyMode === "frozen_v1_2_0" ? "Frozen" : "Exp v1.3"})
                    </span>
                    <div className="ch-delta-val">{modStatus}</div>
                  </div>
                </div>

                <div className="ch-metrics-diff">
                  <div className="ch-diff-row">
                    <span>Uncalibrated RF Score</span>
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

                <h3 className="ch-subhead">Per-Channel SQI &amp; Heart Rate</h3>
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
                            {fmtNum(oa.sqi_10s, 2)} &middot; {oa.rate_10s_bpm !== null ? `${oa.rate_10s_bpm.toFixed(0)}` : "—"}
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
                <h2 className="ch-panel-title" style={{ color: "#92400e" }}>
                  Safety Failure &amp; Abstention Trade-Off
                </h2>
                <p className="ch-explain">
                  <strong>Why Frozen v1.2.0 Fails:</strong> Every abstention rule in <code>corcue/policy.py</code> gates on{" "}
                  <code>usable_puls_10 == 0</code>. Under <code>0.35 mV</code> ECG noise (median ECG SQI{" "}
                  {safetyAudit
                    ? safetyAudit.holdout_noisy_ecg_failure_mechanism.noisy_holdout_fn_median_ecg_sqi_10s.toFixed(3)
                    : "0.286"}
                  ), intact pulse suppresses abstention across{" "}
                  <strong>
                    {safetyAudit
                      ? `${safetyAudit.holdout_noisy_ecg_failure_mechanism.fns_with_clean_pulsatile_masking_ecg}/${safetyAudit.holdout_noisy_ecg_failure_mechanism.total_noisy_holdout_fns}`
                      : "26/26"}
                  </strong>{" "}
                  noisy FNs.
                </p>
                <p className="ch-explain" style={{ marginBottom: 0 }}>
                  <strong>Experimental v1.3.0-exp:</strong> Dev-designed bilateral gate rescues noisy FNs (Dev{" "}
                  <code>13 &rarr; 1</code>, <em>exploratory Holdout</em> <code>26 &rarr; 12</code>) at a major abstention
                  burden (<code>233/375</code> [<code>62.1%</code>] Dev; <code>220/375</code> [<code>58.7%</code>] Holdout)
                  and lower clean specificity (<code>50.4% &rarr; 41.0%</code>).
                </p>
              </section>

              <details className="ch-panel ch-details">
                <summary className="ch-details-summary">Model Rationale, Top RF Features &amp; Reports</summary>
                <ul className="ch-rationale-list" style={{ marginTop: 8 }}>
                  {modRationale.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                {topFeatures.length > 0 && (
                  <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--ws-border)" }}>
                    <div className="ch-subhead" style={{ marginTop: 0 }}>
                      Global RF Gini Split Importances (Non-Causal)
                    </div>
                    <div className="ch-metrics-diff">
                      {topFeatures.map((tf) => (
                        <div key={tf.feature} className="ch-diff-row" style={{ fontSize: 11.5 }}>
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
                    className="btn-secondary"
                    style={{ textDecoration: "none", fontSize: 11.5, padding: "4px 9px" }}
                  >
                    Download Integrity Report (.md)
                  </a>
                  <a
                    href="/data/statistical_supplement.json"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary"
                    style={{ textDecoration: "none", fontSize: 11.5, padding: "4px 9px" }}
                  >
                    Statistical Supplement (.json)
                  </a>
                </div>
              </details>
            </aside>
          </div>

          {/* Below-the-Fold Full Cohort Stress Table */}
          <section className="ch-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <h2 className="ch-panel-title" style={{ marginBottom: 0 }}>
                Cohort-Wide Holdout Reliability Matrix (n = 375 *l, Frozen v1.2.0 &mdash; Click Any Row to Test Above)
              </h2>
              <span className="mono" style={{ fontSize: 11.5, color: "var(--ws-text-secondary)" }}>
                Precomputed on locked WFDB pre-alarm slices &middot; seed 1337
              </span>
            </div>
            <div style={{ overflowX: "auto" }}>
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
          </section>
        </>
      )}
    </div>
  );
}
