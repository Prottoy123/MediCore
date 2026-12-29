import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import toast from "react-hot-toast";
import Modal from "../../components/ui/Modal.jsx";
import api from "../../services/api.js";

const EmergencyCascadeModal = ({
  isOpen,
  onClose,
  branchId,
  branchName,
  doctorId,
  date,
  onSuccess,
}) => {
  const [action, setAction] = useState("DELAY");
  const [delayMinutes, setDelayMinutes] = useState("30");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!branchId || !date) {
      toast.error("Please select a branch and date first.");
      return;
    }

    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      toast.error("Please enter a clear reason (at least 5 characters).");
      return;
    }

    const payload = {
      branchId,
      ...(doctorId ? { doctorId } : {}),
      date,
      action,
      reason: cleanReason,
    };

    if (action === "DELAY") {
      const parsedDelay = parseInt(delayMinutes, 10);
      if (Number.isNaN(parsedDelay) || parsedDelay < 5 || parsedDelay > 360) {
        toast.error("Delay must be between 5 and 360 minutes.");
        return;
      }
      payload.delayMinutes = parsedDelay;
    }

    setSubmitting(true);
    try {
      const res = await api.post("/appointments/emergency-cascade", payload);
      const count = res.data?.data?.affectedPatientsNotified ?? 0;
      toast.success(
        `Emergency ${action === "DELAY" ? "delay" : "shift cancellation"} applied. ${count} patient(s) notified.`
      );
      setReason("");
      onSuccess?.();
      onClose?.();
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Failed to apply emergency schedule update."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Emergency Delay / Shift Cancellation"
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <div>
            <p className="font-semibold">
              Automated Patient Notification Cascade
            </p>
            <p className="mt-0.5 text-rose-800">
              Updates all active appointments at{" "}
              <span className="font-semibold">{branchName || "this branch"}</span>{" "}
              on <span className="font-mono font-semibold">{date}</span> in one
              transaction and pushes live Socket.io alerts.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Action Type
          </label>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAction("DELAY")}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                action === "DELAY"
                  ? "border-amber-500 bg-amber-50 text-amber-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Delay Session
            </button>
            <button
              type="button"
              onClick={() => setAction("CANCEL_SHIFT")}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                action === "CANCEL_SHIFT"
                  ? "border-rose-600 bg-rose-50 text-rose-800"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Cancel Entire Shift
            </button>
          </div>
        </div>

        {action === "DELAY" && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Delay Duration (minutes)
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {["15", "30", "45", "60"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDelayMinutes(preset)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${
                    delayMinutes === preset
                      ? "border-teal-700 bg-teal-50 text-teal-800"
                      : "border-slate-300 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  +{preset}m
                </button>
              ))}
            </div>
            <input
              type="number"
              min="5"
              max="360"
              value={delayMinutes}
              onChange={(e) => setDelayMinutes(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Mandatory Reason (min 5 characters)
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Emergency surgical procedure in OT-2"
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            required
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-60 ${
              action === "CANCEL_SHIFT"
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-amber-600 hover:bg-amber-700"
            }`}
          >
            {submitting
              ? "Applying..."
              : action === "DELAY"
                ? "Broadcast Delay Alert"
                : "Cancel Shift & Notify"}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default EmergencyCascadeModal;
