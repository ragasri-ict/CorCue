import type { PermittedStatus } from "../../types/contract";

interface StatusBadgeProps {
  status: PermittedStatus;
  compact?: boolean;
}

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const variant =
    status === "Corroborating evidence"
      ? "corroborating"
      : status.startsWith("Discordant")
        ? "discordant"
        : "insufficient";

  const label = compact
    ? status === "Corroborating evidence"
      ? "Corroborating"
      : status.startsWith("Discordant")
        ? "Discordant"
        : "Insufficient"
    : status;

  return (
    <span className={`status-badge ${variant}`} title={status}>
      <span className="status-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
