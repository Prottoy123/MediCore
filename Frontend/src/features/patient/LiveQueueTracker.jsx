import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Clock,
  RefreshCw,
  Users,
} from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useLocation, useParams } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader, { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { joinQueueRoom, leaveQueueRoom } from "../../hooks/useSocket.js";
import api from "../../services/api.js";
import { fetchLiveQueue } from "../../store/slices/queueSlice.js";
import { formatDateOnly, toDateInputValue } from "../../utils/formatters.js";

const LiveQueueTracker = () => {
  const { appointmentId } = useParams();
  const location = useLocation();
  const dispatch = useDispatch();

  const { activeQueue, loading: queueLoading } = useSelector(
    (state) => state.queue
  );

  const [appointment, setAppointment] = useState(
    location.state?.appointment || null
  );
  const [hydrating, setHydrating] = useState(!location.state?.appointment);

  // Hydrate appointment cleanly on direct URL load / browser refresh
  useEffect(() => {
    if (appointment) return;
    let active = true;
    const loadAppointment = async () => {
      setHydrating(true);
      try {
        const res = await api.get("/appointments/my", {
          params: { limit: 100 },
        });
        const list = res.data?.data?.records || [];
        const matched = list.find((item) => item.id === appointmentId) || null;
        if (active) setAppointment(matched);
      } catch (_error) {
        if (active) setAppointment(null);
      } finally {
        if (active) setHydrating(false);
      }
    };
    loadAppointment();
    return () => {
      active = false;
    };
  }, [appointment, appointmentId]);

  const branchId = appointment?.branchId;
  const doctorId = appointment?.doctorId;
  const dateStr = toDateInputValue(appointment?.appointmentDate);

  // Fetch initial snapshot and join live Socket.io room; leave cleanly on unmount
  useEffect(() => {
    if (!branchId || !doctorId || !dateStr) return undefined;

    dispatch(fetchLiveQueue({ branchId, doctorId, date: dateStr }));
    joinQueueRoom(branchId, doctorId, dateStr);

    return () => {
      leaveQueueRoom(branchId, doctorId, dateStr);
    };
  }, [dispatch, branchId, doctorId, dateStr]);

  const handleManualRefresh = () => {
    if (!branchId || !doctorId || !dateStr) return;
    dispatch(fetchLiveQueue({ branchId, doctorId, date: dateStr }));
  };

  if (hydrating) {
    return <Loader label="Loading live waiting room..." />;
  }

  if (!appointment) {
    return (
      <EmptyState
        icon={Activity}
        title="Appointment not found"
        description="Unable to locate this appointment for live queue tracking."
        action={
          <Link
            to="/patient/dashboard"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Dashboard
          </Link>
        }
      />
    );
  }

  const myStatus = activeQueue?.myQueueStatus;
  const delayMinutes =
    activeQueue?.delayMinutes ?? appointment.delayMinutes ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/patient/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <h1 className="mt-2 font-heading text-2xl font-bold text-slate-900">
            Live Waiting Room
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {activeQueue?.doctorName || appointment.doctor?.user?.fullName} ·{" "}
            {formatDateOnly(appointment.appointmentDate)} ·{" "}
            <span className="font-mono text-xs font-semibold text-slate-700">
              {appointment.appointmentCode}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleManualRefresh}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${queueLoading ? "animate-spin" : ""}`}
          />
          Refresh Queue
        </button>
      </div>

      {/* Emergency Delay / Reschedule Alert */}
      {delayMinutes > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-heading text-sm font-bold">
              Doctor Schedule Delayed (+{delayMinutes} min)
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              Estimated wait time below already includes this delay.
            </p>
          </div>
        </div>
      )}

      {appointment.status === "RESCHEDULED" && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
          <div>
            <p className="font-heading text-sm font-bold">
              Session Cancelled / Rescheduled
            </p>
            <p className="mt-0.5 text-xs text-rose-800">
              {appointment.cancellationReason ||
                "Please contact branch reception for priority rescheduling."}
            </p>
          </div>
        </div>
      )}

      {/* 4 Live Queue Metrics */}
      {queueLoading && !activeQueue ? (
        <SkeletonCardGrid count={4} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Now Serving Serial"
            value={`#${activeQueue?.currentServingSerial ?? 0}`}
            subtitle="Active chamber serial"
            icon={Activity}
            tone="teal"
            mono
          />
          <StatCard
            title="Your Serial"
            value={`#${myStatus?.serialNumber ?? appointment.serialNumber}`}
            subtitle={`Status: ${(myStatus?.status || appointment.status).replace(/_/g, " ")}`}
            icon={Users}
            tone="sky"
            mono
          />
          <StatCard
            title="Patients Ahead"
            value={myStatus?.patientsAhead ?? 0}
            subtitle="In queue before you"
            icon={Users}
            tone="amber"
            mono
          />
          <StatCard
            title="Estimated Wait"
            value={`${myStatus?.estimatedWaitMinutes ?? 0} min`}
            subtitle={`${activeQueue?.slotDurationMin || 15}m avg per patient`}
            icon={Clock}
            tone={delayMinutes > 0 ? "amber" : "emerald"}
            mono
          />
        </div>
      )}

      {/* Anonymized Live Queue Sequence */}
      <div className="rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <h2 className="font-heading text-base font-bold text-slate-900">
            Session Queue Order
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Live Socket Connected
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {!activeQueue?.queue?.length ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              No active queue entries found for this session.
            </p>
          ) : (
            activeQueue.queue.map((item) => (
              <div
                key={item.serialNumber}
                className={`flex items-center justify-between px-5 py-3.5 ${
                  item.isMe ? "bg-teal-50/70" : "bg-white"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg font-mono text-sm font-bold tabular-nums ${
                      item.isMe
                        ? "bg-teal-700 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    #{item.serialNumber}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {item.isMe ? "Your Appointment" : `Patient #${item.serialNumber}`}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-slate-500">
                      {item.startTime} – {item.endTime}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {item.isMe && (
                    <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                      You
                    </span>
                  )}
                  <StatusBadge status={item.status} />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default LiveQueueTracker;
