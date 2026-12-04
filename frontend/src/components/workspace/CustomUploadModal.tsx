import { useEffect, useState } from "react";
import type { AlarmCategory, VerificationResponse } from "../../types/contract";

interface CustomUploadModalProps {
  liveAvailable: boolean;
  onResult: (resp: VerificationResponse, filename: string) => void;
  onClose: () => void;
}

export function CustomUploadModal({ liveAvailable, onResult, onClose }: CustomUploadModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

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

      const resp = await fetch("/api/v1/verify-alarm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          record_id: parsed.record_id ?? file.name.replace(/\.json$/i, ""),
          alarm_type: parsed.alarm_type ?? "Ventricular_Tachycardia",
          sampling_rate_hz: parsed.sampling_rate_hz ?? 250.0,
          alarm_trigger_offset_sec: parsed.alarm_trigger_offset_sec ?? 300.0,
          channels: parsed.channels,
        }),
      });
      const body = await resp.json();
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
          <strong>STRICT PRIVACY &amp; FORMAT CONTRACT:</strong> Upload ONLY de-identified research JSON recordings (never PHI/PII). Requires <code>sampling_rate_hz = 250.0</code>, <code>300.0s</code> (<code>75,000</code> samples/channel), allowed WFDB channel names, physical units (<code>mV</code>, <code>mmHg</code>, <code>NU</code>), and &ge;1 ECG + &ge;1 pulsatile channel. Unsupported inputs fail explicitly (422 / 413).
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
