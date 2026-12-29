import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { fetchDiagnosticOrders } from "../../store/slices/diagnosticSlice.js";
import { formatDateTime } from "../../utils/formatters.js";

const ReportApprovalDesk = () => {
  const dispatch = useDispatch();
  const { branches } = useSelector((state) => state.branch);
  const { orders, loading } = useSelector((state) => state.diagnostic);

  const [branchId, setBranchId] = useState("");
  const [search, setSearch] = useState("");
  const [remarksMap, setRemarksMap] = useState({});
  const [reviewingId, setReviewingId] = useState("");

  const loadPendingOrders = useCallback(() => {
    dispatch(
      fetchDiagnosticOrders({
        status: "PENDING_APPROVAL",
        ...(branchId ? { branchId } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        limit: 25,
      })
    );
  }, [dispatch, branchId, search]);

  useEffect(() => {
    const timer = setTimeout(loadPendingOrders, 200);
    return () => clearTimeout(timer);
  }, [loadPendingOrders]);

  const handleReview = async (order, decision) => {
    const remarks = (remarksMap[order.id] || "").trim();

    if (decision === "REJECT" && remarks.length < 5) {
      toast.error(
        "Please provide clinicalRemarks (min 5 characters) when rejecting a report back to the lab."
      );
      return;
    }

    setReviewingId(order.id);
    try {
      await api.patch(`/diagnostics/orders/${order.id}/review`, {
        decision,
        clinicalRemarks: remarks || undefined,
        version: order.version,
      });

      toast.success(
        decision === "APPROVE"
          ? `Report ${order.orderCode} published and patient notified!`
          : `Report ${order.orderCode} returned to lab for re-verification.`
      );
      loadPendingOrders();
    } catch (error) {
      if (error.response?.status === 409) {
        loadPendingOrders();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to submit report review."
        );
      }
    } finally {
      setReviewingId("");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Diagnostic Report Approval Desk
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review lab measurements across branches and sign off to publish
            reports to patients.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPendingOrders}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Queue
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-2">
        <div className="relative">
          <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          >
            <option value="">All Branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order code, sample code, or patient..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      {/* Pending Approvals List */}
      {loading && orders.length === 0 ? (
        <SkeletonCardGrid count={2} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No reports awaiting approval"
          description="All submitted diagnostic orders have been reviewed."
        />
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const results = Array.isArray(order.resultData)
              ? order.resultData
              : [];
            const isBusy = reviewingId === order.id;

            return (
              <div
                key={order.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-teal-800">
                        {order.orderCode}
                      </span>
                      {order.sampleCode && (
                        <span className="rounded bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-700">
                          {order.sampleCode}
                        </span>
                      )}
                      <StatusBadge status={order.status} />
                      <span className="font-mono text-xs text-slate-500">
                        Rev {order.version}
                      </span>
                    </div>

                    <h2 className="mt-2 font-heading text-lg font-bold text-slate-900">
                      {order.test?.name}{" "}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({order.test?.code})
                      </span>
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Patient:{" "}
                      <span className="font-semibold text-slate-900">
                        {order.patient?.user?.fullName}
                      </span>{" "}
                      (<span className="font-mono">{order.patient?.patientCode}</span>)
                      {" · "}
                      {order.branch?.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Processed by {order.processedBy?.fullName || "Lab Staff"} ·
                      Completed {formatDateTime(order.completedAt)}
                    </p>
                  </div>
                </div>

                {order.labNotes && (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900">
                    <span className="font-semibold">Lab Notes:</span>{" "}
                    {order.labNotes}
                  </div>
                )}

                {/* Measurements Table */}
                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Parameter</th>
                        <th className="px-4 py-2.5">Measured Value</th>
                        <th className="px-4 py-2.5">Unit</th>
                        <th className="px-4 py-2.5">Reference Range</th>
                        <th className="px-4 py-2.5">Flag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {results.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {row.parameter}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold tabular-nums text-slate-900">
                            {row.value}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {row.unit || "—"}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                            {row.range || "—"}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={row.flag || "NORMAL"} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Review Remarks & Actions */}
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Clinical Remarks (optional for Approve; required min 5
                      chars for Reject)
                    </label>
                    <textarea
                      rows={2}
                      value={remarksMap[order.id] || ""}
                      onChange={(e) =>
                        setRemarksMap((prev) => ({
                          ...prev,
                          [order.id]: e.target.value,
                        }))
                      }
                      placeholder="Add interpretation, clinical guidance, or reason for lab re-check..."
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(order, "REJECT")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reject to Lab
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(order, "APPROVE")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isBusy ? "Submitting..." : "Approve & Publish"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ReportApprovalDesk;
