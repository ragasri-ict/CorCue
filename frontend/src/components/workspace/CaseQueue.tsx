import type { AlarmCategory, CaseIndexItem, ModelId, PermittedStatus } from "../../types/contract";
import { StatusBadge } from "../ui/StatusBadge";

interface CaseQueueProps {
  cases: CaseIndexItem[];
  selectedId: string | null;
  onSelect: (recordId: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  alarmFilter: string;
  onAlarmFilterChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  modelId: ModelId;
  onOpenUpload?: () => void;
}

const ALARM_LABELS: Record<AlarmCategory, string> = {
  Asystole: "Asystole",
  Bradycardia: "Extreme Bradycardia",
  Tachycardia: "Extreme Tachycardia",
  Ventricular_Tachycardia: "Ventricular Tachycardia",
  Ventricular_Flutter_Fib: "Ventricular Flutter / Fib",
};

const DEMO_JOURNEY = [
  { id: "v579l", role: "1. Corroborated VT", title: "v579l · Corroborated genuine VT" },
  { id: "v179l", role: "2. Flagged False VT", title: "v179l · Correctly flagged false VT" },
  { id: "a185l", role: "3. Insufficient", title: "a185l · Insufficient pulsatile evidence" },
  { id: "v221l", role: "4. Missed True VT (FN)", title: "v221l · Missed genuine VT (FN)" },
];

export function CaseQueue({
  cases,
  selectedId,
  onSelect,
  searchQuery,
  onSearchChange,
  alarmFilter,
  onAlarmFilterChange,
  statusFilter,
  onStatusFilterChange,
  modelId,
  onOpenUpload,
}: CaseQueueProps) {
  const getStatus = (c: CaseIndexItem): PermittedStatus => {
    if (modelId === "baseline_1_rule" && c.split !== "locked_holdout_demo") return c.status_b1;
    if (modelId === "baseline_4_rf_cv" && c.split !== "locked_holdout_demo") return c.status_rf;
    return c.status_final;
  };

  const filtered = cases.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (q && !c.record_id.toLowerCase().includes(q) && !c.alarm_type.toLowerCase().includes(q)) {
      return false;
    }
    if (alarmFilter !== "ALL" && c.alarm_type !== alarmFilter) {
      return false;
    }
    const st = getStatus(c);
    if (statusFilter !== "ALL" && st !== statusFilter) {
      return false;
    }
    return true;
  });

  const availableIds = new Set(cases.map((c) => c.record_id));
  const journeyCases = DEMO_JOURNEY.filter((d) => availableIds.has(d.id));

  return (
    <aside className="pane-left" aria-label="Recorded alarm investigation queue">
      <div className="pane-header">
        <span className="pane-title">Recorded Alarm Queue</span>
        <span className="pane-count">
          {filtered.length}/{cases.length}
        </span>
      </div>

      {journeyCases.length > 0 && (
        <div className="demo-journey-box" aria-label="Selected 4-case demonstration sequence">
          <div className="demo-journey-title">4-Case Demo Tour (Holdout Examples)</div>
          <div style={{ fontSize: 10.5, color: "var(--ws-text-secondary)", lineHeight: 1.35 }}>
            1. True VT &middot; 2. Pulse-disproved false VT &middot; 3. Poor-quality abstain &middot; 4. Missed VT (why alarms stay active)
          </div>
          <div className="demo-journey-grid">
            {journeyCases.map((step) => (
              <button
                key={step.id}
                type="button"
                title={step.title}
                className={`demo-journey-pill ${selectedId === step.id ? "active" : ""}`}
                onClick={() => {
                  onSearchChange("");
                  onAlarmFilterChange("ALL");
                  onStatusFilterChange("ALL");
                  onSelect(step.id);
                }}
              >
                <span className="mono">{step.id}</span>
                <span className="demo-journey-role">{step.role}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="queue-filters">
        <input
          type="search"
          className="queue-input"
          placeholder="Filter record ID (e.g. v579l)..."
          aria-label="Filter recorded cases by ID"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <div className="queue-filter-row">
          <select
            className="queue-select"
            aria-label="Filter by alarm category"
            value={alarmFilter}
            onChange={(e) => onAlarmFilterChange(e.target.value)}
          >
            <option value="ALL">All alarms</option>
            <option value="Asystole">Asystole</option>
            <option value="Bradycardia">Bradycardia</option>
            <option value="Tachycardia">Tachycardia</option>
            <option value="Ventricular_Tachycardia">Vent. Tachy</option>
            <option value="Ventricular_Flutter_Fib">Vent. Fib/Flut</option>
          </select>
          <select
            className="queue-select"
            aria-label="Filter by Corcue verification status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
          >
            <option value="ALL">All states</option>
            <option value="Corroborating evidence">Corroborating</option>
            <option value="Discordant evidence — manual review">Discordant</option>
            <option value="Insufficient evidence — manual review">Insufficient</option>
          </select>
        </div>
        {onOpenUpload && (
          <button type="button" className="btn-secondary" style={{ width: "100%", justifyContent: "center" }} onClick={onOpenUpload}>
            Inspect Custom Local JSON (250 Hz)
          </button>
        )}
      </div>

      <div
        className="queue-list"
        role="listbox"
        aria-label="Alarm cases"
        tabIndex={0}
        onKeyDown={(e) => {
          if (filtered.length === 0) return;
          const idx = filtered.findIndex((c) => c.record_id === selectedId);
          if (e.key === "ArrowDown") {
            e.preventDefault();
            const next = filtered[Math.min(filtered.length - 1, idx + 1)];
            onSelect(next.record_id);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            const prev = filtered[Math.max(0, idx <= 0 ? 0 : idx - 1)];
            onSelect(prev.record_id);
          }
        }}
      >
        {filtered.length === 0 ? (
          <div style={{ padding: "16px 12px", color: "var(--ws-text-muted)" }}>
            No recorded cases match current filters.
          </div>
        ) : (
          filtered.map((item) => {
            const st = getStatus(item);
            const active = item.record_id === selectedId;
            return (
              <button
                key={item.record_id}
                type="button"
                role="option"
                aria-selected={active}
                className={`queue-item ${active ? "selected" : ""}`}
                onClick={() => onSelect(item.record_id)}
              >
                <div className="queue-item-top">
                  <span className="queue-record-id">
                    {item.record_id}
                    {item.demo_category ? <span className="queue-demo-tag">Demo</span> : null}
                  </span>
                  <StatusBadge status={st} compact />
                </div>
                <div className="queue-alarm-label">{ALARM_LABELS[item.alarm_type]}</div>
                <div className="queue-item-bottom">
                  <span className="queue-channels">{item.channels.join(" · ")}</span>
                  <span className="queue-channels">
                    {!item.abp_present ? "No ABP" : !item.pleth_present ? "No PLETH" : "ABP+PPG"}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
