import { useEffect, useRef } from "react";

interface ResilienceSignalCanvasProps {
  label: string;
  samples: Array<number | null>;
  color: string;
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
    const w = Math.max(260, Math.floor(rect.width));
    const h = Math.max(88, Math.floor(rect.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#0b1626";
    ctx.fillRect(0, 0, w, h);

    // Subtle calibration grid + [290, 300]s EC13 onset band
    ctx.strokeStyle = "rgba(226, 232, 240, 0.09)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    const totalSec = endSec - startSec;
    const onsetX = totalSec > 0 ? ((290 - startSec) / totalSec) * w : w * 0.67;
    ctx.fillStyle = "rgba(245, 158, 11, 0.10)";
    ctx.fillRect(onsetX, 0, w - onsetX, h);
    ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
    ctx.beginPath();
    ctx.moveTo(onsetX, 0);
    ctx.lineTo(onsetX, h);
    ctx.stroke();

    const i0 = Math.max(0, Math.floor((startSec - dataStartSec) * fs));
    const i1 = Math.min(samples.length, Math.floor((endSec - dataStartSec) * fs));
    const seg = samples.slice(i0, i1);
    const finiteVals = seg.filter((v): v is number => v !== null && Number.isFinite(v));

    if (finiteVals.length === 0) {
      ctx.fillStyle = "#98a6b8";
      ctx.font = "11px IBM Plex Mono, monospace";
      ctx.fillText(`${label}: All samples dropped / NaN`, 10, h / 2);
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
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let penDown = false;
      for (let k = 0; k < seg.length; k++) {
        const v = seg[k];
        if (v === null || !Number.isFinite(v)) {
          penDown = false;
          continue;
        }
        const x = (k / Math.max(1, seg.length - 1)) * w;
        const y = h - 8 - ((v - minV) / (maxV - minV)) * (h - 16);
        if (!penDown) {
          ctx.moveTo(x, y);
          penDown = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // Synchronized inspection cursor crosshair
    if (cursorSec !== null && totalSec > 0 && cursorSec >= startSec && cursorSec <= endSec) {
      const cx = ((cursorSec - startSec) / totalSec) * w;
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 10.5px IBM Plex Mono, monospace";
    ctx.fillText(`${label} [${startSec}–${endSec}s]`, 8, 13);
  }, [label, samples, color, fs, startSec, endSec, dataStartSec, cursorSec]);

  return (
    <canvas
      ref={canvasRef}
      onMouseMove={(e) => {
        if (!onHoverSec) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        onHoverSec(Number((startSec + ratio * (endSec - startSec)).toFixed(2)));
      }}
      onMouseLeave={() => onHoverSec?.(null)}
      style={{
        width: "100%",
        height: 92,
        display: "block",
        borderRadius: 2,
        border: "1px solid #1e2836",
        cursor: onHoverSec ? "crosshair" : "default",
      }}
    />
  );
}
