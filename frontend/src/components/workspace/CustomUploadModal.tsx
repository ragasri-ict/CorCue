import { useEffect, useState } from "react";
import type { AlarmCategory, VerificationResponse } from "../../types/contract";

interface CustomUploadModalProps {
  liveAvailable: boolean;
  apiBaseUrl: string;
  runtimeEnvironment?: string | null;
  maxBodyBytes?: number | null;
  onResult: (resp: VerificationResponse, filename: string) => void;
  onClose: () => void;
}

const DEFAULT_LOCAL_LIMIT_BYTES = 14 * 1024 * 1024;
const VERCEL_SERVERLESS_LIMIT_BYTES = 4_500_000;

export function CustomUploadModal({
  liveAvailable,
  apiBaseUrl,
  runtimeEnvironment,
  maxBodyBytes,
  onResult,
  onClose,
}: CustomUploadModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [measuredInfo, setMeasuredInfo] = useState<string | null>(null);

  const effectiveLimitBytes =
    maxBodyBytes ??
    (runtimeEnvironment === "vercel-serverless" ? VERCEL_SERVERLESS_LIMIT_BYTES : DEFAULT_LOCAL_LIMIT_BYTES);
  const isVercelHost = runtimeEnvironment === "vercel-serverless" || effectiveLimitBytes <= VERCEL_SERVERLESS_LIMIT_BYTES;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMeasuredInfo(null);
    if (!liveAvailable) {
      setError("Live Python FastAPI backend (/api/v1/verify-alarm) is offline in static mode. Launch locally to run live user-uploaded waveform inference.");
      return;
    }

    try {
      setLoading(true);
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        record_id?: string;
        alarm_type?: AlarmCategory;
        sampling_rate_hz?: number;
        alarm_trigger_offset_sec?: number;
        channels?: Array<{ name: string; unit: string; samples: Array<number | null> }>;
      };

      if (!parsed.channels || !Array.isArray(parsed.channels) || parsed.channels.length < 2) {
        throw new Error("Expected de-identified JSON containing 'alarm_type', 'sampling_rate_hz' (250.0), and >=2 channels (ECG + PLETH/ABP).");
      }

      const payloadStr = JSON.stringify({
        record_id: parsed.record_id ?? file.name.replace(/\.json$/i, ""),
        alarm_type: parsed.alarm_type ?? "Ventricular_Tachycardia",
        sampling_rate_hz: parsed.sampling_rate_hz ?? 250.0,
        alarm_trigger_offset_sec: parsed.alarm_trigger_offset_sec ?? 300.0,
        channels: parsed.channels,
      });

      const payloadBytes = new TextEncoder().encode(payloadStr).length;
      const payloadMb = (payloadBytes / (1024 * 1024)).toFixed(2);
      const limitMb = (effectiveLimitBytes / (1024 * 1024)).toFixed(2);
      setMeasuredInfo(`Serialized payload: ${payloadMb} MB (${parsed.channels.length} ch) · Runtime cap: ${limitMb} MB`);

      if (payloadBytes > effectiveLimitBytes) {
        throw new Error(
          isVercelHost
            ? `Serialized JSON payload (${payloadMb} MB) exceeds the 4.29 MiB (4.5 MB) Vercel serverless request limit. Use a 2-channel 250 Hz recording <= 4.5 MB (trimmed float precision) or run the local FastAPI backend (14 MiB cap) for 4-channel uploads. No data was transmitted.`
            : `Serialized JSON payload (${payloadMb} MB) exceeds the ${limitMb} MB backend limit. No data was transmitted.`
        );
      }

      const resp = await fetch(`${apiBaseUrl}/api/v1/verify-alarm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payloadStr,
      });
      const ct = resp.headers.get("content-type") ?? "";
      const body = ct.includes("application/json") ? await resp.json() : { detail: await resp.text() };
      if (!resp.ok) {
        throw new Error(body.detail ?? `Backend validation rejected payload (HTTP ${resp.status})`);
      }
      onResult(body as VerificationResponse, file.name);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to validate or verify uploaded JSON.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="De-identified Waveform Upload">
      <div className="passport-sheet" style={{ maxWidth: 560 }}>
        <div className="passport-toolbar">
          <strong>Verify De-Identified Pre-Alarm Waveform JSON (250 Hz, 300s)</strong>
          <button type="button" className="lab-action-btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="passport-safety" style={{ marginTop: 8 }}>
          <strong>STRICT PRIVACY &amp; FORMAT CONTRACT:</strong> Upload ONLY de-identified research JSON recordings (never PHI/PII). Requires <code>sampling_rate_hz = 250.0</code>, <code>300.0s</code> (<code>75,000</code> samples/channel), allowed WFDB channel names, physical units (<code>mV</code>, <code>mmHg</code>, <code>NU</code>), and &ge;1 ECG + &ge;1 pulsatile channel. Runtime JSON ceiling: <strong>{isVercelHost ? "4.5 MB (Vercel serverless; 2-ch recommended)" : "14 MiB (local FastAPI; 2–4 ch)"}</strong>.
        </div>
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <label htmlFor="corcue-json-upload" style={{ fontSize: 12, fontWeight: 600 }}>
            Select de-identified 250 Hz 300s JSON waveform file:
          </label>
          <input
            id="corcue-json-upload"
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            disabled={loading || !liveAvailable}
          />
          {!liveAvailable && (
            <div className="lab-alert-box">
              Backend `/api/v1/verify-alarm` is unavailable in public static mode. CorCue never simulates live inference on arbitrary uploads without the FastAPI engine.
            </div>
          )}
          {measuredInfo && <div style={{ fontSize: 11.5, color: "#334155" }}>{measuredInfo}</div>}
          {loading && <div style={{ fontSize: 12 }}>Running frozen FastAPI verification (75,000 samples/ch)...</div>}
          {error && (
            <div style={{ padding: "8px 10px", background: "#fef2f2", border: "1px solid #f87171", color: "#991b1b", fontSize: 12 }}>
              <strong>Rejected:</strong> {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
