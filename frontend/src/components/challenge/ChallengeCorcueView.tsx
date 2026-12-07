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
  onContextChange?: (ctx: {
    recordId: string;
    alarmType: string;
    stage: number;
    liveMode: boolean;
  }) => void;
  onJumpToWorkspace: (recordId: string) => void;
  onJumpToEvidenceLab: () => void;
  onExportChallengePassport: (recordId: string, audit: ChallengeAuditMeta) => void;
}

const STATIC_DEMO_BUILD = import.meta.env.VITE_STATIC_DEMO === "true";

const RECORD_CHIPS: Array<{ id: string; tag: string; summary: string }> = [
  { id: "v579l", tag: "True VT", summary: "v579l · Coupled ECG 138 bpm & ABP 126 bpm" },
  { id: "v133l", tag: "ECG Noise", summary: "v133l · Clean Corroborating -> Discordant under 0.35 mV ECG noise" },
  { id: "b659l", tag: "Brady", summary: "b659l · Clean pulse masks noisy ECG" },
  { id: "v179l", tag: "False VT", summary: "v179l · Artifactual ECG contradicted by steady 79 bpm ABP/PLETH" },
  { id: "a161l", tag: "Asystole", summary: "a161l · Pause onset stress audit" },
  { id: "v221l", tag: "Clean Miss", summary: "v221l · Genuine VT below threshold (0.322 < 0.374)" },
];

const PERTURBATION_CHOICES: Array<{ mode: string; shortLabel: string; tag: string }> = [
  { mode: "clean", shortLabel: "Clean pre-alarm baseline ([0, 300]s)", tag: "Reference" },
  { mode: "all_pulsatile_removed", shortLabel: "Drop all pulsatile channels (ABP & PLETH lost)", tag: "Abstention Gate" },
  { mode: "ecg_gaussian_noise_30s", shortLabel: "Severe ECG noise (0.35 mV, [270–300]s)", tag: "Failure Boundary" },
  { mode: "pulsatile_flatline_onset_10s", shortLabel: "Pulsatile sensor detachment ([290–300]s flatline)", tag: "Abstention Gate" },
  { mode: "nan_burst_dropout_20pct_15s", shortLabel: "20% telemetry burst NaN dropout ([285–300]s)", tag: "Abstention Gate" },
  { mode: "ppg_removed", shortLabel: "Remove PPG (PLETH) channel only", tag: "Channel Dropout" },
  { mode: "abp_removed", shortLabel: "Remove ABP channel only", tag: "Channel Dropout" },
  { mode: "primary_ecg_lead_removed", shortLabel: "Lose primary ECG lead", tag: "Lead Loss" },
  { mode: "ecg_adc_clipping_15s", shortLabel: "ECG rail clipping (+/-0.30 mV, [285–300]s)", tag: "Saturation" },
];

function fmtPct(v: number | undefined): string {
  return v === undefined ? "—" : `${(v * 100).toFixed(1)}%`;
}

function fmtNum(v: number | null | undefined, digits = 3): string {
  return v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(digits);
}

function traceColor(name: string, modified = false): string {
  if (modified) {
    if (name === "ABP" || name === "PLETH") return "#97234B";
    return "#D97706";
  }
  if (name === "ABP") return "#087F8C";
  if (name === "PLETH") return "#8867A9";
  return "#155EEF";
}

function pickPrimaryRate(
  assessments: Array<{ channel_name: string; present?: boolean; sqi_10s: number | null; rate_10s_bpm: number | null }>,
  roles: string[]
): { channel: string; rate: number | null; sqi: number | null } {
  const matches = assessments.filter((a) => (a.present ?? true) && roles.includes(a.channel_name));
  const best = matches.sort((a, b) => {
    const sqiDiff = (b.sqi_10s ?? -1) - (a.sqi_10s ?? -1);
    if (Math.abs(sqiDiff) > 0.02) return sqiDiff;
    return roles.indexOf(a.channel_name) - roles.indexOf(b.channel_name);
  })[0];
  if (!best) return { channel: roles[0], rate: null, sqi: null };
  return { channel: best.channel_name, rate: best.rate_10s_bpm, sqi: best.sqi_10s };
}

function buildPlainInterpretation(
  status: string,
  ecgRate: number | null,
  pulsRate: number | null,
  pulsChannel: string,
  selectedMode: string,
  policyMode: string
): string {
  if (status.startsWith("Insufficient")) {
    if (policyMode === "experimental_bilateral_v1_3" && selectedMode === "ecg_gaussian_noise_30s") {
      return "Bilateral quality gate detected degraded ECG morphology and withheld automated classification for mandatory clinician review.";
    }
    return "Required signal quality criteria are unmet in the 10s onset window; CorCue abstains rather than issuing an unreliable score.";
  }
  if (status === "Corroborating evidence") {
    const ecgStr = ecgRate !== null ? `${ecgRate.toFixed(0)} bpm ECG` : "electrical ECG rhythm";
    const pulsStr = pulsRate !== null ? `${pulsRate.toFixed(0)} bpm ${pulsChannel}` : `${pulsChannel} perfusion`;
    return `Pre-alarm ${ecgStr} aligns with ${pulsStr}, supporting physiological corroboration while keeping the bedside alarm active.`;
  }
  return "Electrical rhythm observations diverge from mechanical perfusion rate or fail threshold criteria; manual waveform inspection is required.";
}

interface TopRfFeature {
  feature: string;
  gini_importance: number;
}

export function ChallengeCorcueView({
  labData,
  apiOnline,
  apiBaseUrl,
  onContextChange,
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
      title: "1. Real ICU recording",
      takeaway:
        "Genuine Ventricular Tachycardia (v579l): pre-alarm ECG (138 bpm) and arterial pressure (126 bpm) corroborate cleanly.",
      recordId: "v579l",
      mode: "clean",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 2,
      title: "2. Sensor dropout",
      takeaway:
        "With ABP and PPG removed, Frozen v1.2.0 safely abstains across 375/375 holdout episodes (0 false negatives).",
      recordId: "v579l",
      mode: "all_pulsatile_removed",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 3,
      title: "3. Severe ECG noise",
      takeaway:
        "Exposed vulnerability (v133l): intact pulse masks 0.35 mV ECG corruption; holdout sensitivity drops 97.16% -> 81.56% (26 misses).",
      recordId: "v133l",
      mode: "ecg_gaussian_noise_30s",
      policy: "frozen_v1_2_0" as const,
    },
    {
      step: 4,
      title: "4. Experimental mitigation",
      takeaway:
        "v1.3.0-exp bilateral ECG+pulse gate rescues noisy misses (Dev 13 -> 1, Holdout 26 -> 12) at 58.7% (220/375) abstention burden.",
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

  useEffect(() => {
    onContextChange?.({
      recordId: selectedRecordId,
      alarmType: activeCase ? activeCase.alarm_type.replace(/_/g, " ") : "Ventricular Tachycardia",
      stage: guidedStep,
      liveMode: isLiveActive,
    });
  }, [selectedRecordId, activeCase, guidedStep, isLiveActive, onContextChange]);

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

  const origChannels = isLiveActive ? liveResult.original.channels_30s : cleanStatic?.channels ?? [];
  const origAssessments = isLiveActive ? liveResult.original.response.channel_assessments : cleanStatic?.channel_assessments ?? [];

  const modStatus = isLiveActive
    ? liveResult.perturbed.response.status
    : policyMode === "experimental_bilateral_v1_3" && modStatic?.experimental_policy
      ? modStatic.experimental_policy.status
      : modStatic?.status ?? "Insufficient evidence — manual review";

  const modScore = isLiveActive
    ? liveResult.perturbed.response.corroboration_score
    : modStatic?.corroboration_score ?? null;

  const modChannels = isLiveActive ? liveResult.perturbed.channels_30s : modStatic?.channels ?? [];
  const modAssessments = isLiveActive ? liveResult.perturbed.response.channel_assessments : modStatic?.channel_assessments ?? [];

  const modRationale = isLiveActive
    ? liveResult.perturbed.response.rationale
    : policyMode === "experimental_bilateral_v1_3" && modStatic?.experimental_policy
      ? modStatic.experimental_policy.rationale
      : modStatic?.rationale ?? [];

  // Measured episode physiology (zero invented values)
  const ecgMeasMod = pickPrimaryRate(modAssessments, ["II", "V", "III", "aVR", "MCL1"]);
  const ecgMeasOrig = pickPrimaryRate(origAssessments, ["II", "V", "III", "aVR", "MCL1"]);
  const pulsMeasMod = pickPrimaryRate(modAssessments, ["ABP", "PLETH", "ART", "PPG"]);
  const pulsMeasOrig = pickPrimaryRate(origAssessments, ["ABP", "PLETH", "ART", "PPG"]);

  const displayEcg = ecgMeasMod.rate !== null ? ecgMeasMod : ecgMeasOrig;
  const displayPuls = selectedMode === "all_pulsatile_removed" ? pulsMeasMod : pulsMeasMod.rate !== null ? pulsMeasMod : pulsMeasOrig;
  const rateGapBpm =
    displayEcg.rate !== null && displayPuls.rate !== null ? Math.abs(displayEcg.rate - displayPuls.rate) : null;

  const plainSummary = buildPlainInterpretation(
    modStatus,
    displayEcg.rate,
    displayPuls.rate,
    displayPuls.channel,
    selectedMode,
    policyMode
  );

  const scenarios = labData?.signal_resilience?.scenarios ?? [];
  const safetyAudit = labData?.safety_failure_investigation ?? null;

  return (
    <div className="challenge-shell">
      {/* Compact Application-First 4-Stage Challenge Selector Bar */}
      <section className="guided-60s-band" aria-label="4-stage clinical validation challenge">
        <div className="guided-60s-head">
          <div className="guided-head-text">
            <span className="guided-stage-pill">Stage {guidedStep} of 4</span>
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
              {guidedStep < 4 ? "Next stage" : "Restart"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => activateGuidedStep(1)}>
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
                  <strong>{g.title}</strong>
                </div>
                <div className="gs-desc">{g.takeaway}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Physiological Measurements & Runtime Context Strip (Measured from Actual Data) */}
      <section className="clinic-vitals-strip" aria-label="Measured physiological summary and scenario controls">
        <div className="vitals-readout-group">
          <div className="vital-tile">
            <span className="vital-label">Recorded ECG rate ({displayEcg.channel})</span>
            <div className="vital-value-row">
              <strong className="vital-number" style={{ color: "var(--trace-ecg-1)" }}>
                {displayEcg.rate !== null ? displayEcg.rate.toFixed(0) : "—"}
              </strong>
              <span className="vital-unit">bpm</span>
              <span className="vital-sqi">SQI {fmtNum(displayEcg.sqi, 2)}</span>
            </div>
          </div>

          <div className="vital-tile">
            <span className="vital-label">Recorded pulse rate ({displayPuls.channel})</span>
            <div className="vital-value-row">
              <strong className="vital-number" style={{ color: "var(--clinical-teal)" }}>
                {displayPuls.rate !== null ? displayPuls.rate.toFixed(0) : "Lost"}
              </strong>
              {displayPuls.rate !== null && <span className="vital-unit">bpm</span>}
              <span className="vital-sqi">
                {displayPuls.sqi !== null ? `SQI ${fmtNum(displayPuls.sqi, 2)}` : "Unavailable"}
              </span>
            </div>
          </div>

          <div className="vital-tile">
            <span className="vital-label">Current evidence state</span>
            <div style={{ marginTop: 4 }}>
              <StatusBadge status={modStatus} />
            </div>
          </div>

          <div className="vital-tile">
            <span className="vital-label">RF score vs threshold (&tau; 0.374)</span>
            <div className="vital-value-row">
              <strong className="vital-number" style={{ fontSize: 24 }}>
                {fmtNum(modScore, 3)}
              </strong>
              <span className="vital-sqi">
                {modScore !== null
                  ? `(${modScore - 0.3736 >= 0 ? "+" : ""}${(modScore - 0.3736).toFixed(3)})`
                  : ""}
              </span>
            </div>
          </div>
        </div>

        <div className="vitals-controls-group">
          <div className="vitals-control-pair">
            <select
              className="ch-select-input"
              aria-label="Representative ICU episode"
              value={selectedRecordId}
              onChange={(e) => setSelectedRecordId(e.target.value)}
            >
              {RECORD_CHIPS.map((rc) => (
                <option key={rc.id} value={rc.id}>
                  {rc.id} · {rc.tag}
                </option>
              ))}
            </select>

            <select
              className="ch-select-input"
              aria-label="Sensor perturbation scenario"
              value={selectedMode}
              onChange={(e) => setSelectedMode(e.target.value)}
            >
              {PERTURBATION_CHOICES.map((p) => (
                <option key={p.mode} value={p.mode}>
                  {p.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="vitals-control-pair">
            <div className="ch-segmented" role="group" aria-label="Safety gate policy">
              <button
                type="button"
                className={`ch-seg-btn ${policyMode === "frozen_v1_2_0" ? "active" : ""}`}
                onClick={() => setPolicyMode("frozen_v1_2_0")}
              >
                Frozen v1.2.0
              </button>
              <button
                type="button"
                className={`ch-seg-btn ${policyMode === "experimental_bilateral_v1_3" ? "active exp" : ""}`}
                onClick={() => setPolicyMode("experimental_bilateral_v1_3")}
              >
                Exp v1.3.0-exp
              </button>
            </div>

            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 38 }}
              disabled={!canRunLive || liveLoading}
              onClick={handleRunLive}
            >
              {liveLoading
                ? "Calculating (300s)..."
                : canRunLive
                  ? "Run Live CPU (300s)"
                  : "Static Fallback Active"}
            </button>
          </div>

          {isLiveActive ? (
            <div className="prov-pill prov-live">
              Live CPU calculation on recorded data · {liveResult.runtime_ms.toFixed(1)} ms (75,000 samples/ch)
            </div>
          ) : (
            <div className="prov-pill prov-static">
              {STATIC_DEMO_BUILD || !apiOnline
                ? "Precomputed replay (Python runtime offline)"
                : "Precomputed replay active · Live CPU calculation ready"}
            </div>
          )}
          {liveError && <div className="ch-error-note">{liveError}</div>}
        </div>
      </section>

      {loadingCases || !activeCase ? (
        <div className="challenge-empty">
          <div className="loading-brand-box">
            <img src="/brand/corcue-monogram.png" alt="CorCue monogram" width={40} height={40} />
            <div style={{ fontWeight: 600, fontSize: 15, color: "var(--ws-text)" }}>
              Loading pre-alarm PhysioNet recordings...
            </div>
            <div style={{ fontSize: 13, color: "var(--ws-text-secondary)" }}>CorCue · Beyond the beep.</div>
          </div>
        </div>
      ) : (
        <>
          {/* Dominant Side-by-Side Waveform Workbench + Structured Evidence Interpretation Panel */}
          <div className="ch-workstation-grid">
            <main className="ch-waveform-stage">
              <div className="ch-compare-header">
                <div>
                  <h2 className="challenge-title" style={{ fontSize: 18 }}>
                    Pre-alarm telemetry comparison — {selectedRecordId}
                  </h2>
                  <span className="ch-compare-meta">
                    {activeCase.alarm_type.replace(/_/g, " ")} · Window [270, 300.0]s @ {activeCase.fs} Hz · Audit label:{" "}
                    {activeCase.historical_label === 1 ? "Genuine arrhythmia" : "False monitor alarm"}
                  </span>
                </div>
                <div className="ch-header-right-actions">
                  <span className="ch-cursor-readout">
                    {cursorSec !== null ? `Cursor: ${cursorSec.toFixed(2)}s` : "Hover trace to align beats"}
                  </span>
                  <button
                    type="button"
                    className="tool-btn"
                    onClick={() => onJumpToWorkspace(selectedRecordId)}
                  >
                    Open full 60s
                  </button>
                </div>
              </div>

              <div className="ch-wave-grid">
                <div className="ch-wave-col">
                  <div className="ch-col-head">
                    <div className="ch-col-title-wrap">
                      <span className="ch-col-kicker">Original clean recording</span>
                      <StatusBadge status={origStatus} />
                    </div>
                    <div className="mono ch-score-chip">RF {fmtNum(origScore, 3)}</div>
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
                        Under test ({PERTURBATION_CHOICES.find((p) => p.mode === selectedMode)?.tag ?? selectedMode})
                      </span>
                      <StatusBadge status={modStatus} />
                    </div>
                    <div className="mono ch-score-chip">RF {fmtNum(modScore, 3)}</div>
                  </div>
                  {modChannels.length === 0 ? (
                    <div className="ch-channel-absent">
                      All active waveform channels unavailable under stress condition.
                    </div>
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

            {/* Right Structured Clinical Interpretation Panel */}
            <aside className="challenge-audit" aria-label="Evidence interpretation panel">
              <section className="ch-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <h2 className="ch-panel-title" style={{ margin: 0 }}>Evidence interpretation</h2>
                  <button
                    type="button"
                    className="tool-btn"
                    onClick={() =>
                      onExportChallengePassport(selectedRecordId, {
                        title: PERTURBATION_CHOICES.find((p) => p.mode === selectedMode)?.shortLabel ?? selectedMode,
                        mode: selectedMode,
                        seed: 1337,
                        policyMode,
                        origStatus,
                        modStatus,
                        origScore,
                        modScore,
                      })
                    }
                  >
                    Audit Passport
                  </button>
                </div>

                <p className="ch-plain-interpretation">{plainSummary}</p>

                <div className="ch-delta-box">
                  <div className="ch-delta-cell">
                    <span className="ch-delta-label">Original verdict</span>
                    <div className="ch-delta-val">{origStatus}</div>
                  </div>
                  <div className="ch-delta-cell">
                    <span className="ch-delta-label">
                      Modified ({policyMode === "frozen_v1_2_0" ? "Frozen" : "Exp v1.3"})
                    </span>
                    <div className="ch-delta-val">{modStatus}</div>
                  </div>
                </div>

                <div className="ch-metrics-diff">
                  <div className="ch-diff-row">
                    <span>Cross-signal alignment (10s)</span>
                    <span className="mono">
                      {rateGapBpm !== null ? `${rateGapBpm.toFixed(1)} bpm diff` : "Unavailable"}
                    </span>
                  </div>
                  <div className="ch-diff-row">
                    <span>Signal quality (ECG / Pulse SQI)</span>
                    <span className="mono">
                      {fmtNum(modStatic?.best_ecg_sqi_10s, 2)} / {fmtNum(modStatic?.best_pulsatile_sqi_10s, 2)}
                    </span>
                  </div>
                  <div className="ch-diff-row">
                    <span>RF operating score</span>
                    <span className="mono">
                      {fmtNum(origScore, 3)} &rarr; {fmtNum(modScore, 3)} (&tau; 0.374)
                    </span>
                  </div>
                </div>

                <div className="ch-limitation-note">
                  Uncalibrated Random Forest operating score only — never clinical confidence, diagnosis, or permission
                  to silence or ignore an alarm.
                </div>
              </section>

              <section className="ch-panel ch-panel-warning">
                <h2 className="ch-panel-title" style={{ color: "var(--state-discordant-fg)" }}>
                  Documented failure &amp; mitigation (verified cohorts)
                </h2>

                {/* Compact Signature Research Visualization */}
                <svg
                  viewBox="0 0 380 166"
                  style={{ width: "100%", height: "auto", background: "#FFFFFF", border: "1px solid var(--ws-border)", borderRadius: 8, marginBottom: 10 }}
                  role="img"
                  aria-label="Holdout sensitivity collapse under 0.35 mV ECG noise and experimental bilateral mitigation"
                >
                  <text x="10" y="16" fontSize="11.5" fontWeight="600" fill="#142B3C">
                    True-Alarm Sensitivity &amp; Missed Alarms (FN)
                  </text>

                  {/* Row 1: Holdout Clean */}
                  <text x="10" y="34" fontSize="11" fontWeight="500" fill="#142B3C">
                    Holdout Clean (Frozen v1.2.0, n=375)
                  </text>
                  <rect x="10" y="39" width="224" height="10" rx="3" fill="#EEF2F6" />
                  <rect x="10" y="39" width="218" height="10" rx="3" fill="#087F8C" />
                  <text x="242" y="48" fontSize="11" fontWeight="600" fill="#176B67">
                    97.16% (4/141 FN)
                  </text>

                  {/* Row 2: Holdout 0.35 mV ECG Noise */}
                  <text x="10" y="64" fontSize="11" fontWeight="600" fill="#97234B">
                    Holdout 0.35 mV ECG Noise (-15.60 pp)
                  </text>
                  <rect x="10" y="69" width="224" height="10" rx="3" fill="#EEF2F6" />
                  <rect x="10" y="69" width="183" height="10" rx="3" fill="#97234B" />
                  <text x="242" y="78" fontSize="11" fontWeight="600" fill="#97234B">
                    81.56% (26/141 FN)
                  </text>

                  {/* Cohort Separation Boundary */}
                  <line x1="10" y1="89" x2="370" y2="89" stroke="#CBD5E1" strokeDasharray="3 3" />
                  <text x="10" y="102" fontSize="10.5" fontWeight="600" fill="#64748B">
                    Experimental Bilateral Gate (v1.3.0-exp) — Non-Frozen
                  </text>

                  {/* Row 3: Dev Noise Mitigation */}
                  <text x="10" y="118" fontSize="11" fill="#142B3C">
                    Dev (*s) Noise: FN 13 &rarr; 1 (62.1% abst.)
                  </text>
                  <rect x="10" y="122" width="224" height="8" rx="3" fill="#EEF2F6" />
                  <rect x="10" y="122" width="222" height="8" rx="3" fill="#155EEF" />
                  <text x="242" y="130" fontSize="11" fontWeight="600" fill="#142B3C">
                    99.35% (1/153 FN)
                  </text>

                  {/* Row 4: Post-Hoc Exploratory Holdout */}
                  <text x="10" y="147" fontSize="11" fill="#475569">
                    Holdout Exp. (*l): FN 26 &rarr; 12 (58.7%)
                  </text>
                  <rect x="10" y="151" width="224" height="8" rx="3" fill="#EEF2F6" />
                  <rect x="10" y="151" width="205" height="8" rx="3" fill="#64748B" />
                  <text x="242" y="159" fontSize="11" fontWeight="600" fill="#475569">
                    91.49% (Spec 29.5%)
                  </text>
                </svg>

                <p className="ch-explain">
                  <strong>Policy Mechanism &amp; Clinical Meaning:</strong> Frozen <code>v1.2.0</code> checks only
                  pulsatile loss (<code>usable_puls_10 == 0</code>). Under <code>0.35 mV</code> ECG noise (median ECG
                  SQI {safetyAudit ? safetyAudit.holdout_noisy_ecg_failure_mechanism.noisy_holdout_fn_median_ecg_sqi_10s.toFixed(3) : "0.337"}),
                  intact pulse masks degraded ECG across <strong>26/26</strong> noisy false negatives. A false negative means
                  secondary evidence failed to corroborate a genuine arrhythmia—explaining why bedside alarms must never
                  be dismissed.
                </p>
                <p className="ch-explain" style={{ marginBottom: 0 }}>
                  <strong>Clean Holdout Outcome Counts (n=375):</strong> <code>137/141</code> true corroborated/abstained
                  (<code>4</code> FN), <code>118/234</code> false flagged discordant (<code>50.43%</code> spec),{" "}
                  <code>12/375</code> insufficient-evidence abstentions (counted positive so alarms remain active).{" "}
                  <button
                    type="button"
                    className="inline-link-btn"
                    onClick={onJumpToEvidenceLab}
                  >
                    Open full cohort audit &rarr;
                  </button>
                </p>
              </section>

              {/* Expandable Raw Engineering Metrics & Audit Rationale */}
              <details className="ch-panel ch-details">
                <summary className="ch-details-summary">Raw channel metrics, RF importances &amp; rationale</summary>
                <div style={{ marginTop: 12 }}>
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
                              {fmtNum(oa.sqi_10s, 2)} ·{" "}
                              {oa.rate_10s_bpm !== null ? `${oa.rate_10s_bpm.toFixed(0)} bpm` : "—"}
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

                  <h3 className="ch-subhead">Decision rationale</h3>
                  <ul className="ch-rationale-list">
                    {modRationale.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>

                  {topFeatures.length > 0 && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--ws-border)" }}>
                      <div className="ch-subhead" style={{ marginTop: 0 }}>
                        Top Random Forest split importances (non-causal)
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
                </div>
              </details>
            </aside>
          </div>

          {/* Expandable Cohort Stress Matrix (Below Fold, Collapsed By Default to Prioritize Live Workspace) */}
          <details className="ch-panel ch-details">
            <summary className="ch-details-summary">
              Cohort holdout stress matrix (n = 375 episodes, Frozen v1.2.0 — click to expand)
            </summary>
            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table className="ch-table">
                <thead>
                  <tr>
                    <th>Perturbation scenario</th>
                    <th className="num">Sensitivity</th>
                    <th className="num">Specificity</th>
                    <th className="num">Missed true (of 141)</th>
                    <th className="num">Abstained</th>
                    <th className="num">Verdicts flipped</th>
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
