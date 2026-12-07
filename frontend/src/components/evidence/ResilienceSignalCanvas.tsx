import { useEffect, useRef } from "react";

interface ResilienceSignalCanvasProps {
  label: string;
  samples: Array<number | null>;
  color: string;
  unit?: string;
  fs: number;
  startSec: number;
  endSec: number;
  dataStartSec?: number;
  cursorSec?: number | null;
  onHoverSec?: (sec: number | null) => void;
}

export function ResilienceSignalCanvas({
  label,
  samples,
  color,
  unit = "",
  fs,
  startSec,
  endSec,
  dataStartSec = 270.0,
  cursorSec = null,
  onHoverSec,
}: ResilienceSignalCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    // Pure white clinical plot background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);

    const padTop = 22;
    const padBot = 20;
    const plotH = h - padTop - padBot;

    // Subtle #EEF2F6 clinical chart grid (horizontal & vertical)
    ctx.strokeStyle = "#EEF2F6";
    ctx.lineWidth = 1;
    for (let row = 0; row <= 4; row++) {
      const gy = padTop + (row / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const totalSec = Math.max(1, endSec - startSec);
    for (let s = Math.ceil(startSec); s <= Math.floor(endSec); s += 5) {
      const gx = ((s - startSec) / totalSec) * w;
      ctx.beginPath();
      ctx.moveTo(gx, padTop);
      ctx.lineTo(gx, h - padBot);
      ctx.stroke();

      if (s === Math.ceil(startSec) || s % 10 === 0 || s === 290 || s === 300) {
        ctx.fillStyle = s === 290 ? "#92400E" : "#667085";
        ctx.font = "500 12px Inter, sans-serif";
        const textAlign = gx > w - 34 ? "right" : gx < 28 ? "left" : "center";
        ctx.textAlign = textAlign;
        ctx.fillText(s === 290 ? "290s Onset" : `${s}s`, gx, h - 4);
      }
    }
    ctx.textAlign = "left";

    // EC13 onset window [290, 300]s subtle warning band
    const onsetX = ((290 - startSec) / totalSec) * w;
    if (onsetX < w) {
      ctx.fillStyle = "rgba(217, 119, 6, 0.06)";
      ctx.fillRect(Math.max(0, onsetX), padTop, w - Math.max(0, onsetX), plotH);
      ctx.strokeStyle = "rgba(217, 119, 6, 0.45)";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(onsetX, padTop);
      ctx.lineTo(onsetX, h - padBot);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Alarm line at 300.0s right boundary
    ctx.strokeStyle = "#B42318";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w - 1, padTop);
    ctx.lineTo(w - 1, h - padBot);
    ctx.stroke();

    const i0 = Math.max(0, Math.floor((startSec - dataStartSec) * fs));
    const i1 = Math.min(samples.length, Math.floor((endSec - dataStartSec) * fs));
    const seg = samples.slice(i0, i1);
    const finiteVals = seg.filter((v): v is number => v !== null && Number.isFinite(v));

    if (finiteVals.length === 0) {
      ctx.fillStyle = "#FEF3F2";
      ctx.fillRect(12, padTop + 12, w - 24, plotH - 24);
      ctx.fillStyle = "#B42318";
      ctx.font = "600 12px Inter, sans-serif";
      ctx.fillText(`${label}: Signal unavailable / dropped (NaN)`, 20, padTop + plotH / 2 + 4);
    } else {
      let minV = Math.min(...finiteVals);
      let maxV = Math.max(...finiteVals);
      if (Math.abs(maxV - minV) < 1e-6) {
        minV -= 0.5;
        maxV += 0.5;
      }
      const pad = (maxV - minV) * 0.12;
      minV -= pad;
      maxV += pad;

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      let penDown = false;
      for (let k = 0; k < seg.length; k++) {
        const v = seg[k];
        if (v === null || !Number.isFinite(v)) {
          penDown = false;
          continue;
        }
        const x = (k / Math.max(1, seg.length - 1)) * w;
        const y = padTop + plotH - ((v - minV) / (maxV - minV)) * plotH;
        if (!penDown) {
          ctx.moveTo(x, y);
          penDown = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      // Right-aligned dynamic scale legend
      ctx.fillStyle = "#667085";
      ctx.font = "500 12px 'IBM Plex Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillText(`${minV.toFixed(1)} to ${maxV.toFixed(1)}${unit ? ` ${unit}` : ""}`, w - 8, 15);
      ctx.textAlign = "left";
    }

    // Channel badge top-left
    ctx.fillStyle = "#101828";
    ctx.font = "600 12px Inter, sans-serif";
    ctx.fillText(label, 8, 15);

    // Synchronized crosshair
    if (cursorSec !== null && cursorSec >= startSec && cursorSec <= endSec) {
      const cx = ((cursorSec - startSec) / totalSec) * w;
      ctx.strokeStyle = "#101828";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, h - padBot);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [label, samples, color, unit, fs, startSec, endSec, dataStartSec, cursorSec]);

  return (
    <canvas
      ref={canvasRef}
      className="resilience-canvas"
      aria-label={`${label} physiological waveform`}
      onMouseMove={(e) => {
        if (!onHoverSec) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        onHoverSec(startSec + frac * (endSec - startSec));
      }}
      onMouseLeave={() => onHoverSec?.(null)}
    />
  );
}
