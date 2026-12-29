import { useCallback, useEffect, useState } from "react";
import { Eye, RefreshCw, ShieldCheck } from "lucide-react";
import { useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import api from "../../services/api.js";
import { formatDateTime } from "../../utils/formatters.js";

const ROLES = ["ADMIN", "DOCTOR", "STAFF", "PATIENT"];
const ENTITY_TYPES = [
  "Appointment",
  "AppointmentSlot",
  "DoctorSchedule",
  "DiagnosticOrder",
  "DiagnosticTest",
  "Invoice",
  "User",
  "DoctorProfile",
  "Branch",
];

const getActionBadgeClass = (actionName = "") => {
  const act = String(actionName).toUpperCase();
  if (
    act.includes("CANCEL") ||
    act.includes("REFUND") ||
    act.includes("SUSPEND") ||
    act.includes("REJECT") ||
    act.includes("VOID") ||
    act.includes("NO_SHOW")
  ) {
    return "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80";
  }
  if (
    act.includes("DISCOUNT") ||
    act.includes("DELAY") ||
    act.includes("SLOT") ||
    act.includes("SCHEDULE") ||
    act.includes("UPDATE") ||
    act.includes("SAMPLE") ||
    act.includes("COMPLETE")
  ) {
    return "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200/80";
  }
  if (
    act.includes("LOGIN") ||
    act.includes("LOGOUT") ||
    act.includes("PASSWORD")
  ) {
    return "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200";
  }
  if (
    act.includes("BOOK") ||
    act.includes("APPROVE") ||
    act.includes("PUBLISH") ||
    act.includes("PAYMENT") ||
    act.includes("CREATE") ||
    act.includes("REGISTER") ||
    act.includes("ACTIVATE") ||
    act.includes("ONBOARD")
  ) {
    return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/80";
  }
  return "bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200/80";
};

const AuditLogExplorer = () => {
  const { user } = useSelector((state) => state.auth);
  const { branches } = useSelector((state) => state.branch);

  const [branchId, setBranchId] = useState(user?.branchId || "");
  const [actorRole, setActorRole] = useState("");
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/admin/audit-logs", {
        params: {
          ...(branchId ? { branchId } : {}),
          ...(actorRole ? { actorRole } : {}),
          ...(entityType ? { entityType } : {}),
          ...(action.trim() ? { action: action.trim() } : {}),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
          page,
          limit: 20,
        },
      });
      setLogs(res.data?.data?.records || []);
      setPagination(res.data?.data?.pagination || null);
    } catch (_error) {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [branchId, actorRole, entityType, action, startDate, endDate, page]);

  useEffect(() => {
    const timer = setTimeout(loadLogs, 200);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Immutable Audit Log Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Append-only accountability trail for bookings, emergency delays,
            report sign-offs, billing mutations, and user status changes.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
        <select
          value={branchId}
          disabled={Boolean(user?.branchId)}
          onChange={(e) => {
            setBranchId(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={actorRole}
          onChange={(e) => {
            setActorRole(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="">All Actor Roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="">All Entities</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          placeholder="Action (e.g., REFUND)"
          className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
        />

        <input
          type="date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        />

        <input
          type="date"
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      {/* Audit Table */}
      {loading ? (
        <SkeletonCardGrid count={3} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No audit records matched"
          description="Try broadening your action, entity, or date filters."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">Timestamp</th>
                <th className="px-4 py-3.5">Action</th>
                <th className="px-4 py-3.5">Actor</th>
                <th className="px-4 py-3.5">Entity</th>
                <th className="px-4 py-3.5">Branch</th>
                <th className="px-4 py-3.5 text-right">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-600">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-md px-2.5 py-0.5 font-mono text-xs font-semibold ${getActionBadgeClass(
                        log.action
                      )}`}
                    >
                      {log.action}
                    </span>
                    {log.reason && (
                      <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                        {log.reason}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-sm font-semibold text-slate-900">
                      {log.actor?.fullName || "System"}
                    </p>
                    <p className="font-mono text-xs text-slate-500">
                      {log.actorRole}
                      {log.actor?.staffDepartment
                        ? ` · ${log.actor.staffDepartment}`
                        : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-sm font-medium text-slate-800">
                      {log.entityType}
                    </p>
                    <p className="max-w-[160px] truncate font-mono text-xs text-slate-400">
                      {log.entityId}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                    {log.branch?.code || "GLOBAL"}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Before vs After JSON Diff Modal */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Audit Entry · ${selectedLog?.action || ""}`}
        size="xl"
      >
        {selectedLog && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-4 text-xs sm:grid-cols-2">
              <p>
                <span className="font-semibold text-slate-500">Actor:</span>{" "}
                <span className="font-bold text-slate-900">
                  {selectedLog.actor?.fullName || "System"}
                </span>{" "}
                ({selectedLog.actorRole})
              </p>
              <p>
                <span className="font-semibold text-slate-500">Timestamp:</span>{" "}
                <span className="font-mono">
                  {formatDateTime(selectedLog.createdAt)}
                </span>
              </p>
              <p>
                <span className="font-semibold text-slate-500">Entity:</span>{" "}
                <span className="font-mono">
                  {selectedLog.entityType} / {selectedLog.entityId}
                </span>
              </p>
              <p>
                <span className="font-semibold text-slate-500">IP / Branch:</span>{" "}
                <span className="font-mono">
                  {selectedLog.ipAddress || "—"} ·{" "}
                  {selectedLog.branch?.code || "GLOBAL"}
                </span>
              </p>
              {selectedLog.reason && (
                <p className="sm:col-span-2">
                  <span className="font-semibold text-slate-500">Reason:</span>{" "}
                  <span className="text-slate-900">{selectedLog.reason}</span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Before State
                </p>
                <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                  {selectedLog.beforeData
                    ? JSON.stringify(selectedLog.beforeData, null, 2)
                    : "null"}
                </pre>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  After State
                </p>
                <pre className="max-h-72 overflow-auto rounded-xl border border-teal-200 bg-teal-50/40 p-3 font-mono text-xs text-slate-900">
                  {selectedLog.afterData
                    ? JSON.stringify(selectedLog.afterData, null, 2)
                    : "null"}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default AuditLogExplorer;
