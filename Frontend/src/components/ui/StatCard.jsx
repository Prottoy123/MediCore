const TONE_MAP = {
  teal: "bg-teal-50 text-teal-700 ring-teal-200/70",
  sky: "bg-sky-50 text-sky-700 ring-sky-200/70",
  amber: "bg-amber-50 text-amber-700 ring-amber-200/70",
  rose: "bg-rose-50 text-rose-700 ring-rose-200/70",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  slate: "bg-slate-100 text-slate-700 ring-slate-200/70",
};

const StatCard = ({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "teal",
  mono = false,
}) => {
  const iconStyle = TONE_MAP[tone] || TONE_MAP.teal;

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm transition hover:border-slate-300/80">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {title}
          </p>
          <p
            className={`mt-2 text-3xl font-bold tracking-tight text-slate-900 ${
              mono ? "font-mono tabular-nums" : "font-heading tabular-nums"
            }`}
          >
            {value}
          </p>
          {subtitle && (
            <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
          )}
        </div>
        {Icon && (
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${iconStyle}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
};

export default StatCard;
