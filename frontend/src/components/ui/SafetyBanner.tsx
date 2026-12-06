export function SafetyBanner() {
  return (
    <div className="safety-strip" role="note" aria-label="Clinical problem and safety notice">
      <div>
        <strong>RESEARCH PROTOTYPE &mdash; NEVER SUPPRESSES ALARMS:</strong> Evaluates pre-alarm ECG alongside
        independent <code>ABP</code>/<code>PLETH</code> waveforms to surface secondary evidence without muting,
        delaying, or overriding bedside ICU monitors.
      </div>
      <div className="safety-strip-right">
        Not Clinically Validated &middot; Pre-Alarm &le; 300.0s
      </div>
    </div>
  );
}
