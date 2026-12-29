import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Calendar,
  CheckCircle2,
  FlaskConical,
  Plus,
  RefreshCw,
  UserCheck,
  Users,
  UserX,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import PatientLookupInput from "../../components/ui/PatientLookupInput.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { joinQueueRoom, leaveQueueRoom } from "../../hooks/useSocket.js";
import api from "../../services/api.js";
import { fetchDiagnosticTests } from "../../store/slices/diagnosticSlice.js";
import { fetchLiveQueue } from "../../store/slices/queueSlice.js";
import { formatBDT, getLocalTodayDate } from "../../utils/formatters.js";

const FrontDeskQueue = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { activeQueue, needsOperationalRefresh, loading } = useSelector(
    (state) => state.queue
  );
  const { tests } = useSelector((state) => state.diagnostic);

  const branchId = user?.branchId || user?.branch?.id;

  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [selectedDate, setSelectedDate] = useState(getLocalTodayDate());
  const [busyId, setBusyId] = useState("");

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  // Walk-in Booking Modal state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInPatientCode, setWalkInPatientCode] = useState("");
  const [walkInDoctorId, setWalkInDoctorId] = useState("");
  const [walkInDate, setWalkInDate] = useState(getLocalTodayDate());
  const [walkInSlots, setWalkInSlots] = useState([]);
  const [walkInSlotId, setWalkInSlotId] = useState("");
  const [walkInComplaint, setWalkInComplaint] = useState("");
  const [walkInSlotsLoading, setWalkInSlotsLoading] = useState(false);
  const [walkInSubmitting, setWalkInSubmitting] = useState(false);

  // Quick Diagnostic Order Modal state
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderPatientCode, setOrderPatientCode] = useState("");
  const [orderTestId, setOrderTestId] = useState("");
  const [orderLabNotes, setOrderLabNotes] = useState("");
  const [orderSubmitting, setOrderSubmitting] = useState(false);

  // Load verified doctors serving this branch
  useEffect(() => {
    if (!branchId) {
      setDoctorsLoading(false);
      return undefined;
    }
    let active = true;
    const loadDoctors = async () => {
      setDoctorsLoading(true);
      try {
        const res = await api.get("/appointments/doctors", {
          params: { branchId, limit: 100 },
        });
        const payload = res.data?.data;
        const list = Array.isArray(payload) ? payload : payload?.records || [];
        if (active) {
          setDoctors(list);
          if (list.length > 0) {
            setSelectedDoctorId((prev) => prev || list[0].id);
            setWalkInDoctorId((prev) => prev || list[0].id);
          }
        }
      } catch (_error) {
        if (active) setDoctors([]);
      } finally {
        if (active) setDoctorsLoading(false);
      }
    };
    loadDoctors();
    return () => {
      active = false;
    };
  }, [branchId]);

  useEffect(() => {
    if (tests.length === 0) {
      dispatch(fetchDiagnosticTests());
    }
  }, [dispatch, tests.length]);

  useEffect(() => {
    if (!orderTestId && tests.length > 0) {
      setOrderTestId(tests[0].id);
    }
  }, [tests, orderTestId]);

  const refreshQueue = useCallback(() => {
    if (!branchId || !selectedDoctorId || !selectedDate) return;
    dispatch(
      fetchLiveQueue({
        branchId,
        doctorId: selectedDoctorId,
        date: selectedDate,
      })
    );
  }, [dispatch, branchId, selectedDoctorId, selectedDate]);

  useEffect(() => {
    if (!branchId || !selectedDoctorId || !selectedDate) return undefined;
    refreshQueue();
    joinQueueRoom(branchId, selectedDoctorId, selectedDate);
    return () => {
      leaveQueueRoom(branchId, selectedDoctorId, selectedDate);
    };
  }, [refreshQueue, branchId, selectedDoctorId, selectedDate]);

  useEffect(() => {
    if (needsOperationalRefresh) {
      refreshQueue();
    }
  }, [needsOperationalRefresh, refreshQueue]);

  // Fetch available slots when Walk-In modal doctor or date changes
  useEffect(() => {
    if (!walkInOpen || !branchId || !walkInDoctorId || !walkInDate) return undefined;
    let active = true;
    const loadWalkInSlots = async () => {
      setWalkInSlotsLoading(true);
      setWalkInSlotId("");
      try {
        const res = await api.get("/appointments/slots", {
          params: {
            doctorId: walkInDoctorId,
            branchId,
            date: walkInDate,
            onlyAvailable: true,
          },
        });
        if (active) {
          const list = res.data?.data || [];
          setWalkInSlots(list);
          if (list.length > 0) setWalkInSlotId(list[0].id);
        }
      } catch (_error) {
        if (active) setWalkInSlots([]);
      } finally {
        if (active) setWalkInSlotsLoading(false);
      }
    };
    loadWalkInSlots();
    return () => {
      active = false;
    };
  }, [walkInOpen, branchId, walkInDoctorId, walkInDate]);

  const handleStatusUpdate = async (item, nextStatus) => {
    setBusyId(item.appointmentId);
    try {
      await api.patch(`/appointments/${item.appointmentId}/status`, {
        status: nextStatus,
        version: item.version,
      });
      toast.success(
        `Serial #${item.serialNumber} marked ${nextStatus.replace(/_/g, " ")}`
      );
      refreshQueue();
    } catch (error) {
      if (error.response?.status === 409) {
        refreshQueue();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to update appointment status."
        );
      }
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusyId(cancelTarget.appointmentId);
    try {
      await api.patch(`/appointments/${cancelTarget.appointmentId}/cancel`, {
        reason: cancelReason.trim() || "Cancelled by front desk",
        version: cancelTarget.version,
      });
      toast.success(`Appointment ${cancelTarget.appointmentCode} cancelled`);
      setCancelTarget(null);
      setCancelReason("");
      refreshQueue();
    } catch (error) {
      if (error.response?.status === 409) {
        setCancelTarget(null);
        refreshQueue();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to cancel appointment."
        );
      }
    } finally {
      setBusyId("");
    }
  };

  const handleWalkInSubmit = async (e) => {
    e.preventDefault();
    if (!walkInPatientCode.trim() || !walkInSlotId) {
      toast.error("Patient code and an available slot are required.");
      return;
    }

    setWalkInSubmitting(true);
    try {
      const res = await api.post("/appointments/book", {
        slotId: walkInSlotId,
        patientCode: walkInPatientCode.trim().toUpperCase(),
        chiefComplaint: walkInComplaint.trim() || undefined,
      });
      const { appointment, invoice } = res.data?.data || {};
      toast.success(
        `Walk-in booked: ${appointment?.appointmentCode} (Serial #${appointment?.serialNumber}) · Invoice ${invoice?.invoiceNumber} (${formatBDT(invoice?.dueAmount)})`
      );
      setWalkInOpen(false);
      setWalkInPatientCode("");
      setWalkInComplaint("");
      if (walkInDoctorId === selectedDoctorId && walkInDate === selectedDate) {
        refreshQueue();
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to book walk-in appointment."
      );
    } finally {
      setWalkInSubmitting(false);
    }
  };

  const handleQuickOrderSubmit = async (e) => {
    e.preventDefault();
    if (!orderPatientCode.trim() || !orderTestId) {
      toast.error("Patient code and test selection are required.");
      return;
    }

    setOrderSubmitting(true);
    try {
      const res = await api.post("/diagnostics/orders", {
        patientCode: orderPatientCode.trim().toUpperCase(),
        testId: orderTestId,
        branchId,
        labNotes: orderLabNotes.trim() || undefined,
      });
      const { order, invoice } = res.data?.data || {};
      toast.success(
        `Order ${order?.orderCode} & invoice ${invoice?.invoiceNumber} created`
      );
      setOrderOpen(false);
      setOrderPatientCode("");
      setOrderLabNotes("");
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to create diagnostic order."
      );
    } finally {
      setOrderSubmitting(false);
    }
  };

  const queueItems = activeQueue?.queue || [];
  const counts = activeQueue?.counts || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Front Desk Queue &amp; Walk-In Desk
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Check in arriving patients, book walk-ins, and create counter lab
            orders for {user?.branch?.name || "your branch"}.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setOrderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Order Lab Test
          </button>
          <button
            type="button"
            onClick={() => setWalkInOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Walk-In Booking
          </button>
        </div>
      </div>

      {/* Doctor & Date Filter */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="min-w-[220px] flex-1">
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Branch Doctor
          </label>
          <select
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          >
            {doctorsLoading ? (
              <option value="">Loading branch doctors...</option>
            ) : doctors.length === 0 ? (
              <option value="">No scheduled doctors in branch</option>
            ) : (
              doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.user?.fullName} ({doc.specialization})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Date
          </label>
          <div className="relative mt-1.5">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={refreshQueue}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* KPIs */}
      {loading && !activeQueue ? (
        <SkeletonCardGrid count={4} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Current Serial"
            value={`#${activeQueue?.currentServingSerial ?? 0}`}
            icon={Activity}
            tone="teal"
            mono
          />
          <StatCard
            title="Waiting / Booked"
            value={counts.waiting ?? 0}
            icon={Users}
            tone="sky"
            mono
          />
          <StatCard
            title="Checked In"
            value={counts.checkedIn ?? 0}
            icon={UserCheck}
            tone="amber"
            mono
          />
          <StatCard
            title="Completed"
            value={counts.completed ?? 0}
            icon={CheckCircle2}
            tone="emerald"
            mono
          />
        </div>
      )}

      {/* Queue Table */}
      {!loading && queueItems.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No appointments scheduled"
          description="Use Walk-In Booking above or generate daily slots first."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">Serial</th>
                <th className="px-4 py-3.5">Patient</th>
                <th className="px-4 py-3.5">Time</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Reception Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queueItems.map((item) => {
                const isBusy = busyId === item.appointmentId;
                const canCheckIn = item.status === "BOOKED";
                const canNoShowOrCancel = ["BOOKED", "CHECKED_IN"].includes(
                  item.status
                );

                return (
                  <tr key={item.appointmentId || item.serialNumber}>
                    <td className="px-4 py-3">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 font-mono text-xs font-bold tabular-nums text-teal-800">
                        #{item.serialNumber}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {item.patient?.fullName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {item.patient?.patientCode} · {item.patient?.phone} ·{" "}
                        {item.appointmentCode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-sm tabular-nums text-slate-600">
                      {item.startTime} – {item.endTime}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={item.status} />
                        <span className="font-mono text-xs text-slate-500">
                          Rev {item.version ?? 1}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canCheckIn && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStatusUpdate(item, "CHECKED_IN")
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Check In
                          </button>
                        )}
                        {canNoShowOrCancel && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleStatusUpdate(item, "NO_SHOW")
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-60"
                            >
                              <UserX className="h-3.5 w-3.5" />
                              No-Show
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setCancelTarget(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          </>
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

      {/* Cancel Modal */}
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
            for{" "}
            <span className="font-semibold text-slate-900">
              {cancelTarget?.patient?.fullName}
            </span>
            ?
          </p>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Keep
            </button>
            <button
              type="submit"
              disabled={Boolean(busyId)}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              Confirm Cancel
            </button>
          </div>
        </form>
      </Modal>

      {/* Walk-In Booking Modal */}
      <Modal
        isOpen={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        title="Walk-In Patient Booking"
        size="md"
      >
        <form onSubmit={handleWalkInSubmit} className="space-y-4">
          <PatientLookupInput
            selectedCode={walkInPatientCode}
            onSelectPatient={(patient) =>
              setWalkInPatientCode(patient.patientCode)
            }
          />

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Unified Patient Code *
            </label>
            <input
              type="text"
              value={walkInPatientCode}
              onChange={(e) => setWalkInPatientCode(e.target.value)}
              placeholder="e.g., MC-PT-1001"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Doctor
              </label>
              <select
                value={walkInDoctorId}
                onChange={(e) => setWalkInDoctorId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              >
                {doctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.user?.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Date
              </label>
              <input
                type="date"
                min={getLocalTodayDate()}
                value={walkInDate}
                onChange={(e) => setWalkInDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Available Slot *
            </label>
            <select
              value={walkInSlotId}
              onChange={(e) => setWalkInSlotId(e.target.value)}
              disabled={walkInSlotsLoading || walkInSlots.length === 0}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            >
              {walkInSlotsLoading ? (
                <option value="">Loading available slots...</option>
              ) : walkInSlots.length === 0 ? (
                <option value="">No available slots for this date</option>
              ) : (
                walkInSlots.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    #{slot.serialNumber} · {slot.startTime} – {slot.endTime}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Chief Complaint (optional)
            </label>
            <input
              type="text"
              value={walkInComplaint}
              onChange={(e) => setWalkInComplaint(e.target.value)}
              placeholder="Brief reason for visit"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setWalkInOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={walkInSubmitting || !walkInSlotId}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {walkInSubmitting ? "Booking..." : "Book Walk-In"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Diagnostic Order Modal */}
      <Modal
        isOpen={orderOpen}
        onClose={() => setOrderOpen(false)}
        title="Counter Diagnostic Test Order"
        size="md"
      >
        <form onSubmit={handleQuickOrderSubmit} className="space-y-4">
          <PatientLookupInput
            selectedCode={orderPatientCode}
            onSelectPatient={(patient) =>
              setOrderPatientCode(patient.patientCode)
            }
          />

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Patient Code *
            </label>
            <input
              type="text"
              value={orderPatientCode}
              onChange={(e) => setOrderPatientCode(e.target.value)}
              placeholder="e.g., MC-PT-1001"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Diagnostic Test *
            </label>
            <select
              value={orderTestId}
              onChange={(e) => setOrderTestId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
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
              Lab Notes (optional)
            </label>
            <textarea
              rows={2}
              value={orderLabNotes}
              onChange={(e) => setOrderLabNotes(e.target.value)}
              placeholder="Sample collection instructions"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setOrderOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={orderSubmitting}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {orderSubmitting ? "Creating..." : "Create Order & Invoice"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default FrontDeskQueue;
