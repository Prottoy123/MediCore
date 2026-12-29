import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  CreditCard,
  FlaskConical,
  RefreshCw,
  Stethoscope,
  Users,
  Wallet,
} from "lucide-react";
import { useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Loader, { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import StatCard from "../../components/ui/StatCard.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import { formatBDT } from "../../utils/formatters.js";

const AdminAnalyticsDashboard = () => {
  const { user } = useSelector((state) => state.auth);
  const { branches } = useSelector((state) => state.branch);

  const [branchId, setBranchId] = useState(user?.branchId || "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/admin/analytics", {
        params: {
          ...(branchId ? { branchId } : {}),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        },
      });
      setAnalytics(res.data?.data || null);
    } catch (_error) {
      setAnalytics(null);
    } finally {
      setLoading(false);
    }
  }, [branchId, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const overview = analytics?.overview || {};
  const appointments = analytics?.appointments || {};
  const diagnostics = analytics?.diagnostics || {};
  const finance = analytics?.finance || {};
  const branchBreakdown = analytics?.branchBreakdown || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Enterprise Analytics Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real-time appointments, diagnostic throughput, and branch revenue
            comparison.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Scope & Date Range Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:grid-cols-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Branch Scope
          </label>
          <select
            value={branchId}
            disabled={Boolean(user?.branchId)}
            onChange={(e) => setBranchId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
          >
            {!user?.branchId && <option value="">All Branches (Global)</option>}
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Start Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            End Date
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              if (!user?.branchId) setBranchId("");
              setStartDate("");
              setEndDate("");
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Clear Filters
          </button>
        </div>
      </div>

      {loading && !analytics ? (
        <SkeletonCardGrid count={4} />
      ) : !analytics ? (
        <EmptyState
          icon={Activity}
          title="Analytics unavailable"
          description="Could not retrieve analytics data."
        />
      ) : (
        <>
          {/* Primary Operations & Finance KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Appointments"
              value={appointments.total ?? 0}
              subtitle={`Completion: ${appointments.completionRate ?? 0}% · No-show: ${appointments.noShowRate ?? 0}%`}
              icon={Activity}
              tone="teal"
              mono
            />
            <StatCard
              title="Diagnostic Reports"
              value={diagnostics.publishedCount ?? 0}
              subtitle={`${diagnostics.pendingApprovalCount ?? 0} pending approval (${diagnostics.total ?? 0} total)`}
              icon={FlaskConical}
              tone="sky"
              mono
            />
            <StatCard
              title="Net Collected"
              value={formatBDT(finance.netCollected)}
              subtitle={`Billed: ${formatBDT(finance.totalBilled)}`}
              icon={Wallet}
              tone="emerald"
              mono
            />
            <StatCard
              title="Outstanding Due"
              value={formatBDT(finance.totalDue)}
              subtitle={`Refunded: ${formatBDT(finance.totalRefunded)}`}
              icon={CreditCard}
              tone={(finance.totalDue || 0) > 0 ? "amber" : "emerald"}
              mono
            />
          </div>

          {/* Network Headcount Strip */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-teal-700" />
                Branches
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {overview.totalBranches ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
                Active Doctors
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {overview.activeDoctors ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Users className="h-3.5 w-3.5 text-teal-700" />
                Active Staff
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {overview.activeStaff ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Users className="h-3.5 w-3.5 text-teal-700" />
                Registered Patients
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {overview.totalPatients ?? 0}
              </p>
            </div>
          </div>

          {/* Status Breakdowns */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <h2 className="font-heading text-sm font-bold text-slate-900">
                Appointments by Status
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(appointments.byStatus || {}).length === 0 ? (
                  <p className="text-xs text-slate-500">No appointment rows.</p>
                ) : (
                  Object.entries(appointments.byStatus).map(([status, cnt]) => (
                    <div
                      key={status}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F3F6F5] px-3 py-1.5"
                    >
                      <StatusBadge status={status} />
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                        {cnt}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <h2 className="font-heading text-sm font-bold text-slate-900">
                Diagnostics by Stage
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(diagnostics.byStatus || {}).length === 0 ? (
                  <p className="text-xs text-slate-500">No diagnostic orders.</p>
                ) : (
                  Object.entries(diagnostics.byStatus).map(([status, cnt]) => (
                    <div
                      key={status}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F3F6F5] px-3 py-1.5"
                    >
                      <StatusBadge status={status} />
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                        {cnt}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Branch-Wise Comparison Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <div className="border-b border-slate-200/80 px-5 py-4">
              <h2 className="font-heading text-lg font-bold text-slate-900">
                Branch-Wise Comparison
              </h2>
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3.5">Branch</th>
                  <th className="px-4 py-3.5">City</th>
                  <th className="px-4 py-3.5 text-right">Appointments</th>
                  <th className="px-4 py-3.5 text-right">Lab Orders</th>
                  <th className="px-4 py-3.5 text-right">Billed</th>
                  <th className="px-4 py-3.5 text-right">Net Collected</th>
                  <th className="px-4 py-3.5 text-right">Due</th>
                  <th className="px-4 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchBreakdown.map((row) => (
                  <tr key={row.branchId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {row.branchName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {row.branchCode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-sm text-slate-600">
                      {row.city}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {row.appointmentsCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {row.diagnosticOrdersCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm tabular-nums text-slate-700">
                      {formatBDT(row.billedAmount)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-bold tabular-nums text-emerald-700">
                      {formatBDT(row.netCollected)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-bold tabular-nums text-rose-700">
                      {formatBDT(row.dueAmount)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        status={row.isActive ? "ACTIVE" : "SUSPENDED"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminAnalyticsDashboard;
