import { useEffect, useMemo, useRef, useState } from "react";
import { CreditCard, Receipt, Wallet } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader, { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { fetchInvoices } from "../../store/slices/billingSlice.js";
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

const PatientBilling = () => {
  const dispatch = useDispatch();
  const { invoices, pagination, loading } = useSelector(
    (state) => state.billing
  );

  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const selectedInvoiceIdRef = useRef(null);

  useEffect(() => {
    dispatch(
      fetchInvoices({
        ...(statusFilter ? { status: statusFilter } : {}),
        page,
        limit: 10,
      })
    );
  }, [dispatch, statusFilter, page]);

  const totals = useMemo(() => {
    return invoices
      .filter((inv) => inv.status !== "VOID")
      .reduce(
        (acc, inv) => {
          acc.net += Number(inv.netAmount || 0);
          acc.paid += Number(inv.paidAmount || 0) - Number(inv.refundedAmount || 0);
          acc.due += Number(inv.dueAmount || 0);
          return acc;
        },
        { net: 0, paid: 0, due: 0 }
      );
  }, [invoices]);

  const handleOpenDetails = async (inv) => {
    selectedInvoiceIdRef.current = inv.id;
    setSelectedInvoice(inv);
    setDetailLoading(true);
    try {
      const res = await api.get(`/billing/invoices/${inv.id}`);
      if (selectedInvoiceIdRef.current === inv.id && res.data?.data) {
        setSelectedInvoice(res.data.data);
      }
    } catch (_error) {
      // Keep initial list invoice if refresh fails
    } finally {
      if (selectedInvoiceIdRef.current === inv.id) {
        setDetailLoading(false);
      }
    }
  };

  const handleCloseDetails = () => {
    selectedInvoiceIdRef.current = null;
    setSelectedInvoice(null);
    setDetailLoading(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">
          My Billing &amp; Counter Receipts
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Review consultation and lab invoices across all branches. Counter
          settlements happen at branch reception.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Billed"
          value={formatBDT(totals.net)}
          icon={Receipt}
          tone="teal"
          mono
        />
        <StatCard
          title="Total Paid (Net)"
          value={formatBDT(totals.paid)}
          icon={Wallet}
          tone="emerald"
          mono
        />
        <StatCard
          title="Outstanding Counter Due"
          value={formatBDT(totals.due)}
          icon={CreditCard}
          tone={totals.due > 0 ? "rose" : "emerald"}
          mono
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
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

      {/* Invoices Table */}
      {loading ? (
        <SkeletonCardGrid count={3} />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No invoices found"
          description="Invoices generated from appointments or diagnostic orders will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">Invoice</th>
                <th className="px-4 py-3.5">Branch</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Net</th>
                <th className="px-4 py-3.5 text-right">Paid</th>
                <th className="px-4 py-3.5 text-right">Due</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5">
                    <p className="font-mono text-sm font-bold text-slate-900">
                      {inv.invoiceNumber}
                    </p>
                    <p className="text-xs text-slate-500">
                      {inv.items?.length || 0} item(s)
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-sm text-slate-700">
                    {inv.branch?.name}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-sm tabular-nums text-slate-600">
                    {formatDateOnly(inv.createdAt)}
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
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleOpenDetails(inv)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
                    >
                      Details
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

      {/* Invoice & Receipt Modal */}
      <Modal
        isOpen={Boolean(selectedInvoice)}
        onClose={handleCloseDetails}
        title={`Invoice ${selectedInvoice?.invoiceNumber || ""}`}
        size="lg"
      >
        {detailLoading && !selectedInvoice?.items ? (
          <Loader label="Loading invoice details..." />
        ) : (
          selectedInvoice && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-4 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">
                    {selectedInvoice.branch?.name}
                  </p>
                  <p className="text-slate-500">
                    Issued {formatDateTime(selectedInvoice.createdAt)}
                  </p>
                </div>
                <StatusBadge status={selectedInvoice.status} />
              </div>

              {/* Line Items */}
              <div>
                <h3 className="font-heading text-sm font-bold text-slate-900">
                  Line Items
                </h3>
                <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200/80">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Description</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedInvoice.items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-mono text-xs text-slate-600">
                            {item.itemType}
                          </td>
                          <td className="px-3 py-2 text-slate-800">
                            {item.description}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {item.quantity}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatBDT(item.totalPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals Summary */}
              <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatBDT(selectedInvoice.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Discount{" "}
                    {selectedInvoice.discountReason
                      ? `(${selectedInvoice.discountReason})`
                      : ""}
                  </span>
                  <span className="font-mono tabular-nums text-amber-700">
                    -{formatBDT(selectedInvoice.discountAmount)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 font-semibold text-slate-900">
                  <span>Net Payable</span>
                  <span className="font-mono tabular-nums">
                    {formatBDT(selectedInvoice.netAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Paid</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatBDT(selectedInvoice.paidAmount)}
                  </span>
                </div>
                {Number(selectedInvoice.refundedAmount) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Refunded</span>
                    <span className="font-mono tabular-nums text-rose-700">
                      -{formatBDT(selectedInvoice.refundedAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                  <span>Remaining Due</span>
                  <span className="font-mono tabular-nums text-rose-700">
                    {formatBDT(selectedInvoice.dueAmount)}
                  </span>
                </div>
              </div>

              {/* Payment & Refund Transactions */}
              <div>
                <h3 className="font-heading text-sm font-bold text-slate-900">
                  Payment &amp; Refund History
                </h3>
                {!selectedInvoice.transactions?.length ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No counter transactions recorded yet.
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200/80">
                    {selectedInvoice.transactions.map((txn) => (
                      <div
                        key={txn.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-slate-900">
                            {txn.transactionCode} · {txn.type} ({txn.channel})
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatDateTime(txn.createdAt)}
                            {txn.note ? ` · ${txn.note}` : ""}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums ${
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

export default PatientBilling;
