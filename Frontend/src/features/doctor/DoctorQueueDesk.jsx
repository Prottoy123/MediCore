import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Play,
  RefreshCw,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { joinQueueRoom, leaveQueueRoom } from "../../hooks/useSocket.js";
import api from "../../services/api.js";
import { fetchLiveQueue } from "../../store/slices/queueSlice.js";
import { getLocalTodayDate } from "../../utils/formatters.js";
import EmergencyCascadeModal from "./EmergencyCascadeModal.jsx";

const DoctorQueueDesk = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { user } = useSelector((state) => state.auth);
  const { branches } = useSelector((state) => state.branch);
  const { activeQueue, needsOperationalRefresh, loading } = useSelector(
    (state) => state.queue
  );

  const doctorId = user?.doctorProfile?.id;

  const [doctorBranches, setDoctorBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [selectedDate, setSelectedDate] = useState(getLocalTodayDate());
  const [updatingId, setUpdatingId] = useState("");
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  // Discover the branches where this doctor has active schedules (fallback to all branches)
  useEffect(() => {
    let active = true;
    const loadDoctorBranches = async () => {
      try {
        const res = await api.get("/appointments/doctors", {
          params: { limit: 100 },
        });
        const payload = res.data?.data;
        const list = Array.isArray(payload) ? payload : payload?.records || [];
        const me = list.find((d) => d.id === doctorId);
        const branchMap = new Map();
        for (const sch of me?.schedules || []) {
          if (sch.branch && !branchMap.has(sch.branch.id)) {
            branchMap.set(sch.branch.id, sch.branch);
          }
        }
        const resolved =
          branchMap.size > 0 ? Array.from(branchMap.values()) : branches;
        if (active) {
          setDoctorBranches(resolved);
          if (!selectedBranchId && resolved.length > 0) {
            setSelectedBranchId(resolved[0].id);
          }
        }
      } catch (_error) {
        if (active) {
          setDoctorBranches(branches);
          if (!selectedBranchId && branches.length > 0) {
            setSelectedBranchId(branches[0].id);
          }
        }
      }
    };

    loadDoctorBranches();
    return () => {
      active = false;
    };
  }, [doctorId, branches, selectedBranchId]);

  const branchOptions = doctorBranches.length > 0 ? doctorBranches : branches;

  const refreshQueue = useCallback(() => {
    if (!selectedBranchId || !doctorId || !selectedDate) return;
    dispatch(
      fetchLiveQueue({
        branchId: selectedBranchId,
        doctorId,
        date: selectedDate,
      })
    );
  }, [dispatch, selectedBranchId, doctorId, selectedDate]);

  useEffect(() => {
    if (!selectedBranchId || !doctorId || !selectedDate) return undefined;
    refreshQueue();
    joinQueueRoom(selectedBranchId, doctorId, selectedDate);
    return () => {
      leaveQueueRoom(selectedBranchId, doctorId, selectedDate);
    };
  }, [refreshQueue, selectedBranchId, doctorId, selectedDate]);

  // Re-fetch operational rows if a new patient joined via live Socket broadcast
  useEffect(() => {
    if (needsOperationalRefresh) {
      refreshQueue();
    }
  }, [needsOperationalRefresh, refreshQueue]);

  const selectedBranchName = useMemo(
    () => branchOptions.find((b) => b.id === selectedBranchId)?.name || "",
    [branchOptions, selectedBranchId]
  );

  const handleStartConsultation = async (item) => {
    setUpdatingId(item.appointmentId);
    try {
      const res = await api.patch(`/appointments/${item.appointmentId}/status`, {
        status: "IN_CONSULTATION",
        version: item.version,
      });
      const updated = res.data?.data;
      toast.success(`Consultation started for Serial #${item.serialNumber}`);
      refreshQueue();
      navigate(`/doctor/consultation/${item.appointmentId}`, {
        state: {
          appointment: {
            ...updated,
            patientId: item.patient?.id || updated?.patientId,
            branchId: selectedBranchId,
            doctorId,
            patient: item.patient,
            slot: { startTime: item.startTime, endTime: item.endTime },
            branch: branchOptions.find((b) => b.id === selectedBranchId),
          },
        },
      });
    } catch (error) {
      if (error.response?.status === 409) {
        refreshQueue();
      } else {
        toast.error(
          error.response?.data?.message || "Failed to start consultation."
        );
      }
    } finally {
      setUpdatingId("");
    }
  };

  const handleOpenWorkspace = (item) => {
    navigate(`/doctor/consultation/${item.appointmentId}`, {
      state: {
        appointment: {
          id: item.appointmentId,
          appointmentCode: item.appointmentCode,
          appointmentDate: selectedDate,
          serialNumber: item.serialNumber,
          status: item.status,
          version: item.version,
          chiefComplaint: item.chiefComplaint,
          branchId: selectedBranchId,
          doctorId,
          patientId: item.patient?.id,
          patient: item.patient,
          slot: { startTime: item.startTime, endTime: item.endTime },
          branch: branchOptions.find((b) => b.id === selectedBranchId),
        },
      },
    });
  };

  const queueItems = activeQueue?.queue || [];
  const counts = activeQueue?.counts || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Doctor Live Queue
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage today&apos;s chamber serials, start consultations, or trigger
            an emergency shift update.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEmergencyOpen(true)}
          disabled={!selectedBranchId}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
        >
          <AlertTriangle className="h-4 w-4" />
          Emergency Delay / Cancel Shift
        </button>
      </div>

      {/* Branch & Date Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="min-w-[220px] flex-1">
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Branch Chamber
          </label>
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          >
            {branchOptions.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Session Date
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

      {/* Delay Alert Banner */}
      {(activeQueue?.delayMinutes || 0) > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          <Clock className="h-4 w-4 text-amber-700" />
          Active session delay: +{activeQueue.delayMinutes} minutes
        </div>
      )}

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
            title="Checked In & Ready"
            value={counts.checkedIn ?? 0}
            icon={Users}
            tone="amber"
            mono
          />
          <StatCard
            title="Total Active"
            value={counts.totalActive ?? 0}
            icon={Users}
            tone="sky"
            mono
          />
          <StatCard
            title="Completed Today"
            value={counts.completed ?? 0}
            icon={CheckCircle2}
            tone="emerald"
            mono
          />
        </div>
      )}

      {/* Patient Queue List */}
      {!loading && queueItems.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No appointments in this queue"
          description="Select another branch or date to inspect scheduled patient visits."
        />
      ) : (
        <div className="space-y-3">
          {queueItems.map((item) => {
            const canStart = item.status === "CHECKED_IN";
            const isInConsult = item.status === "IN_CONSULTATION";

            return (
              <div
                key={item.appointmentId || item.serialNumber}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 font-mono text-sm font-bold tabular-nums text-teal-800">
                    #{item.serialNumber}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-heading text-lg font-bold text-slate-900">
                        {item.patient?.fullName || "Patient"}
                      </h3>
                      {item.patient?.patientCode && (
                        <span className="rounded bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                          {item.patient.patientCode}
                        </span>
                      )}
                      <StatusBadge status={item.status} />
                      <span className="font-mono text-xs text-slate-500">
                        Rev {item.version ?? 1}
                      </span>
                    </div>

                    <p className="mt-1 font-mono text-xs text-slate-500">
                      {item.appointmentCode} · {item.startTime}–{item.endTime}
                      {item.patient?.bloodGroup
                        ? ` · Blood: ${item.patient.bloodGroup}`
                        : ""}
                    </p>
                    {item.chiefComplaint && (
                      <p className="mt-1 text-sm text-slate-600">
                        Complaint: {item.chiefComplaint}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canStart && (
                    <button
                      type="button"
                      disabled={updatingId === item.appointmentId}
                      onClick={() => handleStartConsultation(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {updatingId === item.appointmentId
                        ? "Starting..."
                        : "Start Consultation"}
                    </button>
                  )}

                  {item.appointmentId && (
                    <button
                      type="button"
                      onClick={() => handleOpenWorkspace(item)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                        isInConsult
                          ? "bg-sky-600 text-white hover:bg-sky-700"
                          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>Open Workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <EmergencyCascadeModal
        isOpen={emergencyOpen}
        onClose={() => setEmergencyOpen(false)}
        branchId={selectedBranchId}
        branchName={selectedBranchName}
        doctorId={doctorId}
        date={selectedDate}
        onSuccess={refreshQueue}
      />
    </div>
  );
};

export default DoctorQueueDesk;
