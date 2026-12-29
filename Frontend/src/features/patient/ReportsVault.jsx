import { useEffect, useState } from "react";
import {
  Check,
  FileText,
  FlaskConical,
  Lock,
  Printer,
  Search,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { fetchDiagnosticOrders } from "../../store/slices/diagnosticSlice.js";
import { formatDateOnly } from "../../utils/formatters.js";
import PrintableReportModal from "./PrintableReportModal.jsx";

const PIPELINE_STEPS = [
  { key: "ORDERED", label: "Ordered" },
  { key: "SAMPLE_COLLECTED", label: "Sample Collected" },
  { key: "IN_LAB", label: "In Lab" },
  { key: "PENDING_APPROVAL", label: "Pending Approval" },
  { key: "PUBLISHED", label: "Published" },
];

const STATUS_TABS = [
  { key: "", label: "All" },
  { key: "ORDERED", label: "Ordered" },
  { key: "SAMPLE_COLLECTED", label: "Sample Collected" },
  { key: "IN_LAB", label: "In Lab" },
  { key: "PENDING_APPROVAL", label: "Pending Approval" },
  { key: "PUBLISHED", label: "Published" },
  { key: "CANCELLED", label: "Cancelled" },
];

const ReportsVault = () => {
  const dispatch = useDispatch();
  const { orders, pagination, loading } = useSelector(
    (state) => state.diagnostic
  );

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      dispatch(
        fetchDiagnosticOrders({
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
          page,
          limit: 10,
        })
      );
    }, 200);
    return () => clearTimeout(timer);
  }, [dispatch, statusFilter, search, page]);

  const getStepIndex = (status) =>
    PIPELINE_STEPS.findIndex((step) => step.key === status);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">
          Cross-Branch Reports Vault
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Track sample processing across all MediCore centers and print
          pathologist-verified reports.
        </p>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key || "ALL"}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-teal-700 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search order code, sample code, or test..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      {/* Orders List */}
      {loading ? (
        <SkeletonCardGrid count={4} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="No diagnostic orders found"
          description="Lab orders placed by doctors or branch staff will appear here."
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isPublished = order.status === "PUBLISHED";
            const isCancelled = order.status === "CANCELLED";
            const currentStepIdx = getStepIndex(order.status);

            return (
              <div
                key={order.id}
                className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {order.orderCode}
                      </span>
                      {order.sampleCode && (
                        <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-700">
                          Sample: {order.sampleCode}
                        </span>
                      )}
                      <StatusBadge status={order.status} />
                    </div>

                    <h2 className="mt-2 font-heading text-lg font-semibold text-slate-900">
                      {order.test?.name}{" "}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({order.test?.code})
                      </span>
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {order.branch?.name} · Ordered{" "}
                      {formatDateOnly(order.createdAt)}
                      {isPublished && order.publishedAt
                        ? ` · Published ${formatDateOnly(order.publishedAt)}`
                        : ""}
                    </p>
                  </div>

                  {isPublished ? (
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      View / Print Report
                    </button>
                  ) : !isCancelled ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                      Awaiting Verification
                    </span>
                  ) : null}
                </div>

                {/* 5-Stage Progress Stepper for In-Flight Orders */}
                {!isPublished && !isCancelled && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                      {PIPELINE_STEPS.map((step, idx) => {
                        const completed = idx <= currentStepIdx;
                        const active = idx === currentStepIdx;
                        return (
                          <div
                            key={step.key}
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                              active
                                ? "border-teal-600 bg-teal-50/80 font-semibold text-teal-900"
                                : completed
                                  ? "border-emerald-200 bg-emerald-50/60 font-medium text-emerald-800"
                                  : "border-slate-200/80 bg-slate-50/80 text-slate-400"
                            }`}
                          >
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                completed
                                  ? "bg-teal-700 text-white"
                                  : "bg-slate-200 text-slate-500"
                              }`}
                            >
                              {idx < currentStepIdx ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                idx + 1
                              )}
                            </span>
                            <span className="truncate">{step.label}</span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-2.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <FileText className="h-3.5 w-3.5 text-slate-400" />
                      Draft lab measurements stay hidden until signed off by an
                      authorized pathologist.
                    </p>
                  </div>
                )}
              </div>
            );
          })}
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

      <PrintableReportModal
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
      />
    </div>
  );
};

export default ReportsVault;
