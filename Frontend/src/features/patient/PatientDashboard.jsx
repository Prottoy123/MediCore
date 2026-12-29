import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Calendar,
  CreditCard,
  FileText,
  MapPin,
  Plus,
  Stethoscope,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { fetchInvoices } from "../../store/slices/billingSlice.js";
import { fetchDiagnosticOrders } from "../../store/slices/diagnosticSlice.js";
import { formatBDT, formatDateOnly } from "../../utils/formatters.js";
import PrintableReportModal from "./PrintableReportModal.jsx";

const ACTIVE_STATUSES = ["BOOKED", "CHECKED_IN", "IN_CONSULTATION", "RESCHEDULED"];

const PatientDashboard = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { orders } = useSelector((state) => state.diagnostic);
  const { invoices } = useSelector((state) => state.billing);

  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const [selectedReport, setSelectedReport] = useState(null);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/appointments/my", { params: { limit: 30 } });
      setAppointments(res.data?.data?.records || []);
    } catch (_error) {
      setAppointments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAppointments();
    dispatch(fetchDiagnosticOrders({ limit: 20 }));
    dispatch(fetchInvoices({ limit: 25 }));
  }, [dispatch, loadAppointments]);

  const upcomingAppointments = useMemo(
    () => appointments.filter((a) => ACTIVE_STATUSES.includes(a.status)),
    [appointments]
  );

  const pastAppointments = useMemo(
    () => appointments.filter((a) => !ACTIVE_STATUSES.includes(a.status)),
    [appointments]
  );

  const publishedReports = useMemo(
    () => orders.filter((o) => o.status === "PUBLISHED"),
    [orders]
  );

  const totalDue = useMemo(
    () =>
      invoices
        .filter((inv) => inv.status !== "VOID")
        .reduce((sum, inv) => sum + Number(inv.dueAmount || 0), 0),
    [invoices]
  );

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;

    setCancelling(true);
    try {
      await api.patch(`/appointments/${cancelTarget.id}/cancel`, {
        reason: cancelReason.trim() || "Cancelled by patient",
        version: cancelTarget.version,
      });
      toast.success("Appointment cancelled successfully");
      setCancelTarget(null);
      setCancelReason("");
      await Promise.all([loadAppointments(), dispatch(fetchInvoices({ limit: 25 }))]);
    } catch (error) {
      if (error.response?.status === 409) {
        setCancelTarget(null);
        loadAppointments();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to cancel appointment."
        );
      }
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold text-slate-900">
              Welcome, {user?.fullName}
            </h1>
            {user?.patientProfile?.patientCode && (
              <span className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-teal-800">
                {user.patientProfile.patientCode}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Unified cross-branch appointments, live serial tracker, diagnostic
            reports, and billing summary.
          </p>
        </div>

        <Link
          to="/patient/doctors"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Book Appointment
        </Link>
      </div>

      {/* Summary KPIs */}
      {loading ? (
        <SkeletonCardGrid count={3} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title="Upcoming Appointments"
            value={upcomingAppointments.length}
            subtitle="Active across all branches"
            icon={Calendar}
            tone="teal"
          />
          <StatCard
            title="Published Lab Reports"
            value={publishedReports.length}
            subtitle={`${orders.length} total diagnostic orders`}
            icon={FileText}
            tone="emerald"
          />
          <StatCard
            title="Outstanding Counter Due"
            value={formatBDT(totalDue)}
            subtitle="Pay at branch counter upon arrival"
            icon={CreditCard}
            tone={totalDue > 0 ? "amber" : "emerald"}
            mono
          />
        </div>
      )}

      {/* Upcoming & Active Appointments */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-bold text-slate-900">
            Upcoming &amp; Active Appointments
          </h2>
          <Link
            to="/patient/doctors"
            className="text-xs font-semibold text-teal-700 hover:text-teal-800"
          >
            Browse Specialists
          </Link>
        </div>

        {!loading && upcomingAppointments.length === 0 ? (
          <EmptyState
            icon={Stethoscope}
            title="No upcoming appointments"
            description="Find a verified doctor across Uttara, Dhanmondi, or Rajshahi and book a slot."
            action={
              <Link
                to="/patient/doctors"
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Find a Doctor
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {upcomingAppointments.map((apt) => {
              const primaryInvoice = apt.invoices?.[0];
              const canTrack = [
                "BOOKED",
                "CHECKED_IN",
                "IN_CONSULTATION",
              ].includes(apt.status);
              const canCancel = ["BOOKED", "CHECKED_IN"].includes(apt.status);

              return (
                <div
                  key={apt.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-teal-300/80"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {apt.appointmentCode}
                        </span>
                        <span className="rounded-md bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-teal-800">
                          Serial #{apt.serialNumber}
                        </span>
                      </div>
                      <StatusBadge status={apt.status} />
                    </div>

                    <h3 className="mt-3 font-heading text-lg font-bold text-slate-900">
                      {apt.doctor?.user?.fullName}
                    </h3>
                    <p className="text-sm font-medium text-teal-700">
                      {apt.doctor?.specialization}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {apt.branch?.name}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {formatDateOnly(apt.appointmentDate)} ·{" "}
                        {apt.slot?.startTime}–{apt.slot?.endTime}
                      </span>
                    </div>

                    {apt.delayMinutes > 0 && (
                      <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
                        Schedule delayed by +{apt.delayMinutes} minutes
                      </p>
                    )}

                    {primaryInvoice && (
                      <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <span className="text-slate-600">
                          Invoice{" "}
                          <span className="font-mono font-semibold text-slate-800">
                            {primaryInvoice.invoiceNumber}
                          </span>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatBDT(primaryInvoice.dueAmount)} due
                          </span>
                          <StatusBadge status={primaryInvoice.status} />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {canTrack && (
                      <Link
                        to={`/patient/queue/${apt.id}`}
                        state={{ appointment: apt }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
                      >
                        <Activity className="h-3.5 w-3.5" />
                        Track Live Queue
                      </Link>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(apt)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Published Reports */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-bold text-slate-900">
            Recent Published Reports
          </h2>
          <Link
            to="/patient/reports"
            className="text-xs font-semibold text-teal-700 hover:text-teal-800"
          >
            Open Reports Vault
          </Link>
        </div>

        {publishedReports.length === 0 ? (
          <div className="rounded-xl border border-slate-200/80 bg-white p-6 text-sm text-slate-500 shadow-xs">
            No published diagnostic reports yet. Track in-progress tests in the{" "}
            <Link
              to="/patient/reports"
              className="font-semibold text-teal-700 hover:underline"
            >
              Reports Vault
            </Link>
            .
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {publishedReports.slice(0, 4).map((order) => (
              <div
                key={order.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {order.orderCode}
                    </span>
                    <StatusBadge status={order.status} />
                  </div>
                  <p className="mt-1 truncate font-heading text-sm font-bold text-slate-900">
                    {order.test?.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {order.branch?.name} · Published{" "}
                    {formatDateOnly(order.publishedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReport(order)}
                  className="shrink-0 rounded-lg border border-teal-700 px-3 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
                >
                  View Report
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Past Appointments History */}
      {pastAppointments.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-lg font-bold text-slate-900">
            Visit History
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pastAppointments.slice(0, 8).map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {apt.appointmentCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {apt.doctor?.user?.fullName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {apt.doctor?.specialization}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {apt.branch?.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                      {formatDateOnly(apt.appointmentDate)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={apt.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Cancel Appointment Modal */}
      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => {
          setCancelTarget(null);
          setCancelReason("");
        }}
        title="Cancel Appointment"
        size="sm"
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <p className="text-sm text-slate-600">
            Cancel appointment{" "}
            <span className="font-mono font-semibold text-slate-900">
              {cancelTarget?.appointmentCode}
            </span>{" "}
            with{" "}
            <span className="font-semibold text-slate-900">
              {cancelTarget?.doctor?.user?.fullName}
            </span>
            ? This will reopen the slot for other patients.
          </p>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Reason (optional)
            </label>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g., Rescheduling for another date"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Keep Appointment
            </button>
            <button
              type="submit"
              disabled={cancelling}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {cancelling ? "Cancelling..." : "Confirm Cancel"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Report Modal */}
      <PrintableReportModal
        isOpen={Boolean(selectedReport)}
        onClose={() => setSelectedReport(null)}
        order={selectedReport}
      />
    </div>
  );
};

export default PatientDashboard;
