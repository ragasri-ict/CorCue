import { useEffect, useRef, useState } from "react";
import type { WaveformChannel } from "../../types/contract";

interface ChannelWaveformCanvasProps {
  channel: WaveformChannel;
  color: string;
  fs: number;
  dataStartSec: number;
  viewStartSec: number;
  viewEndSec: number;
  alarmTriggerSec: number;
  ec13Window: [number, number];
  showMarkers: boolean;
  showEc13Band: boolean;
  crosshairSec: number | null;
  onCrosshairMove: (sec: number | null) => void;
  onZoomRange: (startSec: number, endSec: number) => void;
}

function niceBounds(values: Array<number | null>): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return [-1, 1];
  }
  const span = max - min;
  if (span < 1e-4) {
    return [min - 0.5, max + 0.5];
  }
  const pad = span * 0.14;
  return [min - pad, max + pad];
}

export function ChannelWaveformCanvas({
  channel,
  color,
  fs,
  dataStartSec,
  viewStartSec,
  viewEndSec,
  alarmTriggerSec,
  ec13Window,
  showMarkers,
  showEc13Band,
  crosshairSec,
  onCrosshairMove,
  onZoomRange,
}: ChannelWaveformCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragStartSec, setDragStartSec] = useState<number | null>(null);
  const [dragCurrentSec, setDragCurrentSec] = useState<number | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 600, h: 110 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.floor(entry.contentRect.width));
        const h = Math.max(84, Math.floor(entry.contentRect.height));
        setSize({ w, h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const iStart = Math.max(0, Math.floor((viewStartSec - dataStartSec) * fs));
  const iEnd = Math.min(channel.samples.length - 1, Math.ceil((viewEndSec - dataStartSec) * fs));
  const slice = channel.samples.slice(iStart, iEnd + 1);
  const [yMin, yMax] = niceBounds(slice);

  // Instantaneous value under crosshair
  let liveValue: number | null = null;
  if (crosshairSec !== null && crosshairSec >= dataStartSec) {
    const idx = Math.round((crosshairSec - dataStartSec) * fs);
    if (idx >= 0 && idx < channel.samples.length) {
      liveValue = channel.samples[idx];
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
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
    const valToY = (v: number) => H - 8 - ((v - yMin) / (yMax - yMin)) * (H - 16);

    ctx.fillStyle = "#080c10";
    ctx.fillRect(0, 0, W, H);

    // EC13 onset window [290, 300]s subtle band
    if (showEc13Band) {
      const x0 = Math.max(0, secToX(ec13Window[0]));
      const x1 = Math.min(W, secToX(ec13Window[1]));
      if (x1 > x0) {
        ctx.fillStyle = "rgba(245, 158, 11, 0.08)";
        ctx.fillRect(x0, 0, x1 - x0, H);
        if (ec13Window[0] >= viewStartSec && ec13Window[0] <= viewEndSec) {
          ctx.strokeStyle = "rgba(245, 158, 11, 0.40)";
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x0, H);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    // Clinical time grid (1s major, 0.2s minor when zoomed <= 15s)
    const minorStep = spanSec <= 15 ? 0.2 : spanSec <= 35 ? 1.0 : 2.0;
    const majorStep = spanSec <= 15 ? 1.0 : 5.0;

    ctx.lineWidth = 1;
    for (let t = Math.ceil(viewStartSec / minorStep) * minorStep; t <= viewEndSec; t += minorStep) {
      const x = secToX(t);
      const isMajor = Math.abs((t / majorStep) - Math.round(t / majorStep)) < 1e-4;
      ctx.strokeStyle = isMajor ? "rgba(148, 163, 184, 0.15)" : "rgba(148, 163, 184, 0.05)";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // Horizontal mid/quartile reference lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.07)";
    for (const frac of [0.25, 0.5, 0.75]) {
      const y = H * frac;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Render waveform trace and explicit NaN gap shading
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    let inPath = false;
    let gapStartX: number | null = null;

    // Step decimation only if samples >> pixels (keeps peaks accurate with min/max envelope)
    const totalVisibleSamples = iEnd - iStart + 1;
    if (totalVisibleSamples <= W * 2.5) {
      for (let i = iStart; i <= iEnd; i += 1) {
        const val = channel.samples[i];
        const t = dataStartSec + i / fs;
        const x = secToX(t);
        if (val === null || !Number.isFinite(val)) {
          if (inPath) {
            ctx.stroke();
            ctx.beginPath();
            inPath = false;
          }
          if (gapStartX === null) gapStartX = x;
        } else {
          if (gapStartX !== null) {
            ctx.save();
            ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
            ctx.fillRect(gapStartX, 0, Math.max(2, x - gapStartX), H);
            ctx.restore();
            gapStartX = null;
          }
          const y = valToY(val);
          if (!inPath) {
            ctx.moveTo(x, y);
            inPath = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
      }
      if (inPath) ctx.stroke();
      if (gapStartX !== null) {
        ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
        ctx.fillRect(gapStartX, 0, W - gapStartX, H);
      }
    } else {
      // Min-max per pixel column preserves sharp QRS amplitudes at 60s overview
      for (let px = 0; px < W; px += 1) {
        const s0 = iStart + Math.floor((px / W) * totalVisibleSamples);
        const s1 = Math.min(iEnd, iStart + Math.floor(((px + 1) / W) * totalVisibleSamples));
        let colMin = Infinity;
        let colMax = -Infinity;
        let hasValid = false;
        for (let k = s0; k <= s1; k += 1) {
          const v = channel.samples[k];
          if (v !== null && Number.isFinite(v)) {
            hasValid = true;
            if (v < colMin) colMin = v;
            if (v > colMax) colMax = v;
          }
        }
        if (!hasValid) {
          ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
          ctx.fillRect(px, 0, 1, H);
        } else {
          ctx.moveTo(px + 0.5, valToY(colMax));
          ctx.lineTo(px + 0.5, valToY(colMin) + 0.5);
        }
      }
      ctx.stroke();
    }

    // Beat / pulse markers (crisp subtle tick marks tinted to match trace)
    if (showMarkers && channel.markers_sec.length > 0) {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.1;
      for (const mSec of channel.markers_sec) {
        if (mSec < viewStartSec || mSec > viewEndSec) continue;
        const x = secToX(mSec);
        ctx.beginPath();
        ctx.moveTo(x, 2);
        ctx.lineTo(x, 8);
        ctx.stroke();
        ctx.fillRect(x - 1, 2, 2, 2);
      }
      ctx.globalAlpha = 1.0;
    }

    // Alarm Trigger Line at 300.0s
    if (alarmTriggerSec >= viewStartSec - 0.2 && alarmTriggerSec <= viewEndSec + 0.2) {
      const ax = Math.min(W - 1, Math.max(1, secToX(alarmTriggerSec)));
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax, H);
      ctx.stroke();
    }

    // Drag-to-zoom selection overlay
    if (dragStartSec !== null && dragCurrentSec !== null) {
      const xA = secToX(Math.min(dragStartSec, dragCurrentSec));
      const xB = secToX(Math.max(dragStartSec, dragCurrentSec));
      ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
      ctx.fillRect(xA, 0, xB - xA, H);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1;
      ctx.strokeRect(xA, 0, xB - xA, H);
    }

    // Synchronized crosshair
    if (crosshairSec !== null && crosshairSec >= viewStartSec && crosshairSec <= viewEndSec) {
      const cx = secToX(crosshairSec);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, H);
      ctx.stroke();
      ctx.setLineDash([]);

      if (liveValue !== null && Number.isFinite(liveValue)) {
        const cy = valToY(liveValue);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Time axis ticks along bottom edge
    ctx.fillStyle = "rgba(152, 166, 184, 0.72)";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    for (let t = Math.ceil(viewStartSec / majorStep) * majorStep; t <= viewEndSec; t += majorStep) {
      const x = secToX(t);
      if (x > 16 && x < W - 28) {
        ctx.fillText(`${t.toFixed(0)}s`, x + 3, H - 4);
      }
    }

    // Explicit missing/NaN channel badge when entire visible window has no finite samples
    let anyValid = false;
    for (let k = iStart; k <= iEnd; k += 1) {
      if (channel.samples[k] !== null) {
        anyValid = true;
        break;
      }
    }
    if (!anyValid) {
      ctx.fillStyle = "rgba(239, 68, 68, 0.85)";
      ctx.font = "600 11px 'IBM Plex Mono', monospace";
      ctx.fillText("SIGNAL DISCONNECTED / NO FINITE SAMPLES (NaN)", 12, H / 2 + 4);
    }
  }, [
    channel,
    color,
    fs,
    dataStartSec,
    viewStartSec,
    viewEndSec,
    alarmTriggerSec,
    ec13Window,
    showMarkers,
    showEc13Band,
    crosshairSec,
    dragStartSec,
    dragCurrentSec,
    size,
    iStart,
    iEnd,
    yMin,
    yMax,
    liveValue,
  ]);

  const clientXToSec = (clientX: number): number => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return viewStartSec;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return viewStartSec + ratio * (viewEndSec - viewStartSec);
  };

  return (
    <div className="channel-strip">
      <div className="channel-strip-meta">
        <div>
          <div className="channel-name-row">
            <span className="ch-swatch" style={{ background: color }} />
            <span className="channel-name">{channel.name}</span>
            <span className="channel-unit">({channel.unit})</span>
          </div>
          <div className="channel-submeta">{channel.role}</div>
        </div>
        <div>
          <div className="channel-live-val">
            {liveValue !== null ? (
              `${liveValue.toFixed(2)} ${channel.unit}`
            ) : channel.nan_samples === channel.total_samples ? (
              "NaN / Disconn."
            ) : (
              <span style={{ color: "var(--ws-text-muted)", fontWeight: 400, fontSize: 10.5 }}>Hover trace</span>
            )}
          </div>
          <div className="channel-submeta">
            [{yMin.toFixed(1)}, {yMax.toFixed(1)}]
          </div>
        </div>
      </div>

      <div
        ref={containerRef}
        className="channel-canvas-box"
        onMouseMove={(e) => {
          const sec = clientXToSec(e.clientX);
          onCrosshairMove(sec);
          if (dragStartSec !== null) {
            setDragCurrentSec(sec);
          }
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
            if (b - a >= 1.0) {
              onZoomRange(a, b);
            }
          }
          setDragStartSec(null);
          setDragCurrentSec(null);
        }}
      >
        <canvas ref={canvasRef} aria-label={`${channel.name} waveform trace`} />
      </div>
    </div>
  );
}
