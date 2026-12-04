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
}

const ALARM_LABELS: Record<AlarmCategory, string> = {
  Asystole: "Asystole",
  Bradycardia: "Extreme Bradycardia",
  Tachycardia: "Extreme Tachycardia",
  Ventricular_Tachycardia: "Ventricular Tachycardia",
  Ventricular_Flutter_Fib: "Ventricular Flutter / Fib",
};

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
}: CaseQueueProps) {
  const getStatus = (c: CaseIndexItem): PermittedStatus =>
    modelId === "baseline_4_rf_cv" ? c.status_rf : c.status_b1;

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

  return (
    <aside className="pane-left" aria-label="Recorded alarm investigation queue">
      <div className="pane-header">
        <span className="pane-title">Recorded Alarm Queue</span>
        <span className="pane-count">
          {filtered.length}/{cases.length}
        </span>
      </div>

      <div className="queue-filters">
        <input
          type="search"
          className="queue-input"
          placeholder="Filter record ID (e.g. v254s)..."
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
                  <span className="queue-record-id">{item.record_id}</span>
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
