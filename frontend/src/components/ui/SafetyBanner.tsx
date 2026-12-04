export function SafetyBanner() {
  return (
    <div className="safety-strip" role="note" aria-label="Clinical safety notice">
      <div>
        <strong>RESEARCH PROTOTYPE:</strong> Research prototype for recorded alarm investigation. Not validated
        for clinical use. Does not suppress, replace or change the urgency of original alarms.
      </div>
      <div className="safety-strip-right">
        RECORDED REPLAY ONLY &middot; PRE-ALARM BOUNDARY &le; 300.0s
      </div>
    </div>
  );
}
