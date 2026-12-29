// Currency formatter for Bangladeshi Taka (৳)
export const formatBDT = (amount) => {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return "৳0.00";
  return `৳${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

// Format date-only DB values in UTC to prevent local timezone day shifts
export const formatDateOnly = (dateInput) => {
  if (!dateInput) return "—";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  });
};

// Format YYYY-MM-DD value safely for <input type="date" />
export const toDateInputValue = (dateInput) => {
  if (!dateInput) return "";
  const str = String(dateInput);
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// Format timestamp values in local time
export const formatDateTime = (dateInput) => {
  if (!dateInput) return "—";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// Return today's local calendar date as YYYY-MM-DD (prevents UTC-midnight yesterday shift in Dhaka UTC+6)
export const getLocalTodayDate = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

// Backwards-compatible alias using local calendar date
export const getTodayDateString = getLocalTodayDate;

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Group recurring doctor shifts by branch and time window to prevent duplicate branch rows
export const groupDoctorSchedules = (schedules = []) => {
  const grouped = new Map();

  for (const sch of schedules) {
    const branchName = sch.branch?.name || "Branch";
    const key = `${sch.branch?.id || branchName}|${sch.startTime}|${sch.endTime}`;

    if (!grouped.has(key)) {
      grouped.set(key, {
        key,
        branchName,
        startTime: sch.startTime,
        endTime: sch.endTime,
        slotDurationMin: sch.slotDurationMin,
        days: [],
      });
    }

    const entry = grouped.get(key);
    const dayLabel = SHORT_DAYS[sch.dayOfWeek];
    if (dayLabel && !entry.days.includes(dayLabel)) {
      entry.days.push(dayLabel);
    }
  }

  return Array.from(grouped.values()).map((entry) => ({
    ...entry,
    daysLabel: entry.days.join(", "),
  }));
};

// Resolve role & department home dashboard path
export const getRoleHomePath = (user) => {
  if (!user) return "/login";
  if (user.mustChangePassword) return "/setup-password";

  switch (user.role) {
    case "PATIENT":
      return "/patient/dashboard";
    case "DOCTOR":
      return "/doctor/queue";
    case "ADMIN":
      return "/admin/dashboard";
    case "STAFF":
      switch (user.staffDepartment) {
        case "LAB":
          return "/staff/lab";
        case "FINANCE":
          return "/staff/billing";
        case "FRONT_DESK":
        case "OPERATIONS":
        default:
          return "/staff/front-desk";
      }
    default:
      return "/profile";
  }
};

// Disciplined Clinical Precision semantic badge palette
export const STATUS_STYLES = {
  // Emerald: available / paid / published / normal / completed / active
  AVAILABLE: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  PUBLISHED: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  NORMAL: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",

  // Amber: checked-in / in-lab / partial / delay / sample-collected / pending / high
  CHECKED_IN: "bg-amber-50 text-amber-700 ring-amber-200/80",
  IN_LAB: "bg-amber-50 text-amber-700 ring-amber-200/80",
  PARTIALLY_PAID: "bg-amber-50 text-amber-700 ring-amber-200/80",
  DELAY: "bg-amber-50 text-amber-700 ring-amber-200/80",
  SAMPLE_COLLECTED: "bg-amber-50 text-amber-700 ring-amber-200/80",
  PENDING: "bg-amber-50 text-amber-700 ring-amber-200/80",
  NO_SHOW: "bg-amber-50 text-amber-700 ring-amber-200/80",
  HIGH: "bg-amber-50 text-amber-700 ring-amber-200/80",

  // Sky: in-consultation / pending-approval / booked / low
  IN_CONSULTATION: "bg-sky-50 text-sky-700 ring-sky-200/80",
  PENDING_APPROVAL: "bg-sky-50 text-sky-700 ring-sky-200/80",
  BOOKED: "bg-sky-50 text-sky-700 ring-sky-200/80",
  LOW: "bg-sky-50 text-sky-700 ring-sky-200/80",

  // Rose: critical / cancelled / emergency / unpaid / suspended / rescheduled
  CRITICAL: "bg-rose-50 text-rose-700 ring-rose-200/80",
  CANCELLED: "bg-rose-50 text-rose-700 ring-rose-200/80",
  EMERGENCY: "bg-rose-50 text-rose-700 ring-rose-200/80",
  UNPAID: "bg-rose-50 text-rose-700 ring-rose-200/80",
  SUSPENDED: "bg-rose-50 text-rose-700 ring-rose-200/80",
  RESCHEDULED: "bg-rose-50 text-rose-700 ring-rose-200/80",

  // Neutral slate
  ORDERED: "bg-slate-100 text-slate-700 ring-slate-200",
  BLOCKED: "bg-slate-100 text-slate-600 ring-slate-200",
  VOID: "bg-slate-100 text-slate-600 ring-slate-200",
  REFUNDED: "bg-slate-100 text-slate-700 ring-slate-200",
};
