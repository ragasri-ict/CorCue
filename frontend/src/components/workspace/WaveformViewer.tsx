import { useEffect, useState } from "react";
import type { CaseDetail, VerificationResponse, WaveformChannel } from "../../types/contract";
import { ChannelWaveformCanvas } from "./ChannelWaveformCanvas";
import { EvidenceComparisonCanvas } from "./EvidenceComparisonCanvas";

interface WaveformViewerProps {
  caseData: CaseDetail | null;
  activeResponse: VerificationResponse | null;
  loading: boolean;
}

type ViewMode = "strips" | "comparison";

function getChannelColor(ch: WaveformChannel, ecgIdx: number): string {
  if (ch.role === "PLETH") return "#7F56D9";
  if (ch.role === "ABP") return "#087F8C";
  if (ch.role === "RESP") return "#667085";
  return ecgIdx === 0 ? "#155EEF" : "#087F8C";
}

export function WaveformViewer({ caseData, activeResponse, loading }: WaveformViewerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("strips");
  const [viewStart, setViewStart] = useState<number>(270.0);
  const [viewEnd, setViewEnd] = useState<number>(300.0);
  const [hiddenChannels, setHiddenChannels] = useState<Record<string, boolean>>({});
  const [showMarkers, setShowMarkers] = useState<boolean>(true);
  const [showEc13Band, setShowEc13Band] = useState<boolean>(true);
  const [crosshairSec, setCrosshairSec] = useState<number | null>(null);

  useEffect(() => {
    if (!caseData) return;
    setViewStart(Math.max(caseData.window_start_sec, caseData.window_end_sec - 30));
    setViewEnd(caseData.window_end_sec);
    const defaults: Record<string, boolean> = {};
    for (const ch of caseData.channels) {
      if (ch.role === "RESP") defaults[ch.name] = true;
    }
    setHiddenChannels(defaults);
    setCrosshairSec(null);
  }, [caseData]);

  if (loading || !caseData) {
    return (
      <main className="pane-center" aria-label="Waveform viewer">
        <div className="loading-brand-box">
          <img src="/brand/corcue-monogram.png" alt="CorCue monogram" width={44} height={44} />
          <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--ws-text)" }}>
            {loading ? "Loading pre-alarm PhysioNet telemetry..." : "Select a recorded alarm episode"}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ws-text-secondary)" }}>
            CorCue &middot; Beyond the beep. &middot; 250 Hz synchronized multi-channel view
          </div>
        </div>
      </main>
    );
  }

  const minSec = caseData.window_start_sec;
  const maxSec = caseData.window_end_sec;
  const span = viewEnd - viewStart;

  const setPresetWindow = (sec: number) => {
    const s = Math.max(minSec, maxSec - sec);
    setViewStart(s);
    setViewEnd(maxSec);
  };

  const zoomBy = (factor: number) => {
    const center = crosshairSec ?? (viewStart + viewEnd) / 2;
    const nextSpan = Math.min(maxSec - minSec, Math.max(2.0, span * factor));
    let s = center - nextSpan / 2;
    let e = center + nextSpan / 2;
    if (s < minSec) {
      e += minSec - s;
      s = minSec;
    }
    if (e > maxSec) {
      s -= e - maxSec;
      e = maxSec;
    }
    setViewStart(Math.max(minSec, s));
    setViewEnd(Math.min(maxSec, e));
  };

  const resetView = () => {
    setViewStart(Math.max(minSec, maxSec - 30));
    setViewEnd(maxSec);
  };

  const toggleChannel = (name: string) => {
    setHiddenChannels((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  let ecgSeen = 0;
  const coloredChannels = caseData.channels.map((ch) => {
    const color = getChannelColor(ch, ecgSeen);
    if (ch.role === "ECG") ecgSeen += 1;
    return { ch, color };
  });

  const visibleChannels = coloredChannels.filter(({ ch }) => !hiddenChannels[ch.name]);

  const activePreset =
    Math.abs(viewEnd - maxSec) < 0.05
      ? Math.abs(span - 10) < 0.2
        ? 10
        : Math.abs(span - 30) < 0.2
          ? 30
          : Math.abs(span - 60) < 0.2
            ? 60
            : null
      : null;

  return (
    <main className="pane-center" aria-label="Synchronized multi-channel waveform viewer">
      <div className="waveform-case-header">
        <div className="case-title-block">
          <span className="case-id-large">{caseData.record_id}</span>
          <span className="case-alarm-tag">{caseData.alarm_type.replace(/_/g, " ")}</span>
          <span className="case-recorded-tag">
            {caseData.split === "locked_holdout_demo" || caseData.split.startsWith("demo_selected")
              ? "Locked Holdout Demo"
              : "Recorded Dev Replay"}{" "}
            &middot; {caseData.fs} Hz &middot; Alarm @ {caseData.alarm_trigger_sec.toFixed(1)}s
          </span>
        </div>

        <div className="crosshair-readout" aria-live="polite">
          <span>
            Cursor:{" "}
            <strong>
              {crosshairSec !== null ? `${crosshairSec.toFixed(2)}s` : `${viewStart.toFixed(1)}–${viewEnd.toFixed(1)}s`}
            </strong>
          </span>
          <span style={{ color: "var(--error-fg)", marginLeft: 8 }}>| Alarm 300.0s</span>
        </div>
      </div>

      <div className="waveform-toolbar">
        <div className="toolbar-group" role="group" aria-label="Viewer mode and window presets">
          <button
            type="button"
            className={`tool-btn ${viewMode === "strips" ? "active" : ""}`}
            onClick={() => setViewMode("strips")}
            aria-pressed={viewMode === "strips"}
          >
            Multisignal Strips
          </button>
          <button
            type="button"
            className={`tool-btn ${viewMode === "comparison" ? "active" : ""}`}
            onClick={() => setViewMode("comparison")}
            aria-pressed={viewMode === "comparison"}
          >
            Evidence Comparison
          </button>
          <span className="toolbar-divider" aria-hidden="true" />
          {[10, 30, 60].map((sec) => (
            <button
              key={sec}
              type="button"
              className={`tool-btn ${activePreset === sec ? "active" : ""}`}
              onClick={() => setPresetWindow(sec)}
            >
              {sec}s
            </button>
          ))}
          <button type="button" className="tool-btn" onClick={() => zoomBy(0.5)} title="Zoom in">
            + Zoom
          </button>
          <button type="button" className="tool-btn" onClick={() => zoomBy(1.8)} title="Zoom out">
            &minus; Out
          </button>
          <button type="button" className="tool-btn" onClick={resetView}>
            Reset
          </button>
        </div>

        <div className="toolbar-group" role="group" aria-label="Signal visibility and overlays">
          {viewMode === "strips" &&
            coloredChannels.map(({ ch, color }) => {
              const visible = !hiddenChannels[ch.name];
              return (
                <button
                  key={ch.name}
                  type="button"
                  className={`tool-btn ${visible ? "active" : ""}`}
                  onClick={() => toggleChannel(ch.name)}
                  aria-pressed={visible}
                >
                  <span className="ch-swatch" style={{ background: color }} />
                  {ch.name}
                </button>
              );
            })}
          <button
            type="button"
            className={`tool-btn ${showMarkers ? "active" : ""}`}
            onClick={() => setShowMarkers((v) => !v)}
            aria-pressed={showMarkers}
          >
            Beat/Pulse Markers
          </button>
          <button
            type="button"
            className={`tool-btn ${showEc13Band ? "active" : ""}`}
            onClick={() => setShowEc13Band((v) => !v)}
            aria-pressed={showEc13Band}
          >
            EC13 Onset [290–300s]
          </button>
        </div>
      </div>

      <div className="waveform-canvas-wrap" onDoubleClick={resetView}>
        {viewMode === "comparison" && activeResponse ? (
          <EvidenceComparisonCanvas
            caseData={caseData}
            response={activeResponse}
            viewStartSec={viewStart}
            viewEndSec={viewEnd}
            showMarkers={showMarkers}
            showEc13Band={showEc13Band}
            crosshairSec={crosshairSec}
            onCrosshairMove={setCrosshairSec}
            onZoomRange={(a, b) => {
              setViewStart(Math.max(minSec, a));
              setViewEnd(Math.min(maxSec, b));
            }}
          />
        ) : visibleChannels.length === 0 ? (
          <div style={{ margin: "auto", color: "var(--ws-text-muted)" }}>
            Enable at least one physiological signal channel above.
          </div>
        ) : (
          visibleChannels.map(({ ch, color }) => (
            <ChannelWaveformCanvas
              key={`${caseData.record_id}-${ch.name}`}
              channel={ch}
              color={color}
              fs={caseData.fs}
              dataStartSec={caseData.window_start_sec}
              viewStartSec={viewStart}
              viewEndSec={viewEnd}
              alarmTriggerSec={caseData.alarm_trigger_sec}
              ec13Window={caseData.ec13_onset_window_sec}
              showMarkers={showMarkers}
              showEc13Band={showEc13Band}
              crosshairSec={crosshairSec}
              onCrosshairMove={setCrosshairSec}
              onZoomRange={(a, b) => {
                setViewStart(Math.max(minSec, a));
                setViewEnd(Math.min(maxSec, b));
              }}
            />
          ))
        )}
      </div>

      <div className="pan-bar">
        <span>
          View: {viewStart.toFixed(1)}s &rarr; {viewEnd.toFixed(1)}s ({span.toFixed(1)}s span)
        </span>
        <input
          type="range"
          className="pan-slider"
          aria-label="Pan waveform window"
          min={minSec}
          max={Math.max(minSec, maxSec - span)}
          step={0.2}
          value={viewStart}
          disabled={span >= maxSec - minSec - 0.1}
          onChange={(e) => {
            const nextStart = parseFloat(e.target.value);
            setViewStart(nextStart);
            setViewEnd(Math.min(maxSec, nextStart + span));
          }}
        />
        <span>Drag trace to zoom &middot; Double-click to reset</span>
      </div>
    </main>
  );
}
