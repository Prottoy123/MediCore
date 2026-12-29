import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Clock, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader from "../../components/ui/Loader.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import {
  getLocalTodayDate,
  groupDoctorSchedules,
} from "../../utils/formatters.js";

const SlotGenerator = () => {
  const { user } = useSelector((state) => state.auth);
  const branchId = user?.branchId || user?.branch?.id;

  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [doctorId, setDoctorId] = useState("");
  const [slotDate, setSlotDate] = useState(getLocalTodayDate());
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [slotDurationMin, setSlotDurationMin] = useState("");
  const [generating, setGenerating] = useState(false);

  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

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
          if (list.length > 0) setDoctorId((prev) => prev || list[0].id);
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

  const loadSlotsPreview = useCallback(async () => {
    if (!doctorId || !branchId || !slotDate) return;
    setSlotsLoading(true);
    try {
      const res = await api.get("/appointments/slots", {
        params: { doctorId, branchId, date: slotDate },
      });
      setSlots(res.data?.data || []);
    } catch (_error) {
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [doctorId, branchId, slotDate]);

  useEffect(() => {
    loadSlotsPreview();
  }, [loadSlotsPreview]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === doctorId) || null,
    [doctors, doctorId]
  );

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!doctorId || !branchId || !slotDate) {
      toast.error("Doctor and date are required.");
      return;
    }

    setGenerating(true);
    try {
      const payload = {
        doctorId,
        branchId,
        slotDate,
        ...(startTime ? { startTime } : {}),
        ...(endTime ? { endTime } : {}),
        ...(slotDurationMin
          ? { slotDurationMin: parseInt(slotDurationMin, 10) }
          : {}),
      };

      const res = await api.post("/appointments/slots/generate", payload);
      const createdCount = res.data?.data?.createdCount ?? 0;
      toast.success(
        res.data?.message || `${createdCount} slot(s) generated successfully.`
      );
      loadSlotsPreview();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to generate slots."
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">
          Daily Doctor Slot Generator
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate bookable appointment slots for{" "}
          <span className="font-semibold text-slate-700">
            {user?.branch?.name || "your branch"}
          </span>{" "}
          from recurring doctor shifts or custom shift hours.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Form Card */}
        <form
          onSubmit={handleGenerate}
          className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Doctor *
            </label>
            <select
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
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
              Target Date *
            </label>
            <input
              type="date"
              min={getLocalTodayDate()}
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>

          {selectedDoctor?.schedules?.length > 0 && (
            <div className="rounded-lg border border-slate-200/80 bg-[#F3F6F5] px-3.5 py-2.5 text-xs">
              <p className="font-semibold text-slate-700">
                Active Recurring Shifts Here
              </p>
              <div className="mt-1 space-y-1">
                {groupDoctorSchedules(selectedDoctor.schedules).map((shift) => (
                  <p key={shift.key} className="font-mono text-xs text-slate-600">
                    {shift.daysLabel}: {shift.startTime}–{shift.endTime} (
                    {shift.slotDurationMin}m)
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-600">
              Optional Custom Shift Override
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500">
                  Start (HH:MM)
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500">
                  End (HH:MM)
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-2.5">
              <label className="block text-xs text-slate-500">
                Slot Duration Override (min)
              </label>
              <input
                type="number"
                min="5"
                max="120"
                placeholder="Default from schedule"
                value={slotDurationMin}
                onChange={(e) => setSlotDurationMin(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={generating || !doctorId}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {generating ? "Generating Slots..." : "Generate Slots"}
          </button>
        </form>

        {/* Slots Preview */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-teal-700" />
              <h2 className="font-heading text-base font-bold text-slate-900">
                Generated Slots ({slots.length})
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-500">{slotDate}</span>
          </div>

          {slotsLoading ? (
            <Loader label="Loading slots..." />
          ) : slots.length === 0 ? (
            <div className="pt-6">
              <EmptyState
                icon={Clock}
                title="No slots generated yet"
                description="Click Generate Slots on the left to populate appointment slots for this shift."
              />
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {slots.map((slot) => (
                <div
                  key={slot.id}
                  className="rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                      #{slot.serialNumber}
                    </span>
                    <StatusBadge status={slot.status} />
                  </div>
                  <p className="mt-1.5 font-mono text-xs tabular-nums text-slate-600">
                    {slot.startTime} – {slot.endTime}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SlotGenerator;
