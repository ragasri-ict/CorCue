export function SafetyBanner() {
  return (
    <div className="safety-strip" role="note" aria-label="Clinical safety notice">
      <div>
        <strong>NON-SUPPRESSION MANDATE:</strong> Secondary physiological evidence review only. Never
        suppresses, dismisses, or overrides bedside alarms. Signal discordance does not establish that an
        alarm is false.
      </div>
      <div className="safety-strip-right">
        RECORDED CASES ONLY (NOT LIVE PATIENTS) · PRE-ALARM BOUNDARY &le; 300.0s
      </div>
    </div>
  );
}
