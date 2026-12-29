import { STATUS_STYLES } from "../../utils/formatters.js";

const DOT_COLORS = {
  AVAILABLE: "bg-emerald-500",
  PAID: "bg-emerald-500",
  PUBLISHED: "bg-emerald-500",
  NORMAL: "bg-emerald-500",
  COMPLETED: "bg-emerald-500",
  ACTIVE: "bg-emerald-500",
  CHECKED_IN: "bg-amber-500",
  IN_LAB: "bg-amber-500",
  PARTIALLY_PAID: "bg-amber-500",
  DELAY: "bg-amber-500",
  SAMPLE_COLLECTED: "bg-amber-500",
  PENDING: "bg-amber-500",
  NO_SHOW: "bg-amber-500",
  HIGH: "bg-amber-500",
  IN_CONSULTATION: "bg-sky-500",
  PENDING_APPROVAL: "bg-sky-500",
  BOOKED: "bg-sky-500",
  LOW: "bg-sky-500",
  CRITICAL: "bg-rose-500",
  CANCELLED: "bg-rose-500",
  EMERGENCY: "bg-rose-500",
  UNPAID: "bg-rose-500",
  SUSPENDED: "bg-rose-500",
  RESCHEDULED: "bg-rose-500",
};

const StatusBadge = ({ status, className = "" }) => {
  if (!status) return null;
  const key = String(status).toUpperCase();
  const style =
    STATUS_STYLES[key] || "bg-slate-100 text-slate-700 ring-slate-200";
  const dotColor = DOT_COLORS[key] || "bg-slate-400";
  const label = key.replace(/_/g, " ");

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${style} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      {label}
    </span>
  );
};

export default StatusBadge;
