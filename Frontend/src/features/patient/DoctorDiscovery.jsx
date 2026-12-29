import { useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  Clock,
  Search,
  Stethoscope,
} from "lucide-react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import api from "../../services/api.js";
import { formatBDT, groupDoctorSchedules } from "../../utils/formatters.js";

const DoctorDiscovery = () => {
  const { branches } = useSelector((state) => state.branch);

  const [branchId, setBranchId] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [doctors, setDoctors] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const fetchDoctors = async () => {
      setLoading(true);
      try {
        const res = await api.get("/appointments/doctors", {
          params: {
            ...(branchId ? { branchId } : {}),
            ...(specialization.trim()
              ? { specialization: specialization.trim() }
              : {}),
            ...(search.trim() ? { search: search.trim() } : {}),
            page,
            limit: 9,
          },
        });
        if (active) {
          setDoctors(res.data?.data?.records || []);
          setPagination(res.data?.data?.pagination || null);
        }
      } catch (_error) {
        if (active) setDoctors([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    const timer = setTimeout(fetchDoctors, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [branchId, specialization, search, page]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">
          Verified Doctor Directory
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Browse specialists across all MediCore branches and book an available
          slot.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setPage(1);
            }}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-800 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          >
            <option value="">All Branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.city})
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          value={specialization}
          onChange={(e) => {
            setSpecialization(e.target.value);
            setPage(1);
          }}
          placeholder="Filter by specialty (e.g., Cardiology)"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
        />

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search doctor name..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <SkeletonCardGrid count={6} />
      ) : doctors.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="No doctors matched your filters"
          description="Try clearing the branch or specialty filter to view all verified specialists."
          action={
            <button
              type="button"
              onClick={() => {
                setBranchId("");
                setSpecialization("");
                setSearch("");
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm transition hover:border-teal-300/80"
            >
              <div>
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/60">
                    <Stethoscope className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-heading text-lg font-semibold text-slate-900">
                      {doc.user?.fullName}
                    </h2>
                    <p className="text-sm font-medium text-teal-700">
                      {doc.specialization}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-700">
                    {doc.bmdcRegistration}
                  </span>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-700">
                    {formatBDT(doc.consultationFee)}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs tabular-nums text-slate-600">
                    {doc.slotDurationMin}m slot
                  </span>
                </div>

                {doc.qualifications?.length > 0 && (
                  <p className="mt-2.5 text-sm text-slate-600">
                    {doc.qualifications.join(" · ")}
                  </p>
                )}

                {doc.schedules?.length > 0 && (
                  <div className="mt-3.5 space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Branch Schedules
                    </p>
                    {groupDoctorSchedules(doc.schedules).map((shift) => (
                      <div
                        key={shift.key}
                        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-slate-600"
                      >
                        <span className="font-medium text-slate-800">
                          {shift.branchName} · {shift.daysLabel}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-slate-600">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {shift.startTime}–{shift.endTime}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 pt-2">
                <Link
                  to={`/patient/book/${doc.id}`}
                  state={{ doctor: doc }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
                >
                  Book Slot
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-sm shadow-xs">
          <span className="text-xs text-slate-500">
            Page{" "}
            <span className="font-mono font-semibold text-slate-800">
              {pagination.currentPage}
            </span>{" "}
            of{" "}
            <span className="font-mono font-semibold text-slate-800">
              {pagination.totalPages}
            </span>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DoctorDiscovery;
