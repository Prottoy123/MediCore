import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Receipt,
  Stethoscope,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useParams } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader from "../../components/ui/Loader.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import {
  fetchAvailableSlots,
  removeBookedSlotOptimistically,
} from "../../store/slices/queueSlice.js";
import {
  formatBDT,
  formatDateOnly,
  getLocalTodayDate,
} from "../../utils/formatters.js";

const BookAppointment = () => {
  const { doctorId } = useParams();
  const location = useLocation();
  const dispatch = useDispatch();

  const { branches } = useSelector((state) => state.branch);
  const { availableSlots, loading: slotsLoading } = useSelector(
    (state) => state.queue
  );

  const [doctor, setDoctor] = useState(location.state?.doctor || null);
  const [doctorLoading, setDoctorLoading] = useState(!location.state?.doctor);

  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [selectedDate, setSelectedDate] = useState(getLocalTodayDate());
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [booking, setBooking] = useState(false);
  const [bookingResult, setBookingResult] = useState(null);

  // Hydrate doctor details if user navigated directly to /patient/book/:doctorId
  useEffect(() => {
    if (doctor) return;
    let active = true;
    const loadDoctor = async () => {
      setDoctorLoading(true);
      try {
        const res = await api.get("/appointments/doctors", {
          params: { limit: 100 },
        });
        const payload = res.data?.data;
        const list = Array.isArray(payload) ? payload : payload?.records || [];
        const matched = list.find((d) => d.id === doctorId) || null;
        if (active) setDoctor(matched);
      } catch (_error) {
        if (active) setDoctor(null);
      } finally {
        if (active) setDoctorLoading(false);
      }
    };
    loadDoctor();
    return () => {
      active = false;
    };
  }, [doctor, doctorId]);

  // Unique branches served by this doctor (fallback to all active branches)
  const doctorBranches = useMemo(() => {
    const map = new Map();
    for (const sch of doctor?.schedules || []) {
      if (sch.branch && !map.has(sch.branch.id)) {
        map.set(sch.branch.id, sch.branch);
      }
    }
    return map.size > 0 ? Array.from(map.values()) : branches;
  }, [doctor, branches]);

  useEffect(() => {
    if (!selectedBranchId && doctorBranches.length > 0) {
      setSelectedBranchId(doctorBranches[0].id);
    }
  }, [doctorBranches, selectedBranchId]);

  // Fetch slot grid whenever branch or date changes
  useEffect(() => {
    if (!doctorId || !selectedBranchId || !selectedDate) return;
    setSelectedSlot(null);
    dispatch(
      fetchAvailableSlots({
        doctorId,
        branchId: selectedBranchId,
        date: selectedDate,
      })
    );
  }, [dispatch, doctorId, selectedBranchId, selectedDate]);

  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    if (!selectedSlot) {
      toast.error("Please select an available slot first.");
      return;
    }

    setBooking(true);
    try {
      const response = await api.post("/appointments/book", {
        slotId: selectedSlot.id,
        chiefComplaint: chiefComplaint.trim() || undefined,
      });

      const { appointment, invoice } = response.data?.data || {};
      dispatch(removeBookedSlotOptimistically(selectedSlot.id));
      setBookingResult({ appointment, invoice });
      setSelectedSlot(null);
      toast.success(
        `Confirmed! Serial #${appointment?.serialNumber} (${appointment?.appointmentCode})`
      );
    } catch (error) {
      if (error.response?.status === 409) {
        // Race-condition safety: refresh slots immediately so grid reflects latest availability
        setSelectedSlot(null);
        dispatch(
          fetchAvailableSlots({
            doctorId,
            branchId: selectedBranchId,
            date: selectedDate,
          })
        );
      } else {
        toast.error(
          error.response?.data?.message || "Failed to book appointment."
        );
      }
    } finally {
      setBooking(false);
    }
  };

  if (doctorLoading) {
    return <Loader label="Loading doctor schedule..." />;
  }

  if (!doctor) {
    return (
      <EmptyState
        icon={Stethoscope}
        title="Doctor not found"
        description="The requested doctor profile could not be loaded."
        action={
          <Link
            to="/patient/doctors"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Directory
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/patient/doctors"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Doctors
        </Link>
      </div>

      {/* Doctor Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Stethoscope className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-bold text-slate-900">
              {doctor.user?.fullName}
            </h1>
            <p className="text-sm font-medium text-teal-700">
              {doctor.specialization}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-700">
            {doctor.bmdcRegistration}
          </span>
          <span className="rounded-md bg-emerald-50 px-3 py-1 font-mono text-sm font-bold tabular-nums text-emerald-700">
            {formatBDT(doctor.consultationFee)}
          </span>
        </div>
      </div>

      {/* Booking Confirmation Card */}
      {bookingResult?.appointment ? (
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-heading text-xl font-bold text-slate-900">
                Appointment Confirmed
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Your slot is locked. Pay the consultation fee at the branch
                counter upon arrival.
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Appointment Code
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                {bookingResult.appointment.appointmentCode}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Serial &amp; Time</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-teal-800">
                #{bookingResult.appointment.serialNumber} ·{" "}
                {bookingResult.appointment.slot?.startTime}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Date &amp; Branch</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatDateOnly(bookingResult.appointment.appointmentDate)} ·{" "}
                {bookingResult.appointment.branch?.name}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Counter Invoice
              </p>
              <p className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-slate-900">
                <Receipt className="h-4 w-4 text-slate-400" />
                {bookingResult.invoice?.invoiceNumber} (
                {formatBDT(bookingResult.invoice?.dueAmount)})
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={`/patient/queue/${bookingResult.appointment.id}`}
              state={{ appointment: bookingResult.appointment }}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              <Activity className="h-4 w-4" />
              Track Live Queue
            </Link>
            <Link
              to="/patient/dashboard"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Slot Selection Panel */}
          <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs lg:col-span-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Branch
                </label>
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                >
                  {doctorBranches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Appointment Date
                </label>
                <div className="relative mt-1.5">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="date"
                    min={getLocalTodayDate()}
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
              <h2 className="font-heading text-sm font-bold text-slate-900">
                Available Slots
              </h2>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  Available
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  Booked
                </span>
              </div>
            </div>

            {slotsLoading ? (
              <Loader label="Checking live slot availability..." />
            ) : availableSlots.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="No slots generated for this date"
                description="Try choosing another date or branch where this specialist holds consultations."
              />
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {availableSlots.map((slot) => {
                  const isAvailable = slot.status === "AVAILABLE";
                  const isSelected = selectedSlot?.id === slot.id;

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => setSelectedSlot(slot)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition ${
                        !isAvailable
                          ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                          : isSelected
                            ? "border-teal-700 bg-teal-700 text-white shadow-xs"
                            : "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:border-emerald-400 hover:bg-emerald-100/70"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold tabular-nums">
                          #{slot.serialNumber}
                        </span>
                        {!isAvailable && (
                          <span className="text-xs font-semibold uppercase">
                            {slot.status}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs tabular-nums">
                        {slot.startTime} – {slot.endTime}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Summary & Confirm Form */}
          <form
            onSubmit={handleConfirmBooking}
            className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs"
          >
            <div className="space-y-4">
              <h2 className="font-heading text-base font-bold text-slate-900">
                Booking Summary
              </h2>

              {selectedSlot ? (
                <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600">Serial</span>
                    <span className="font-mono font-bold tabular-nums text-teal-800">
                      #{selectedSlot.serialNumber}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600">Time</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {selectedSlot.startTime} – {selectedSlot.endTime}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600">Counter Fee</span>
                    <span className="font-mono font-bold tabular-nums text-slate-900">
                      {formatBDT(doctor.consultationFee)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                  Select an available green slot from the grid.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Chief Complaint / Reason (optional)
                </label>
                <textarea
                  rows={3}
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="Briefly describe your symptoms..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Pay at Counter:
                </span>{" "}
                No online prepayment needed. An unpaid invoice will be generated
                automatically for settlement at the branch desk.
              </div>
            </div>

            <button
              type="submit"
              disabled={!selectedSlot || booking}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {booking ? "Locking Slot..." : "Confirm Booking"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default BookAppointment;
