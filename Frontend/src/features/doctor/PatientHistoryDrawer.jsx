import { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  FlaskConical,
  HeartPulse,
  X,
} from "lucide-react";
import Loader from "../../components/ui/Loader.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { formatDateOnly } from "../../utils/formatters.js";

const PatientHistoryDrawer = ({ isOpen, onClose, identifier }) => {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!isOpen || !identifier) return undefined;
    let active = true;

    const loadSummary = async () => {
      setLoading(true);
      setErrorMessage("");
      try {
        const res = await api.get(
          `/appointments/patients/${encodeURIComponent(identifier)}/clinical-summary`
        );
        if (active) {
          setSummary(res.data?.data || null);
        }
      } catch (error) {
        if (active) {
          setSummary(null);
          setErrorMessage(
            error.response?.data?.message ||
              "Unable to load cross-branch clinical summary."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadSummary();
    return () => {
      active = false;
    };
  }, [isOpen, identifier]);

  if (!isOpen) return null;

  const patient = summary?.patient;
  const pastVisits = summary?.crossBranchAppointments || [];
  const reports = summary?.publishedReports || [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-heading text-lg font-bold text-slate-900">
              Cross-Branch Medical History
            </h2>
            <p className="text-xs text-slate-500">
              Unified consultations and published diagnostics across all centers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {loading ? (
            <Loader label="Loading cross-branch records..." />
          ) : errorMessage ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : (
            <>
              {/* Global Patient Identity & Alerts */}
              {patient && (
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-heading text-base font-bold text-slate-900">
                        {patient.fullName}
                      </p>
                      <p className="font-mono text-xs text-slate-600">
                        {patient.phone} · {patient.gender || "—"} · DOB:{" "}
                        {formatDateOnly(patient.dateOfBirth)}
                      </p>
                    </div>
                    <span className="rounded-md bg-teal-50 px-2.5 py-1 font-mono text-xs font-bold text-teal-800 ring-1 ring-teal-200">
                      {patient.patientCode}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    {patient.bloodGroup && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono font-semibold text-slate-700 ring-1 ring-slate-200">
                        <HeartPulse className="h-3.5 w-3.5 text-rose-600" />
                        {patient.bloodGroup}
                      </span>
                    )}
                    {(patient.allergies || []).map((allergy) => (
                      <span
                        key={allergy}
                        className="rounded-md bg-rose-50 px-2 py-0.5 font-medium text-rose-700 ring-1 ring-rose-200"
                      >
                        Allergy: {allergy}
                      </span>
                    ))}
                    {(patient.chronicConditions || []).map((cond) => (
                      <span
                        key={cond}
                        className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200"
                      >
                        {cond}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Cross-Branch Visits */}
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 font-heading text-sm font-bold text-slate-900">
                  <Building2 className="h-4 w-4 text-teal-700" />
                  Consultations ({pastVisits.length})
                </h3>

                {pastVisits.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No consultation history found.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {pastVisits.map((visit) => (
                      <div
                        key={visit.id}
                        className="rounded-xl border border-slate-200/80 bg-white p-3.5 text-xs shadow-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-700">
                            {visit.appointmentCode} ·{" "}
                            {formatDateOnly(visit.appointmentDate)}
                          </span>
                          <StatusBadge status={visit.status} />
                        </div>
                        <p className="mt-1 font-semibold text-slate-900">
                          {visit.doctor?.user?.fullName} (
                          {visit.doctor?.specialization})
                        </p>
                        <p className="text-slate-500">{visit.branch?.name}</p>
                        {visit.chiefComplaint && (
                          <p className="mt-2 text-slate-700">
                            <span className="font-semibold">Complaint:</span>{" "}
                            {visit.chiefComplaint}
                          </p>
                        )}
                        {visit.doctorNotes && (
                          <p className="mt-1 rounded-lg bg-slate-50 p-2 text-slate-700">
                            <span className="font-semibold">Notes:</span>{" "}
                            {visit.doctorNotes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Published Lab Reports */}
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 font-heading text-sm font-bold text-slate-900">
                  <FlaskConical className="h-4 w-4 text-teal-700" />
                  Published Lab Reports ({reports.length})
                </h3>

                {reports.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No published diagnostic reports on file.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reports.map((rep) => (
                      <div
                        key={rep.id}
                        className="rounded-xl border border-slate-200/80 bg-white p-4 text-xs shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-teal-800">
                            {rep.orderCode}
                          </span>
                          <span className="font-mono text-slate-500">
                            {formatDateOnly(rep.publishedAt)}
                          </span>
                        </div>
                        <p className="mt-1 font-heading text-sm font-bold text-slate-900">
                          {rep.test?.name}
                        </p>
                        <p className="text-slate-500">
                          {rep.branch?.name} · Signed by{" "}
                          {rep.approvedBy?.fullName || "Reviewer"}
                        </p>

                        {Array.isArray(rep.resultData) &&
                          rep.resultData.length > 0 && (
                            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                                <thead className="bg-slate-50 font-semibold text-slate-600">
                                  <tr>
                                    <th className="px-2.5 py-1.5">Parameter</th>
                                    <th className="px-2.5 py-1.5">Value</th>
                                    <th className="px-2.5 py-1.5">Range</th>
                                    <th className="px-2.5 py-1.5">Flag</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {rep.resultData.map((row, idx) => (
                                    <tr key={idx}>
                                      <td className="px-2.5 py-1.5 font-medium text-slate-800">
                                        {row.parameter}
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-900">
                                        {row.value} {row.unit}
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono text-slate-500">
                                        {row.range || "—"}
                                      </td>
                                      <td className="px-2.5 py-1.5">
                                        <StatusBadge status={row.flag || "NORMAL"} />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                        {rep.clinicalRemarks && (
                          <p className="mt-2 text-slate-700">
                            <span className="font-semibold">Remarks:</span>{" "}
                            {rep.clinicalRemarks}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default PatientHistoryDrawer;
