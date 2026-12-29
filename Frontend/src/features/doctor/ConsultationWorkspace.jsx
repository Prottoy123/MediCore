import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  History,
  Play,
  Plus,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useParams } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader from "../../components/ui/Loader.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { fetchDiagnosticTests } from "../../store/slices/diagnosticSlice.js";
import { formatBDT, formatDateOnly } from "../../utils/formatters.js";
import PatientHistoryDrawer from "./PatientHistoryDrawer.jsx";

const ConsultationWorkspace = () => {
  const { appointmentId } = useParams();
  const location = useLocation();
  const dispatch = useDispatch();

  const { tests } = useSelector((state) => state.diagnostic);

  const [appointment, setAppointment] = useState(
    location.state?.appointment || null
  );
  const [loading, setLoading] = useState(!location.state?.appointment);
  const [doctorNotes, setDoctorNotes] = useState(
    location.state?.appointment?.doctorNotes || ""
  );
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [selectedTestId, setSelectedTestId] = useState("");
  const [labNotes, setLabNotes] = useState("");
  const [orderingLab, setOrderingLab] = useState(false);
  const [placedOrders, setPlacedOrders] = useState([]);

  const [historyOpen, setHistoryOpen] = useState(false);

  // Hydrate cleanly via /appointments/my?limit=100 (there is no GET /appointments/:id endpoint)
  const hydrateAppointment = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/appointments/my", {
        params: { limit: 100 },
      });
      const records = res.data?.data?.records || [];
      const matched = records.find((a) => a.id === appointmentId) || null;
      setAppointment(matched);
      if (matched?.doctorNotes !== undefined) {
        setDoctorNotes(matched.doctorNotes || "");
      }
    } catch (_error) {
      setAppointment(null);
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    if (!appointment) {
      hydrateAppointment();
    }
  }, [appointment, hydrateAppointment]);

  useEffect(() => {
    if (tests.length === 0) {
      dispatch(fetchDiagnosticTests());
    }
  }, [dispatch, tests.length]);

  useEffect(() => {
    if (!selectedTestId && tests.length > 0) {
      setSelectedTestId(tests[0].id);
    }
  }, [tests, selectedTestId]);

  const handleStatusTransition = async (nextStatus) => {
    if (!appointment) return;
    setUpdatingStatus(true);
    try {
      const payload = {
        status: nextStatus,
        version: appointment.version,
        ...(nextStatus === "COMPLETED"
          ? { doctorNotes: doctorNotes.trim() }
          : {}),
      };
      const res = await api.patch(
        `/appointments/${appointment.id}/status`,
        payload
      );
      const updated = res.data?.data;
      setAppointment((prev) => ({
        ...prev,
        ...updated,
        patient: prev.patient,
        slot: prev.slot,
        branch: prev.branch,
      }));
      toast.success(`Appointment marked as ${nextStatus.replace(/_/g, " ")}`);
    } catch (error) {
      if (error.response?.status === 409) {
        hydrateAppointment();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to update visit status."
        );
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleOrderDiagnostic = async (e) => {
    e.preventDefault();
    if (!selectedTestId) {
      toast.error("Please select a diagnostic test.");
      return;
    }

    const patientId = appointment?.patientId || appointment?.patient?.id;
    if (!patientId || !appointment?.branchId) {
      toast.error("Patient or branch reference missing for this visit.");
      return;
    }

    setOrderingLab(true);
    try {
      const res = await api.post("/diagnostics/orders", {
        patientId,
        testId: selectedTestId,
        branchId: appointment.branchId,
        appointmentId: appointment.id,
        labNotes: labNotes.trim() || undefined,
      });

      const { order, invoice } = res.data?.data || {};
      if (order) {
        setPlacedOrders((prev) => [{ order, invoice }, ...prev]);
      }
      setLabNotes("");
      toast.success(
        `Lab order ${order?.orderCode || ""} created with counter invoice ${invoice?.invoiceNumber || ""}`
      );
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to place diagnostic order."
      );
    } finally {
      setOrderingLab(false);
    }
  };

  if (loading) {
    return <Loader label="Loading consultation workspace..." />;
  }

  if (!appointment) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Appointment not found"
        description="Unable to load this consultation record."
        action={
          <Link
            to="/doctor/queue"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Queue
          </Link>
        }
      />
    );
  }

  const patientName =
    appointment.patient?.user?.fullName ||
    appointment.patient?.fullName ||
    "Patient";
  const patientCode = appointment.patient?.patientCode;
  const patientIdentifier =
    appointment.patientId || appointment.patient?.id || patientCode;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            to="/doctor/queue"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Queue
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-bold text-slate-900">
              {patientName}
            </h1>
            {patientCode && (
              <span className="rounded-md bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-bold text-teal-800 ring-1 ring-teal-200">
                {patientCode}
              </span>
            )}
            <StatusBadge status={appointment.status} />
            <span className="font-mono text-xs text-slate-500">
              Rev {appointment.version}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-slate-500">
            {appointment.appointmentCode} · Serial #{appointment.serialNumber} ·{" "}
            {formatDateOnly(appointment.appointmentDate)} ·{" "}
            {appointment.branch?.name}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-teal-700 bg-white px-4 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
          >
            <History className="h-4 w-4" />
            View Cross-Branch History
          </button>

          {appointment.status === "CHECKED_IN" && (
            <button
              type="button"
              disabled={updatingStatus}
              onClick={() => handleStatusTransition("IN_CONSULTATION")}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              Start Consultation
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Clinical Notes & Complete Visit */}
        <div className="space-y-5 rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Chief Complaint
            </p>
            <p className="mt-1 text-sm text-slate-800">
              {appointment.chiefComplaint || "No complaint recorded at booking."}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Doctor Consultation Notes &amp; Assessment
            </label>
            <textarea
              rows={7}
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              disabled={appointment.status === "COMPLETED"}
              placeholder="Document clinical findings, vitals, diagnosis, and prescription advice..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50 disabled:text-slate-600"
            />
          </div>

          {appointment.status === "IN_CONSULTATION" && (
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => handleStatusTransition("COMPLETED")}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {updatingStatus ? "Completing..." : "Complete Visit"}
              </button>
            </div>
          )}

          {appointment.status === "BOOKED" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Patient has not been checked in at Front Desk yet. Check-in is
              required before starting consultation.
            </p>
          )}
        </div>

        {/* Order Diagnostic Test Panel */}
        <div className="space-y-5 rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <FlaskConical className="h-5 w-5 text-teal-700" />
            <h2 className="font-heading text-base font-bold text-slate-900">
              Order Diagnostic Test
            </h2>
          </div>

          <form onSubmit={handleOrderDiagnostic} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Test from Catalog
              </label>
              <select
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                {tests.map((test) => (
                  <option key={test.id} value={test.id}>
                    {test.name} ({test.code}) — {formatBDT(test.price)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Lab Instructions (optional)
              </label>
              <textarea
                rows={2}
                value={labNotes}
                onChange={(e) => setLabNotes(e.target.value)}
                placeholder="e.g., Fasting 12h sample required"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <button
              type="submit"
              disabled={orderingLab || !selectedTestId}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {orderingLab ? "Ordering..." : "Order Diagnostic Test"}
            </button>
          </form>

          {placedOrders.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Ordered This Session
              </p>
              {placedOrders.map(({ order, invoice }) => (
                <div
                  key={order.id}
                  className="rounded-xl border border-slate-200 bg-[#F3F6F5] p-3.5 text-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-teal-800">
                      {order.orderCode}
                    </span>
                    <StatusBadge status={order.status} />
                  </div>
                  <p className="mt-1 font-semibold text-slate-900">
                    {order.test?.name}
                  </p>
                  {invoice && (
                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                      Invoice: {invoice.invoiceNumber} (
                      {formatBDT(invoice.dueAmount)})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <PatientHistoryDrawer
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        identifier={patientIdentifier}
      />
    </div>
  );
};

export default ConsultationWorkspace;
