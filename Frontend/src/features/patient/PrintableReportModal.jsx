import { useEffect } from "react";
import { Printer, ShieldCheck } from "lucide-react";
import Modal from "../../components/ui/Modal.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { formatDateOnly, formatDateTime } from "../../utils/formatters.js";

const PrintableReportModal = ({ isOpen, onClose, order }) => {
  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove("printing-report");
    };
    window.addEventListener("afterprint", cleanup);
    return () => {
      cleanup();
      window.removeEventListener("afterprint", cleanup);
    };
  }, []);

  if (!order) return null;

  const handlePrint = () => {
    document.body.classList.add("printing-report");
    window.print();
    setTimeout(() => {
      document.body.classList.remove("printing-report");
    }, 500);
  };

  const results = Array.isArray(order.resultData) ? order.resultData : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Diagnostic Report · ${order.orderCode}`}
      size="xl"
    >
      <div className="space-y-6">
        {/* Top Action Bar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F3F6F5] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            <span>Clinically verified &amp; published digital report</span>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>

        {/* Printable Letterhead */}
        <div className="border-b-2 border-teal-700 pb-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <p className="font-heading text-xl font-extrabold tracking-tight text-teal-800">
                MediCore Diagnostics
              </p>
              <p className="text-sm font-semibold text-slate-900">
                {order.branch?.name} ({order.branch?.code})
              </p>
              <p className="text-xs text-slate-600">
                {order.branch?.address}, {order.branch?.city}
              </p>
              <p className="font-mono text-xs text-slate-600">
                Tel: {order.branch?.phone}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Report Status
              </p>
              <StatusBadge status={order.status} className="mt-1" />
              <p className="mt-2 font-mono text-xs text-slate-600">
                Order: {order.orderCode}
              </p>
              {order.sampleCode && (
                <p className="font-mono text-xs text-slate-600">
                  Sample: {order.sampleCode}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Patient & Specimen Details */}
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-4 text-xs sm:grid-cols-2">
          <div className="space-y-1.5">
            <p>
              <span className="font-semibold text-slate-600">Patient:</span>{" "}
              <span className="font-bold text-slate-900">
                {order.patient?.user?.fullName}
              </span>
            </p>
            <p>
              <span className="font-semibold text-slate-600">Patient ID:</span>{" "}
              <span className="font-mono font-bold text-teal-800">
                {order.patient?.patientCode}
              </span>
            </p>
            <p>
              <span className="font-semibold text-slate-600">
                Gender / Blood:
              </span>{" "}
              <span className="text-slate-800">
                {order.patient?.gender || "—"} ·{" "}
                {order.patient?.bloodGroup || "—"}
              </span>
            </p>
          </div>
          <div className="space-y-1.5">
            <p>
              <span className="font-semibold text-slate-600">Investigation:</span>{" "}
              <span className="font-bold text-slate-900">
                {order.test?.name} ({order.test?.code})
              </span>
            </p>
            <p>
              <span className="font-semibold text-slate-600">
                Sample Collected:
              </span>{" "}
              <span className="font-mono text-slate-800">
                {formatDateTime(order.sampleCollectedAt)}
              </span>
            </p>
            <p>
              <span className="font-semibold text-slate-600">
                Published Date:
              </span>{" "}
              <span className="font-mono text-slate-800">
                {formatDateOnly(order.publishedAt)}
              </span>
            </p>
          </div>
        </div>

        {/* Structured Measurement Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200/80">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Parameter</th>
                <th className="px-4 py-3">Result</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3">Reference Range</th>
                <th className="px-4 py-3">Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {results.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-xs text-slate-500"
                  >
                    No structured parameter rows attached.
                  </td>
                </tr>
              ) : (
                results.map((row, idx) => (
                  <tr key={`${row.parameter}-${idx}`}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {row.parameter}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold tabular-nums text-slate-900">
                      {row.value}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {row.unit || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {row.range || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.flag || "NORMAL"} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Clinical Remarks */}
        {order.clinicalRemarks && (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Clinical Remarks
            </p>
            <p className="mt-1 text-sm text-slate-800">
              {order.clinicalRemarks}
            </p>
          </div>
        )}

        {/* Pathologist / Doctor Signature */}
        <div className="flex flex-col justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-600 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs text-slate-500">
              Electronically verified &amp; signed off via MediCore Diagnostic
              Pipeline
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-heading text-sm font-bold text-slate-900">
              {order.approvedBy?.fullName || "Authorized Reviewer"}
            </p>
            {order.approvedBy?.doctorProfile?.qualifications?.length > 0 && (
              <p className="text-xs text-slate-600">
                {order.approvedBy.doctorProfile.qualifications.join(", ")}
              </p>
            )}
            {order.approvedBy?.doctorProfile?.bmdcRegistration && (
              <p className="font-mono text-xs font-semibold text-teal-800">
                BM&amp;DC: {order.approvedBy.doctorProfile.bmdcRegistration}
              </p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default PrintableReportModal;
