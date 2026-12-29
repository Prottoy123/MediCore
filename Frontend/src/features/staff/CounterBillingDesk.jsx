import { useCallback, useEffect, useRef, useState } from "react";
import {
  Banknote,
  CreditCard,
  Eye,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader, { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import PatientLookupInput from "../../components/ui/PatientLookupInput.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import {
  fetchBillingSummary,
  fetchInvoices,
} from "../../store/slices/billingSlice.js";
import {
  formatBDT,
  formatDateOnly,
  formatDateTime,
} from "../../utils/formatters.js";

const STATUS_TABS = [
  { key: "", label: "All" },
  { key: "UNPAID", label: "Unpaid" },
  { key: "PARTIALLY_PAID", label: "Partially Paid" },
  { key: "PAID", label: "Paid" },
  { key: "REFUNDED", label: "Refunded" },
  { key: "VOID", label: "Void" },
];

const PAYMENT_CHANNELS = ["CASH", "CARD_POS", "MFS_COUNTER"];
const ITEM_TYPES = ["CONSULTATION", "DIAGNOSTIC_TEST", "OTHER"];

const generateIdempotencyKey = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const CounterBillingDesk = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { branches } = useSelector((state) => state.branch);
  const { invoices, summary, pagination, loading, error } = useSelector(
    (state) => state.billing
  );

  // Strict RBAC guard matching Backend: GET /billing/summary, PATCH /discount, POST /refund
  // are restricted to ADMIN and STAFF[FINANCE, OPERATIONS] (NOT FRONT_DESK)
  const canViewFinancialControls =
    user?.role === "ADMIN" ||
    ["FINANCE", "OPERATIONS"].includes(user?.staffDepartment);

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Create Invoice Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    patientCode: "",
    branchId: user?.branchId || "",
    discountAmount: "0",
    discountReason: "",
    items: [
      { itemType: "OTHER", description: "", quantity: 1, unitPrice: "" },
    ],
  });
  const [creatingInvoice, setCreatingInvoice] = useState(false);

  // Collect Payment Modal
  const [payTarget, setPayTarget] = useState(null);
  const [payAmount, setPayAmount] = useState("");
  const [payChannel, setPayChannel] = useState("CASH");
  const [payNote, setPayNote] = useState("");
  const [payIdempotencyKey, setPayIdempotencyKey] = useState("");
  const [paying, setPaying] = useState(false);

  // Apply Discount Modal (FINANCE / OPERATIONS / ADMIN)
  const [discountTarget, setDiscountTarget] = useState(null);
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [applyingDiscount, setApplyingDiscount] = useState(false);

  // Process Refund Modal (FINANCE / OPERATIONS / ADMIN)
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundChannel, setRefundChannel] = useState("CASH");
  const [refundReason, setRefundReason] = useState("");
  const [processingRefund, setProcessingRefund] = useState(false);

  // Invoice Details Modal (all counter/finance staff)
  const [detailTarget, setDetailTarget] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailTargetIdRef = useRef(null);

  const handleOpenDetails = async (inv) => {
    detailTargetIdRef.current = inv.id;
    setDetailTarget(inv);
    setDetailLoading(true);
    try {
      const res = await api.get(`/billing/invoices/${inv.id}`);
      if (detailTargetIdRef.current === inv.id && res.data?.data) {
        setDetailTarget(res.data.data);
      }
    } catch (_error) {
      // Fall back to row invoice snapshot if refresh fails
    } finally {
      if (detailTargetIdRef.current === inv.id) {
        setDetailLoading(false);
      }
    }
  };

  const handleCloseDetails = () => {
    detailTargetIdRef.current = null;
    setDetailTarget(null);
    setDetailLoading(false);
  };

  const loadBillingData = useCallback(() => {
    dispatch(
      fetchInvoices({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        page,
        limit: 12,
      })
    );
    if (canViewFinancialControls) {
      dispatch(fetchBillingSummary());
    }
  }, [dispatch, statusFilter, search, page, canViewFinancialControls]);

  useEffect(() => {
    const timer = setTimeout(loadBillingData, 200);
    return () => clearTimeout(timer);
  }, [loadBillingData]);

  useEffect(() => {
    if (!createForm.branchId && (user?.branchId || branches.length > 0)) {
      setCreateForm((prev) => ({
        ...prev,
        branchId: user?.branchId || branches[0]?.id || "",
      }));
    }
  }, [user?.branchId, branches, createForm.branchId]);

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    if (!createForm.patientCode.trim()) {
      toast.error("Patient code is required.");
      return;
    }

    const validItems = createForm.items.map((item) => ({
      itemType: item.itemType,
      description: item.description.trim(),
      quantity: parseInt(item.quantity, 10) || 1,
      unitPrice: Number(item.unitPrice),
    }));

    if (
      validItems.some(
        (i) => i.description.length < 2 || Number.isNaN(i.unitPrice) || i.unitPrice < 0
      )
    ) {
      toast.error("Every invoice item needs a description and valid unit price.");
      return;
    }

    const parsedDiscount = Number(createForm.discountAmount || 0);
    if (parsedDiscount > 0 && createForm.discountReason.trim().length < 3) {
      toast.error("Discount reason (min 3 characters) is required.");
      return;
    }

    setCreatingInvoice(true);
    try {
      const res = await api.post("/billing/invoices", {
        patientCode: createForm.patientCode.trim().toUpperCase(),
        ...(user?.role === "ADMIN" ? { branchId: createForm.branchId } : {}),
        items: validItems,
        discountAmount: parsedDiscount,
        ...(parsedDiscount > 0
          ? { discountReason: createForm.discountReason.trim() }
          : {}),
      });
      const created = res.data?.data;
      toast.success(`Invoice ${created?.invoiceNumber} created`);
      setCreateOpen(false);
      setCreateForm({
        patientCode: "",
        branchId: user?.branchId || branches[0]?.id || "",
        discountAmount: "0",
        discountReason: "",
        items: [
          { itemType: "OTHER", description: "", quantity: 1, unitPrice: "" },
        ],
      });
      loadBillingData();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to create invoice."
      );
    } finally {
      setCreatingInvoice(false);
    }
  };

  const openPayModal = (inv) => {
    setPayTarget(inv);
    setPayAmount(String(inv.dueAmount ?? ""));
    setPayChannel("CASH");
    setPayNote("");
    setPayIdempotencyKey(generateIdempotencyKey());
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    if (!payTarget) return;

    const amt = Number(payAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      toast.error("Payment amount must be greater than 0.");
      return;
    }

    setPaying(true);
    try {
      await api.post(`/billing/invoices/${payTarget.id}/pay`, {
        amount: amt,
        channel: payChannel,
        note: payNote.trim() || undefined,
        version: payTarget.version,
        idempotencyKey: payIdempotencyKey,
      });
      toast.success(`Payment of ${formatBDT(amt)} recorded`);
      setPayTarget(null);
      loadBillingData();
    } catch (error) {
      if (error.response?.status === 409) {
        setPayTarget(null);
        loadBillingData();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to record payment."
        );
      }
    } finally {
      setPaying(false);
    }
  };

  const handleDiscountSubmit = async (e) => {
    e.preventDefault();
    if (!discountTarget) return;

    const amt = Number(discountAmount);
    if (Number.isNaN(amt) || amt < 0) {
      toast.error("Discount amount must be 0 or greater.");
      return;
    }
    if (amt > 0 && discountReason.trim().length < 3) {
      toast.error("A discount reason (min 3 characters) is required.");
      return;
    }

    setApplyingDiscount(true);
    try {
      await api.patch(`/billing/invoices/${discountTarget.id}/discount`, {
        discountAmount: amt,
        reason: discountReason.trim(),
        version: discountTarget.version,
      });
      toast.success(`Discount updated for ${discountTarget.invoiceNumber}`);
      setDiscountTarget(null);
      loadBillingData();
    } catch (error) {
      if (error.response?.status === 409) {
        setDiscountTarget(null);
        loadBillingData();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to apply discount."
        );
      }
    } finally {
      setApplyingDiscount(false);
    }
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;

    const amt = Number(refundAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      toast.error("Refund amount must be greater than 0.");
      return;
    }
    if (refundReason.trim().length < 5) {
      toast.error("Refund reason (min 5 characters) is required.");
      return;
    }

    setProcessingRefund(true);
    try {
      await api.post(`/billing/invoices/${refundTarget.id}/refund`, {
        amount: amt,
        channel: refundChannel,
        reason: refundReason.trim(),
        version: refundTarget.version,
      });
      toast.success(`Refund of ${formatBDT(amt)} processed`);
      setRefundTarget(null);
      loadBillingData();
    } catch (error) {
      if (error.response?.status === 409) {
        setRefundTarget(null);
        loadBillingData();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to process refund."
        );
      }
    } finally {
      setProcessingRefund(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Counter Billing &amp; Settlement Desk
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Collect counter payments (Cash, Card POS, MFS) and manage invoices
            for {user?.branch?.name || "your branch"}.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={loadBillingData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Invoice
          </button>
        </div>
      </div>

      {/* Financial Summary Cards (STRICTLY for ADMIN, FINANCE, OPERATIONS — never FRONT_DESK) */}
      {canViewFinancialControls && summary?.totals && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Billed"
            value={formatBDT(summary.totals.netBilled)}
            subtitle={`${summary.totals.invoiceCount} active invoices`}
            icon={Receipt}
            tone="teal"
            mono
          />
          <StatCard
            title="Net Collected"
            value={formatBDT(summary.totals.netCollected)}
            subtitle={`Discounts: ${formatBDT(summary.totals.totalDiscount)}`}
            icon={Wallet}
            tone="emerald"
            mono
          />
          <StatCard
            title="Outstanding Due"
            value={formatBDT(summary.totals.outstandingDue)}
            icon={CreditCard}
            tone={summary.totals.outstandingDue > 0 ? "amber" : "emerald"}
            mono
          />
          <StatCard
            title="Total Refunded"
            value={formatBDT(summary.totals.totalRefunded)}
            icon={Banknote}
            tone="rose"
            mono
          />
        </div>
      )}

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
            placeholder="Search invoice number or patient..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      {/* Invoices Table */}
      {loading && invoices.length === 0 ? (
        <SkeletonCardGrid count={3} />
      ) : error && invoices.length === 0 ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
          Failed to load invoices: {error}
        </div>
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No invoices found"
          description="Invoices matching your filter will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">Invoice</th>
                <th className="px-4 py-3.5">Patient</th>
                <th className="px-4 py-3.5 text-right">Net</th>
                <th className="px-4 py-3.5 text-right">Paid</th>
                <th className="px-4 py-3.5 text-right">Due</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => {
                const canPay = ["UNPAID", "PARTIALLY_PAID"].includes(
                  inv.status
                );
                const canDiscount =
                  canViewFinancialControls &&
                  !["PAID", "REFUNDED", "VOID"].includes(inv.status);
                const maxRefundable =
                  Number(inv.paidAmount || 0) - Number(inv.refundedAmount || 0);
                const canRefund =
                  canViewFinancialControls &&
                  inv.status !== "VOID" &&
                  maxRefundable > 0;

                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-mono text-sm font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {formatDateOnly(inv.createdAt)} · Rev {inv.version}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">
                        {inv.patient?.user?.fullName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {inv.patient?.patientCode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {formatBDT(inv.netAmount)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm tabular-nums text-emerald-700">
                      {formatBDT(inv.paidAmount)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-bold tabular-nums text-rose-700">
                      {formatBDT(inv.dueAmount)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(inv)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </button>
                        {canPay && (
                          <button
                            type="button"
                            onClick={() => openPayModal(inv)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            Collect
                          </button>
                        )}
                        {canDiscount && (
                          <button
                            type="button"
                            onClick={() => {
                              setDiscountTarget(inv);
                              setDiscountAmount(String(inv.discountAmount || 0));
                              setDiscountReason(inv.discountReason || "");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                          >
                            <Percent className="h-3.5 w-3.5" />
                            Discount
                          </button>
                        )}
                        {canRefund && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundTarget(inv);
                              setRefundAmount(String(maxRefundable));
                              setRefundChannel("CASH");
                              setRefundReason("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Refund
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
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

      {/* Create Counter Invoice Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Counter Invoice"
        size="lg"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <PatientLookupInput
            selectedCode={createForm.patientCode}
            onSelectPatient={(patient) =>
              setCreateForm((prev) => ({
                ...prev,
                patientCode: patient.patientCode,
              }))
            }
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Patient Code *
              </label>
              <input
                type="text"
                value={createForm.patientCode}
                onChange={(e) =>
                  setCreateForm((prev) => ({
                    ...prev,
                    patientCode: e.target.value,
                  }))
                }
                placeholder="e.g., MC-PT-1001"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                required
              />
            </div>

            {user?.role === "ADMIN" && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Branch *
                </label>
                <select
                  value={createForm.branchId}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      branchId: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  required
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Invoice Items
              </p>
              <button
                type="button"
                onClick={() =>
                  setCreateForm((prev) => ({
                    ...prev,
                    items: [
                      ...prev.items,
                      {
                        itemType: "OTHER",
                        description: "",
                        quantity: 1,
                        unitPrice: "",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>

            {createForm.items.map((item, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-xl border border-slate-200 bg-[#F3F6F5]/60 p-3.5"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Item Type
                    </label>
                    <select
                      value={item.itemType}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          items: prev.items.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, itemType: e.target.value }
                              : row
                          ),
                        }))
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
                    >
                      {ITEM_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t.replace(/_/g, " ")}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-8">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Description *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Nebulization & consumables"
                      value={item.description}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          items: prev.items.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, description: e.target.value }
                              : row
                          ),
                        }))
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Quantity
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      placeholder="1"
                      value={item.quantity}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          items: prev.items.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, quantity: e.target.value }
                              : row
                          ),
                        }))
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                      required
                    />
                  </div>

                  <div className="sm:col-span-6">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Unit Price (৳ BDT) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={item.unitPrice}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          items: prev.items.map((row, rIdx) =>
                            rIdx === idx
                              ? { ...row, unitPrice: e.target.value }
                              : row
                          ),
                        }))
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums"
                      required
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={createForm.items.length <= 1}
                      onClick={() =>
                        setCreateForm((prev) => ({
                          ...prev,
                          items: prev.items.filter((_, rIdx) => rIdx !== idx),
                        }))
                      }
                      className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="sm:hidden">Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {canViewFinancialControls && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Initial Discount (৳)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={createForm.discountAmount}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      discountAmount: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Discount Reason
                </label>
                <input
                  type="text"
                  value={createForm.discountReason}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      discountReason: e.target.value,
                    }))
                  }
                  placeholder="Required if discount > 0"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingInvoice}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {creatingInvoice ? "Creating..." : "Create Invoice"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Collect Payment Modal */}
      <Modal
        isOpen={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Collect Payment · ${payTarget?.invoiceNumber || ""}`}
        size="sm"
      >
        <form onSubmit={handlePaySubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200/80 bg-[#F3F6F5] p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Outstanding Due</span>
              <span className="font-mono font-bold tabular-nums text-rose-700">
                {formatBDT(payTarget?.dueAmount)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Amount (৳ BDT) *
            </label>
            <input
              type="number"
              min="0.01"
              max={Number(payTarget?.dueAmount || 0)}
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Counter Channel *
            </label>
            <select
              value={payChannel}
              onChange={(e) => setPayChannel(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {PAYMENT_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Note (optional)
            </label>
            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="e.g., Counter deposit / receipt reference"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setPayTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={paying}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {paying ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Apply Discount Modal */}
      <Modal
        isOpen={Boolean(discountTarget)}
        onClose={() => setDiscountTarget(null)}
        title={`Apply Discount · ${discountTarget?.invoiceNumber || ""}`}
        size="sm"
      >
        <form onSubmit={handleDiscountSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Discount Amount (৳ BDT) *
            </label>
            <input
              type="number"
              min="0"
              max={Number(discountTarget?.subtotal || 0)}
              step="0.01"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Mandatory Reason *
            </label>
            <textarea
              rows={2}
              value={discountReason}
              onChange={(e) => setDiscountReason(e.target.value)}
              placeholder="e.g., Senior citizen courtesy discount"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setDiscountTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={applyingDiscount}
              className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {applyingDiscount ? "Updating..." : "Apply Discount"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Process Refund Modal */}
      <Modal
        isOpen={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={`Process Refund · ${refundTarget?.invoiceNumber || ""}`}
        size="sm"
      >
        <form onSubmit={handleRefundSubmit} className="space-y-4">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            Max refundable:{" "}
            <span className="font-mono font-bold tabular-nums">
              {formatBDT(
                Number(refundTarget?.paidAmount || 0) -
                  Number(refundTarget?.refundedAmount || 0)
              )}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Refund Amount (৳ BDT) *
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Refund Channel *
            </label>
            <select
              value={refundChannel}
              onChange={(e) => setRefundChannel(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {PAYMENT_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Mandatory Refund Reason * (min 5 chars)
            </label>
            <textarea
              rows={2}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Explain why refund is issued..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setRefundTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={processingRefund}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {processingRefund ? "Processing..." : "Confirm Refund"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Staff Invoice Details Modal */}
      <Modal
        isOpen={Boolean(detailTarget)}
        onClose={handleCloseDetails}
        title={`Invoice Details · ${detailTarget?.invoiceNumber || ""}`}
        size="lg"
      >
        {detailLoading && !detailTarget?.items ? (
          <Loader label="Loading invoice details..." />
        ) : (
          detailTarget && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-4 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">
                    {detailTarget.patient?.user?.fullName || "Patient"}{" "}
                    <span className="font-mono text-xs text-slate-500">
                      ({detailTarget.patient?.patientCode})
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {detailTarget.branch?.name} · Issued{" "}
                    {formatDateTime(detailTarget.createdAt)} · Rev{" "}
                    {detailTarget.version}
                  </p>
                </div>
                <StatusBadge status={detailTarget.status} />
              </div>

              <div>
                <h3 className="font-heading text-base font-semibold text-slate-900">
                  Line Items
                </h3>
                <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200/80">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5">Type</th>
                        <th className="px-3.5 py-2.5">Description</th>
                        <th className="px-3.5 py-2.5 text-right">Qty</th>
                        <th className="px-3.5 py-2.5 text-right">Unit Price</th>
                        <th className="px-3.5 py-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detailTarget.items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-slate-600">
                            {item.itemType}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {item.description}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                            {item.quantity}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {formatBDT(item.unitPrice)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatBDT(item.totalPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatBDT(detailTarget.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Discount{" "}
                    {detailTarget.discountReason
                      ? `(${detailTarget.discountReason})`
                      : ""}
                  </span>
                  <span className="font-mono tabular-nums text-amber-700">
                    -{formatBDT(detailTarget.discountAmount)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
                  <span>Net Payable</span>
                  <span className="font-mono tabular-nums">
                    {formatBDT(detailTarget.netAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Paid</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatBDT(detailTarget.paidAmount)}
                  </span>
                </div>
                {Number(detailTarget.refundedAmount) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Refunded</span>
                    <span className="font-mono tabular-nums text-rose-700">
                      -{formatBDT(detailTarget.refundedAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Remaining Due</span>
                  <span className="font-mono tabular-nums text-rose-700">
                    {formatBDT(detailTarget.dueAmount)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="font-heading text-base font-semibold text-slate-900">
                  Payment &amp; Refund History
                </h3>
                {!detailTarget.transactions?.length ? (
                  <p className="mt-2 text-sm text-slate-500">
                    No counter transactions recorded yet.
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                    {detailTarget.transactions.map((txn) => (
                      <div
                        key={txn.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <div>
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {txn.transactionCode} · {txn.type} ({txn.channel})
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatDateTime(txn.createdAt)}
                            {txn.recordedBy?.fullName
                              ? ` · By ${txn.recordedBy.fullName}`
                              : ""}
                            {txn.note ? ` · ${txn.note}` : ""}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-sm font-bold tabular-nums ${
                            txn.type === "REFUND"
                              ? "text-rose-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {txn.type === "REFUND" ? "-" : "+"}
                          {formatBDT(txn.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </Modal>
    </div>
  );
};

export default CounterBillingDesk;
