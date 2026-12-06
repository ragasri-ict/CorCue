import { useEffect, useRef, useState } from "react";
import type { CaseDetail, VerificationResponse, WaveformChannel } from "../../types/contract";

interface EvidenceComparisonCanvasProps {
  caseData: CaseDetail;
  response: VerificationResponse;
  viewStartSec: number;
  viewEndSec: number;
  showMarkers: boolean;
  showEc13Band: boolean;
  crosshairSec: number | null;
  onCrosshairMove: (sec: number | null) => void;
  onZoomRange: (startSec: number, endSec: number) => void;
}

function normalizeSlice(samples: Array<number | null>, iStart: number, iEnd: number): Array<number | null> {
  const vals: number[] = [];
  for (let i = iStart; i <= iEnd; i += 1) {
    const v = samples[i];
    if (v !== null && Number.isFinite(v)) vals.push(v);
  }
  if (vals.length < 4) return samples.slice(iStart, iEnd + 1).map(() => null);
  vals.sort((a, b) => a - b);
  const p02 = vals[Math.floor(vals.length * 0.02)];
  const p98 = vals[Math.floor(vals.length * 0.98)];
  const span = p98 - p02;
  if (span < 1e-6) return samples.slice(iStart, iEnd + 1).map(() => 0.5);
  const out: Array<number | null> = [];
  for (let i = iStart; i <= iEnd; i += 1) {
    const v = samples[i];
    out.push(v === null || !Number.isFinite(v) ? null : Math.min(1.15, Math.max(-0.15, (v - p02) / span)));
  }
  return out;
}

function channelUsable(ch: WaveformChannel | undefined, iStart: number, iEnd: number): boolean {
  if (!ch) return false;
  let finite = 0;
  const total = Math.max(1, iEnd - iStart + 1);
  for (let i = iStart; i <= iEnd; i += 1) {
    const v = ch.samples[i];
    if (v !== null && Number.isFinite(v)) finite += 1;
  }
  return finite / total >= 0.5;
}

export function EvidenceComparisonCanvas({
  caseData,
  response,
  viewStartSec,
  viewEndSec,
  showMarkers,
  showEc13Band,
  crosshairSec,
  onCrosshairMove,
  onZoomRange,
}: EvidenceComparisonCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 680, h: 280 });
  const [dragStartSec, setDragStartSec] = useState<number | null>(null);
  const [dragCurrentSec, setDragCurrentSec] = useState<number | null>(null);

  const ecgChannels = caseData.channels.filter((c) => c.role === "ECG");
  const pulsChannels = caseData.channels.filter((c) => c.role === "ABP" || c.role === "PLETH");

  const [selectedEcgName, setSelectedEcgName] = useState<string>("");
  const [selectedPulsName, setSelectedPulsName] = useState<string>("");

  useEffect(() => {
    // Select highest-SQI ECG lead & best pulsatile channel by default for this case
    const ecgBest = response.channel_assessments
      .filter((a) => ecgChannels.some((c) => c.name === a.channel_name))
      .sort((a, b) => (b.sqi_10s ?? -1) - (a.sqi_10s ?? -1))[0];
    setSelectedEcgName(ecgBest?.channel_name ?? ecgChannels[0]?.name ?? "");

    const bestSrc = response.physiological_evidence.best_pulsatile_source;
    setSelectedPulsName(
      (bestSrc && pulsChannels.some((c) => c.name === bestSrc) ? bestSrc : pulsChannels[0]?.name) ?? ""
    );
  }, [caseData.record_id, response]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          w: Math.max(160, Math.floor(entry.contentRect.width)),
          h: Math.max(220, Math.floor(entry.contentRect.height)),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ecgCh = ecgChannels.find((c) => c.name === selectedEcgName) ?? ecgChannels[0];
  const pulsCh = pulsChannels.find((c) => c.name === selectedPulsName) ?? pulsChannels[0];

  const fs = caseData.fs;
  const dataStartSec = caseData.window_start_sec;
  const iStart = Math.max(0, Math.floor((viewStartSec - dataStartSec) * fs));
  const iEnd = Math.min((ecgCh?.samples.length ?? 1) - 1, Math.ceil((viewEndSec - dataStartSec) * fs));

  const ecgOk = channelUsable(ecgCh, iStart, iEnd);
  const pulsOk = channelUsable(pulsCh, iStart, iEnd);

  // Use the ACTUAL selected ECG lead & ACTUAL selected pulsatile channel measurements
  const ecgAssess = response.channel_assessments.find((a) => a.channel_name === ecgCh?.name);
  const pulsAssess = response.channel_assessments.find((a) => a.channel_name === pulsCh?.name);

  const ecgRate10 = ecgAssess?.rate_10s_bpm ?? null;
  const ecgSqi10 = ecgAssess?.sqi_10s ?? null;
  const pulsRate10 = pulsAssess?.rate_10s_bpm ?? null;
  const pulsSqi10 = pulsAssess?.sqi_10s ?? null;
  const pulsUsable = Boolean(pulsAssess?.present && (pulsSqi10 ?? 0) >= 0.4 && (pulsAssess?.flatline_frac_10s ?? 1) < 0.5);

  let couplingStatus = "Unavailable — missing or unusable pulsatile signal";
  let couplingClass = "insufficient";
  if (pulsUsable && ecgRate10 !== null && pulsRate10 !== null && (ecgSqi10 ?? 0) >= 0.35) {
    const diff = Math.abs(ecgRate10 - pulsRate10);
    if (diff <= 12) {
      couplingStatus = `Rate Agreement (${diff.toFixed(1)} bpm diff)`;
      couplingClass = "corroborating";
    } else {
      couplingStatus = `Rate Disagreement (${diff.toFixed(1)} bpm diff) — does not prove artifact`;
      couplingClass = "discordant";
    }
  } else if (pulsUsable && pulsRate10 !== null) {
    couplingStatus = "Pulsatile rate present; selected ECG rate indeterminate";
    couplingClass = "insufficient";
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ecgCh) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.w * dpr);
    canvas.height = Math.floor(size.h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = size.w;
    const H = size.h;
    const spanSec = Math.max(viewEndSec - viewStartSec, 0.1);
    const secToX = (s: number) => ((s - viewStartSec) / spanSec) * W;

    ctx.fillStyle = "#0b1626";
    ctx.fillRect(0, 0, W, H);

    const ecgTop = 24;
    const ecgBot = Math.floor(H * 0.48);
    const pulsTop = Math.floor(H * 0.54);
    const pulsBot = H - 20;

    if (showEc13Band) {
      const x0 = Math.max(0, secToX(caseData.ec13_onset_window_sec[0]));
      const x1 = Math.min(W, secToX(caseData.ec13_onset_window_sec[1]));
      if (x1 > x0) {
        ctx.fillStyle = "rgba(245, 158, 11, 0.08)";
        ctx.fillRect(x0, 0, x1 - x0, H);
        ctx.fillStyle = "rgba(245, 158, 11, 0.78)";
        ctx.font = "500 10px 'IBM Plex Mono', monospace";
        if (x1 - x0 > 95) {
          ctx.fillText("EC13 ONSET [290–300s]", x0 + 6, 13);
        }
      }
    }

    const majorStep = spanSec <= 15 ? 1.0 : 5.0;
    const minorStep = spanSec <= 15 ? 0.2 : 1.0;
    for (let t = Math.ceil(viewStartSec / minorStep) * minorStep; t <= viewEndSec; t += minorStep) {
      const x = secToX(t);
      const isMajor = Math.abs(t / majorStep - Math.round(t / majorStep)) < 1e-4;
      ctx.strokeStyle = isMajor ? "rgba(148, 163, 184, 0.16)" : "rgba(148, 163, 184, 0.05)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    ctx.strokeStyle = "#1e2836";
    ctx.beginPath();
    ctx.moveTo(0, Math.floor(H * 0.505));
    ctx.lineTo(W, Math.floor(H * 0.505));
    ctx.stroke();

    const drawNormalized = (
      ch: WaveformChannel | undefined,
      y0: number,
      y1: number,
      strokeColor: string,
      label: string
    ) => {
      ctx.fillStyle = strokeColor;
      ctx.font = "600 11px 'IBM Plex Mono', monospace";
      ctx.fillText(label, 10, y0 - 7);

      if (!ch || !channelUsable(ch, iStart, iEnd)) {
        ctx.fillStyle = "rgba(239, 68, 68, 0.10)";
        ctx.fillRect(0, y0, W, y1 - y0);
        ctx.fillStyle = "rgba(248, 113, 113, 0.9)";
        ctx.font = "600 11px 'IBM Plex Mono', monospace";
        ctx.fillText(
          ch ? `${ch.name}: DISCONNECTED / UNUSABLE (NaN)` : "PULSATILE CHANNEL NOT RECORDED",
          14,
          (y0 + y1) / 2 + 4
        );
        return;
      }

      const norm = normalizeSlice(ch.samples, iStart, iEnd);
      const valToY = (v: number) => y1 - v * (y1 - y0);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let inPath = false;
      for (let k = 0; k < norm.length; k += 1) {
        const v = norm[k];
        const x = secToX(dataStartSec + (iStart + k) / fs);
        if (v === null) {
          if (inPath) {
            ctx.stroke();
            ctx.beginPath();
            inPath = false;
          }
        } else {
          const y = valToY(v);
          if (!inPath) {
            ctx.moveTo(x, y);
            inPath = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
      }
      if (inPath) ctx.stroke();

      if (showMarkers && ch.markers_sec.length > 0) {
        ctx.strokeStyle = strokeColor;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 1.1;
        for (const mSec of ch.markers_sec) {
          if (mSec < viewStartSec || mSec > viewEndSec) continue;
          const mx = secToX(mSec);
          ctx.beginPath();
          ctx.moveTo(mx, y0);
          ctx.lineTo(mx, y0 + 8);
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
      }
    };

    drawNormalized(ecgCh, ecgTop, ecgBot, "#2ee59d", `Electrical · ECG ${ecgCh.name} (${ecgCh.unit}) · p02–p98 normalized`);
    drawNormalized(
      pulsCh,
      pulsTop,
      pulsBot,
      pulsCh?.role === "ABP" ? "#f87171" : "#38bdf8",
      pulsCh ? `Mechanical · ${pulsCh.name} (${pulsCh.unit}) · p02–p98 normalized` : "Mechanical · Unavailable"
    );

    if (caseData.alarm_trigger_sec >= viewStartSec - 0.2 && caseData.alarm_trigger_sec <= viewEndSec + 0.2) {
      const ax = Math.min(W - 1, Math.max(1, secToX(caseData.alarm_trigger_sec)));
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax, H);
      ctx.stroke();
      ctx.fillStyle = "#ef4444";
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.fillText("ALARM 300.0s", Math.max(4, ax - 78), H - 5);
    }

    if (dragStartSec !== null && dragCurrentSec !== null) {
      const xA = secToX(Math.min(dragStartSec, dragCurrentSec));
      const xB = secToX(Math.max(dragStartSec, dragCurrentSec));
      ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
      ctx.fillRect(xA, 0, xB - xA, H);
    }

    if (crosshairSec !== null && crosshairSec >= viewStartSec && crosshairSec <= viewEndSec) {
      const cx = secToX(crosshairSec);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.72)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, H);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = "rgba(178, 191, 206, 0.85)";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    for (let t = Math.ceil(viewStartSec / majorStep) * majorStep; t <= viewEndSec; t += majorStep) {
      const x = secToX(t);
      if (x > 16 && x < W - 28) {
        ctx.fillText(`${t.toFixed(0)}s`, x + 3, H - 5);
      }
    }
  }, [
    caseData,
    ecgCh,
    pulsCh,
    fs,
    dataStartSec,
    viewStartSec,
    viewEndSec,
    showMarkers,
    showEc13Band,
    crosshairSec,
    dragStartSec,
    dragCurrentSec,
    size,
    iStart,
    iEnd,
  ]);

  const clientXToSec = (clientX: number): number => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return viewStartSec;
    return viewStartSec + Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * (viewEndSec - viewStartSec);
  };

  let ecgLive: number | null = null;
  let pulsLive: number | null = null;
  if (crosshairSec !== null) {
    const idx = Math.round((crosshairSec - dataStartSec) * fs);
    if (ecgCh && idx >= 0 && idx < ecgCh.samples.length) ecgLive = ecgCh.samples[idx];
    if (pulsCh && idx >= 0 && idx < pulsCh.samples.length) pulsLive = pulsCh.samples[idx];
  }

  return (
    <div className="comparison-shell">
      <div className="comparison-summary-bar">
        <div className="comparison-metric">
          <div className="comp-header-row">
            <span className="comp-k">Electrical Lead</span>
            {ecgChannels.length > 1 && (
              <select
                className="comp-select"
                aria-label="Select ECG lead for comparison"
                value={ecgCh?.name ?? ""}
                onChange={(e) => setSelectedEcgName(e.target.value)}
              >
                {ecgChannels.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <span className="comp-v mono" style={{ color: "var(--trace-ecg-1)" }}>
            {ecgOk && ecgRate10 !== null
              ? `${ecgCh?.name}: ${ecgRate10.toFixed(1)} bpm (SQI ${ecgSqi10?.toFixed(2) ?? "—"})`
              : `${ecgCh?.name ?? "ECG"}: Rate unavailable`}
          </span>
        </div>

        <div className="comparison-metric">
          <div className="comp-header-row">
            <span className="comp-k">Mechanical Channel</span>
            {pulsChannels.length > 1 && (
              <select
                className="comp-select"
                aria-label="Select pulsatile channel for comparison"
                value={pulsCh?.name ?? ""}
                onChange={(e) => setSelectedPulsName(e.target.value)}
              >
                {pulsChannels.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <span
            className="comp-v mono"
            style={{ color: pulsCh?.role === "ABP" ? "var(--trace-abp)" : "var(--trace-pleth)" }}
          >
            {pulsOk && pulsRate10 !== null
              ? `${pulsCh?.name}: ${pulsRate10.toFixed(1)} bpm (SQI ${pulsSqi10?.toFixed(2) ?? "—"})`
              : `${pulsCh?.name ?? "Puls"}: Unavailable`}
          </span>
        </div>

        <div className="comparison-metric">
          <span className="comp-k">Selected Lead Alignment (10s)</span>
          <span className={`status-badge ${couplingClass}`}>{couplingStatus}</span>
        </div>
      </div>

      <div
        ref={containerRef}
        className="comparison-canvas-box"
        onMouseMove={(e) => {
          const sec = clientXToSec(e.clientX);
          onCrosshairMove(sec);
          if (dragStartSec !== null) setDragCurrentSec(sec);
        }}
        onMouseLeave={() => {
          onCrosshairMove(null);
          setDragStartSec(null);
          setDragCurrentSec(null);
        }}
        onMouseDown={(e) => {
          const sec = clientXToSec(e.clientX);
          setDragStartSec(sec);
          setDragCurrentSec(sec);
        }}
        onMouseUp={() => {
          if (dragStartSec !== null && dragCurrentSec !== null) {
            const a = Math.min(dragStartSec, dragCurrentSec);
            const b = Math.max(dragStartSec, dragCurrentSec);
            if (b - a >= 1.0) onZoomRange(a, b);
          }
          setDragStartSec(null);
          setDragCurrentSec(null);
        }}
      >
        <canvas ref={canvasRef} aria-label="Synchronized electrical vs mechanical comparison" />
      </div>

      <div className="comparison-footer mono">
        <span>
          Timestamp: {crosshairSec !== null ? `${crosshairSec.toFixed(3)}s` : "Move cursor over trace to align beats"}
        </span>
        <span>
          {ecgCh?.name}: {ecgLive !== null ? `${ecgLive.toFixed(3)} ${ecgCh.unit}` : "—"} &middot;{" "}
          {pulsCh?.name ?? "Puls"}: {pulsLive !== null && pulsCh ? `${pulsLive.toFixed(2)} ${pulsCh.unit}` : "—"}
        </span>
      </div>
    </div>
  );
}
