export function SafetyBanner() {
  return (
    <div className="safety-strip" role="note" aria-label="Clinical problem and safety notice">
      <div>
        <strong>SECONDARY EVIDENCE ONLY &middot; RESEARCH PROTOTYPE:</strong> Evaluates ECG + independent{" "}
        <code>ABP</code>/<code>PLETH</code> waveforms to surface false-alarm discordance without ever suppressing,
        muting, or delaying bedside ICU alarms.
      </div>
      <div className="safety-strip-right">
        NOT CLINICALLY VALIDATED &middot; PRE-ALARM &le; 300.0s
      </div>
    </div>
  );
}
