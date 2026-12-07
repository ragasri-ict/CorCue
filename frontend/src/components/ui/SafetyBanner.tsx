export function SafetyBanner() {
  return (
    <div className="safety-strip" role="note" aria-label="Clinical research disclosure">
      <div className="safety-strip-text">
        <strong>Research Prototype</strong> &mdash; Examines synchronized ECG and pulse signals to surface alarm
        evidence without suppressing, muting, or delaying bedside ICU alarms.
      </div>
      <div className="safety-strip-right">Not Clinically Validated &middot; Pre-Alarm &le; 300.0s</div>
    </div>
  );
}
