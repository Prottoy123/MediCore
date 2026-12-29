import { useCallback, useEffect, useState } from "react";
import {
  FlaskConical,
  Microscope,
  Plus,
  RefreshCw,
  Search,
  Send,
  TestTube2,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { fetchDiagnosticOrders } from "../../store/slices/diagnosticSlice.js";
import { formatDateTime } from "../../utils/formatters.js";

const STATUS_TABS = [
  { key: "", label: "All Branch Orders" },
  { key: "ORDERED", label: "Ordered" },
  { key: "SAMPLE_COLLECTED", label: "Sample Collected" },
  { key: "IN_LAB", label: "In Lab" },
  { key: "PENDING_APPROVAL", label: "Pending Approval" },
  { key: "PUBLISHED", label: "Published" },
];

const VALID_FLAGS = ["NORMAL", "HIGH", "LOW", "CRITICAL"];

const buildInitialRows = (order) => {
  if (Array.isArray(order?.resultData) && order.resultData.length > 0) {
    return order.resultData.map((r) => ({
      parameter: r.parameter || "",
      value: r.value || "",
      unit: r.unit || "",
      range: r.range || "",
      flag: r.flag || "NORMAL",
    }));
  }

  const refObj = order?.test?.referenceRanges;
  if (refObj && typeof refObj === "object" && !Array.isArray(refObj)) {
    const entries = Object.entries(refObj);
    if (entries.length > 0) {
      return entries.map(([param, refVal]) => ({
        parameter: param,
        value: "",
        unit: "",
        range: String(refVal),
        flag: "NORMAL",
      }));
    }
  }

  return [{ parameter: "", value: "", unit: "", range: "", flag: "NORMAL" }];
};

const LabPipelineDesk = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { orders, pagination, loading } = useSelector(
    (state) => state.diagnostic
  );

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState("");

  // Result Submission Modal state (IN_LAB -> PENDING_APPROVAL)
  const [resultTarget, setResultTarget] = useState(null);
  const [resultRows, setResultRows] = useState([]);
  const [labNotes, setLabNotes] = useState("");
  const [submittingResults, setSubmittingResults] = useState(false);

  const loadOrders = useCallback(() => {
    dispatch(
      fetchDiagnosticOrders({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        page,
        limit: 12,
      })
    );
  }, [dispatch, statusFilter, search, page]);

  useEffect(() => {
    const timer = setTimeout(loadOrders, 200);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  const handleStepProgress = async (order, nextStatus) => {
    setBusyId(order.id);
    try {
      const res = await api.patch(`/diagnostics/orders/${order.id}/status`, {
        status: nextStatus,
        version: order.version,
      });
      const updated = res.data?.data;
      toast.success(
        nextStatus === "SAMPLE_COLLECTED"
          ? `Sample collected (${updated?.sampleCode || "code assigned"})`
          : `Order ${order.orderCode} moved to ${nextStatus.replace(/_/g, " ")}`
      );
      loadOrders();
    } catch (error) {
      if (error.response?.status === 409) {
        loadOrders();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to progress diagnostic order."
        );
      }
    } finally {
      setBusyId("");
    }
  };

  const openResultsModal = (order) => {
    setResultTarget(order);
    setResultRows(buildInitialRows(order));
    setLabNotes(order.labNotes || "");
  };

  const handleRowChange = (index, field, val) => {
    setResultRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: val } : row))
    );
  };

  const handleSubmitResults = async (e) => {
    e.preventDefault();
    if (!resultTarget) return;

    const cleanRows = resultRows.map((row) => ({
      parameter: row.parameter.trim(),
      value: row.value.trim(),
      unit: row.unit.trim(),
      range: row.range.trim(),
      flag: row.flag || "NORMAL",
    }));

    if (
      cleanRows.length === 0 ||
      cleanRows.some((r) => !r.parameter || !r.value)
    ) {
      toast.error("Every measurement row requires both parameter and value.");
      return;
    }

    setSubmittingResults(true);
    try {
      await api.patch(`/diagnostics/orders/${resultTarget.id}/status`, {
        status: "PENDING_APPROVAL",
        version: resultTarget.version,
        resultData: cleanRows,
        labNotes: labNotes.trim() || undefined,
      });
      toast.success(
        `Results for ${resultTarget.orderCode} submitted for doctor approval.`
      );
      setResultTarget(null);
      loadOrders();
    } catch (error) {
      if (error.response?.status === 409) {
        setResultTarget(null);
        loadOrders();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to submit lab results."
        );
      }
    } finally {
      setSubmittingResults(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Diagnostic Lab Pipeline
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Specimen collection, lab analysis, and measurement submission for{" "}
            <span className="font-semibold text-slate-700">
              {user?.branch?.name || "your branch"}
            </span>
            . Reports require doctor sign-off before publishing.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOrders}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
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
            placeholder="Search order code, sample code, or patient..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      {/* Orders List */}
      {loading && orders.length === 0 ? (
        <SkeletonCardGrid count={3} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="No diagnostic orders found"
          description="Branch lab orders matching your selected stage will appear here."
        />
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const isBusy = busyId === order.id;

            return (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-teal-800">
                      {order.orderCode}
                    </span>
                    {order.sampleCode && (
                      <span className="rounded bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                        {order.sampleCode}
                      </span>
                    )}
                    <StatusBadge status={order.status} />
                    <span className="font-mono text-xs text-slate-500">
                      Rev {order.version}
                    </span>
                  </div>

                  <h2 className="font-heading text-lg font-bold text-slate-900">
                    {order.test?.name}{" "}
                    <span className="font-mono text-xs font-normal text-slate-500">
                      ({order.test?.sampleType})
                    </span>
                  </h2>

                  <p className="text-sm text-slate-600">
                    Patient:{" "}
                    <span className="font-semibold text-slate-900">
                      {order.patient?.user?.fullName}
                    </span>{" "}
                    (<span className="font-mono">{order.patient?.patientCode}</span>
                    ) · Ordered {formatDateTime(order.createdAt)}
                  </p>

                  {order.clinicalRemarks && order.status === "IN_LAB" && (
                    <p className="mt-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs text-rose-800">
                      Returned by reviewer: {order.clinicalRemarks}
                    </p>
                  )}
                </div>

                {/* Strict State Machine Actions (NO Publish button for Lab Staff) */}
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {order.status === "ORDERED" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleStepProgress(order, "SAMPLE_COLLECTED")
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                    >
                      <TestTube2 className="h-3.5 w-3.5" />
                      {isBusy ? "Collecting..." : "Collect Sample"}
                    </button>
                  )}

                  {order.status === "SAMPLE_COLLECTED" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStepProgress(order, "IN_LAB")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                    >
                      <Microscope className="h-3.5 w-3.5" />
                      {isBusy ? "Starting..." : "Start Lab Test"}
                    </button>
                  )}

                  {order.status === "IN_LAB" && (
                    <button
                      type="button"
                      onClick={() => openResultsModal(order)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-800"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Submit Results for Approval
                    </button>
                  )}
                </div>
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

      {/* Structured Measurements Modal */}
      <Modal
        isOpen={Boolean(resultTarget)}
        onClose={() => setResultTarget(null)}
        title={`Submit Lab Results · ${resultTarget?.orderCode || ""}`}
        size="xl"
      >
        <form onSubmit={handleSubmitResults} className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 bg-[#F3F6F5] px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">
              {resultTarget?.test?.name}
            </span>{" "}
            · Patient:{" "}
            <span className="font-semibold">
              {resultTarget?.patient?.user?.fullName}
            </span>{" "}
            (<span className="font-mono text-xs">{resultTarget?.patient?.patientCode}</span>)
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Parameter Measurements
              </p>
              <button
                type="button"
                onClick={() =>
                  setResultRows((prev) => [
                    ...prev,
                    {
                      parameter: "",
                      value: "",
                      unit: "",
                      range: "",
                      flag: "NORMAL",
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Parameter
              </button>
            </div>

            <div className="hidden grid-cols-12 gap-2 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid">
              <span className="col-span-3">Parameter</span>
              <span className="col-span-2">Value *</span>
              <span className="col-span-2">Unit</span>
              <span className="col-span-2">Reference Range</span>
              <span className="col-span-2">Flag</span>
              <span className="col-span-1 text-right">Remove</span>
            </div>

            <div className="space-y-2">
              {resultRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:items-center"
                >
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500 sm:hidden">
                      Parameter
                    </label>
                    <input
                      type="text"
                      placeholder="Parameter *"
                      value={row.parameter}
                      onChange={(e) =>
                        handleRowChange(idx, "parameter", e.target.value)
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500 sm:hidden">
                      Value *
                    </label>
                    <input
                      type="text"
                      placeholder="Value *"
                      value={row.value}
                      onChange={(e) =>
                        handleRowChange(idx, "value", e.target.value)
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500 sm:hidden">
                      Unit
                    </label>
                    <input
                      type="text"
                      placeholder="Unit"
                      value={row.unit}
                      onChange={(e) =>
                        handleRowChange(idx, "unit", e.target.value)
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500 sm:hidden">
                      Reference Range
                    </label>
                    <input
                      type="text"
                      placeholder="Ref. Range"
                      value={row.range}
                      onChange={(e) =>
                        handleRowChange(idx, "range", e.target.value)
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-500 sm:hidden">
                      Flag
                    </label>
                    <select
                      value={row.flag}
                      onChange={(e) =>
                        handleRowChange(idx, "flag", e.target.value)
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-800"
                    >
                      {VALID_FLAGS.map((flag) => (
                        <option key={flag} value={flag}>
                          {flag}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={resultRows.length <= 1}
                    onClick={() =>
                      setResultRows((prev) =>
                        prev.filter((_, rIdx) => rIdx !== idx)
                      )
                    }
                    className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 sm:col-span-1"
                    aria-label="Remove row"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Lab Notes (optional)
            </label>
            <textarea
              rows={2}
              value={labNotes}
              onChange={(e) => setLabNotes(e.target.value)}
              placeholder="Any specimen or analyzer observations..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setResultTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingResults}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {submittingResults ? "Submitting..." : "Send for Doctor Approval"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default LabPipelineDesk;
