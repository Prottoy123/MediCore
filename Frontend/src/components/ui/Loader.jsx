import { Loader2 } from "lucide-react";

export const SkeletonBlock = ({ className = "h-24 w-full" }) => (
  <div
    className={`animate-pulse rounded-xl border border-slate-200/60 bg-slate-200/60 ${className}`}
  />
);

export const SkeletonCardGrid = ({ count = 3 }) => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
      >
        <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200" />
        <div className="mt-3 h-7 w-32 animate-pulse rounded bg-slate-200" />
        <div className="mt-2 h-3 w-40 animate-pulse rounded bg-slate-100" />
      </div>
    ))}
  </div>
);

const Loader = ({ label = "Loading...", fullScreen = false }) => {
  const wrapperClass = fullScreen
    ? "flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F3F6F5]"
    : "flex flex-col items-center justify-center gap-2 py-12";

  return (
    <div className={wrapperClass}>
      <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
      {label && <p className="text-sm text-slate-500">{label}</p>}
    </div>
  );
};

export default Loader;
