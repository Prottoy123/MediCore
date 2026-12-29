import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Mail,
  Plus,
  Search,
  ShieldAlert,
  Stethoscope,
  UserPlus,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";

const ROLES = ["ADMIN", "DOCTOR", "STAFF", "PATIENT"];
const DEPARTMENTS = ["FRONT_DESK", "LAB", "FINANCE", "OPERATIONS"];
const STATUSES = ["ACTIVE", "PENDING", "SUSPENDED"];

const StaffDoctorProvisioning = () => {
  const { user: currentUser } = useSelector((state) => state.auth);
  const { branches } = useSelector((state) => state.branch);

  const [roleFilter, setRoleFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);

  // Staff Provisioning Modal
  const [staffOpen, setStaffOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    role: "STAFF",
    staffDepartment: "FRONT_DESK",
    branchId: currentUser?.branchId || "",
  });
  const [provisioningStaff, setProvisioningStaff] = useState(false);

  // Doctor Onboarding Modal
  const [doctorOpen, setDoctorOpen] = useState(false);
  const [doctorForm, setDoctorForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    bmdcRegistration: "",
    specialization: "",
    qualificationsText: "",
    consultationFee: "1000",
    slotDurationMin: "15",
    canApproveReports: false,
  });
  const [onboardingDoctor, setOnboardingDoctor] = useState(false);

  // One-Time Temporary Password Alert Modal
  const [tempCreds, setTempCreds] = useState(null);
  const [copiedTemp, setCopiedTemp] = useState(false);

  // Kill-Switch Status Modal
  const [statusTarget, setStatusTarget] = useState(null);
  const [nextStatus, setNextStatus] = useState("SUSPENDED");
  const [statusReason, setStatusReason] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/admin/users", {
        params: {
          ...(roleFilter ? { role: roleFilter } : {}),
          ...(deptFilter ? { staffDepartment: deptFilter } : {}),
          ...(branchFilter ? { branchId: branchFilter } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
          page,
          limit: 15,
        },
      });
      setUsers(res.data?.data?.records || []);
      setPagination(res.data?.data?.pagination || null);
    } catch (_error) {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, deptFilter, branchFilter, statusFilter, search, page]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 200);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  useEffect(() => {
    if (!staffForm.branchId && (currentUser?.branchId || branches.length > 0)) {
      setStaffForm((prev) => ({
        ...prev,
        branchId: currentUser?.branchId || branches[0]?.id || "",
      }));
    }
  }, [currentUser?.branchId, branches, staffForm.branchId]);

  const handleProvisionStaff = async (e) => {
    e.preventDefault();
    setProvisioningStaff(true);
    try {
      const payload = {
        fullName: staffForm.fullName.trim(),
        email: staffForm.email.trim().toLowerCase(),
        phone: staffForm.phone.trim(),
        role: staffForm.role,
        ...(staffForm.role === "STAFF"
          ? {
              staffDepartment: staffForm.staffDepartment,
              branchId: staffForm.branchId,
            }
          : staffForm.branchId
            ? { branchId: staffForm.branchId }
            : {}),
      };

      const res = await api.post("/admin/staff", payload);
      const { user: created, temporaryPassword, emailNotification } =
        res.data?.data || {};
      setStaffOpen(false);
      setStaffForm({
        fullName: "",
        email: "",
        phone: "",
        role: "STAFF",
        staffDepartment: "FRONT_DESK",
        branchId: currentUser?.branchId || branches[0]?.id || "",
      });
      setTempCreds({
        fullName: created?.fullName,
        email: created?.email,
        roleLabel: created?.staffDepartment
          ? `${created.role} · ${created.staffDepartment}`
          : created?.role,
        temporaryPassword,
        emailNotification,
      });
      if (emailNotification?.sent) {
        toast.success(`Onboarding email sent to ${created?.email}`);
      }
      setCopiedTemp(false);
      loadUsers();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to provision staff account."
      );
    } finally {
      setProvisioningStaff(false);
    }
  };

  const handleOnboardDoctor = async (e) => {
    e.preventDefault();
    setOnboardingDoctor(true);
    try {
      const qualifications = doctorForm.qualificationsText
        .split(",")
        .map((q) => q.trim())
        .filter(Boolean);

      const res = await api.post("/admin/doctors", {
        fullName: doctorForm.fullName.trim(),
        email: doctorForm.email.trim().toLowerCase(),
        phone: doctorForm.phone.trim(),
        bmdcRegistration: doctorForm.bmdcRegistration.trim().toUpperCase(),
        specialization: doctorForm.specialization.trim(),
        qualifications,
        consultationFee: Number(doctorForm.consultationFee),
        slotDurationMin: parseInt(doctorForm.slotDurationMin, 10) || 15,
        canApproveReports: Boolean(doctorForm.canApproveReports),
      });

      const { doctor, temporaryPassword, emailNotification } =
        res.data?.data || {};
      setDoctorOpen(false);
      setDoctorForm({
        fullName: "",
        email: "",
        phone: "",
        bmdcRegistration: "",
        specialization: "",
        qualificationsText: "",
        consultationFee: "1000",
        slotDurationMin: "15",
        canApproveReports: false,
      });
      setTempCreds({
        fullName: doctor?.fullName,
        email: doctor?.email,
        roleLabel: `DOCTOR · ${doctor?.doctorProfile?.bmdcRegistration || ""}`,
        temporaryPassword,
        emailNotification,
      });
      if (emailNotification?.sent) {
        toast.success(`Onboarding email sent to ${doctor?.email}`);
      }
      setCopiedTemp(false);
      loadUsers();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to onboard doctor."
      );
    } finally {
      setOnboardingDoctor(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!tempCreds?.temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(tempCreds.temporaryPassword);
      setCopiedTemp(true);
      toast.success("Temporary password copied");
    } catch (_error) {
      toast.error("Copy failed — please copy the password manually.");
    }
  };

  const openStatusModal = (target) => {
    setStatusTarget(target);
    setNextStatus(target.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE");
    setStatusReason("");
  };

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    if (!statusTarget) return;

    if (nextStatus === "SUSPENDED" && statusReason.trim().length < 3) {
      toast.error("A reason (min 3 characters) is required when suspending.");
      return;
    }

    setUpdatingStatus(true);
    try {
      await api.patch(`/admin/users/${statusTarget.id}/status`, {
        status: nextStatus,
        reason: statusReason.trim() || undefined,
      });
      toast.success(`${statusTarget.fullName} updated to ${nextStatus}`);
      setStatusTarget(null);
      loadUsers();
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to update user status."
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Users, Onboarding &amp; Access Control
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Provision internal staff, onboard BM&amp;DC doctors, and control
            account status.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDoctorOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
          >
            <Stethoscope className="h-3.5 w-3.5" />
            Onboard Doctor
          </button>
          <button
            type="button"
            onClick={() => setStaffOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Provision Staff
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Name, email, phone..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={deptFilter}
          onChange={(e) => {
            setDeptFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Departments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {d.replace(/_/g, " ")}
            </option>
          ))}
        </select>

        <select
          value={branchFilter}
          disabled={Boolean(currentUser?.branchId)}
          onChange={(e) => {
            setBranchFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Users Table */}
      {loading ? (
        <SkeletonCardGrid count={3} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No users found"
          description="Try adjusting your search or role filters."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">User</th>
                <th className="px-4 py-3.5">Role / Dept</th>
                <th className="px-4 py-3.5">Branch / Code</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Account Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.id === currentUser?.id;

                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {u.fullName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {u.email} · {u.phone}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
                        {u.staffDepartment
                          ? `${u.role} · ${u.staffDepartment}`
                          : u.role}
                      </span>
                      {u.doctorProfile?.canApproveReports && (
                        <span className="ml-1.5 rounded bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Approver
                        </span>
                      )}
                      {u.mustChangePassword && (
                        <span className="ml-1.5 rounded bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          Temp PW
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-slate-600">
                      {u.branch?.name ||
                        u.patientProfile?.patientCode ||
                        u.doctorProfile?.bmdcRegistration ||
                        "Global"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => openStatusModal(u)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          u.status === "ACTIVE"
                            ? "border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
                            : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {isSelf
                          ? "Current User"
                          : u.status === "ACTIVE"
                            ? "Suspend"
                            : "Activate"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-sm shadow-xs">
          <span className="text-xs text-slate-500">
            Page{" "}
            <span className="font-mono font-semibold text-slate-800">
              {pagination.currentPage}
            </span>{" "}
            of{" "}
            <span className="font-mono font-semibold text-slate-800">
              {pagination.totalPages}
            </span>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Provision Staff / Admin Modal */}
      <Modal
        isOpen={staffOpen}
        onClose={() => setStaffOpen(false)}
        title="Provision Staff / Admin Account"
        size="md"
      >
        <form onSubmit={handleProvisionStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Full Name *
            </label>
            <input
              type="text"
              value={staffForm.fullName}
              onChange={(e) =>
                setStaffForm((p) => ({ ...p, fullName: e.target.value }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Email *
              </label>
              <input
                type="email"
                value={staffForm.email}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, email: e.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone *
              </label>
              <input
                type="tel"
                value={staffForm.phone}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, phone: e.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Role *
              </label>
              <select
                value={staffForm.role}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, role: e.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="STAFF">STAFF</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>

            {staffForm.role === "STAFF" && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Department *
                </label>
                <select
                  value={staffForm.staffDepartment}
                  onChange={(e) =>
                    setStaffForm((p) => ({
                      ...p,
                      staffDepartment: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Assigned Branch {staffForm.role === "STAFF" ? "*" : "(optional for HQ Admin)"}
            </label>
            <select
              value={staffForm.branchId}
              disabled={Boolean(currentUser?.branchId)}
              onChange={(e) =>
                setStaffForm((p) => ({ ...p, branchId: e.target.value }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
              required={staffForm.role === "STAFF"}
            >
              {staffForm.role === "ADMIN" && !currentUser?.branchId && (
                <option value="">HQ Global (All Branches)</option>
              )}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setStaffOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={provisioningStaff}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {provisioningStaff ? "Provisioning..." : "Create Account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Onboard Doctor Modal */}
      <Modal
        isOpen={doctorOpen}
        onClose={() => setDoctorOpen(false)}
        title="Onboard Verified Doctor"
        size="lg"
      >
        <form onSubmit={handleOnboardDoctor} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Full Name *
              </label>
              <input
                type="text"
                value={doctorForm.fullName}
                onChange={(e) =>
                  setDoctorForm((p) => ({ ...p, fullName: e.target.value }))
                }
                placeholder="Dr. ..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                BM&amp;DC Registration *
              </label>
              <input
                type="text"
                value={doctorForm.bmdcRegistration}
                onChange={(e) =>
                  setDoctorForm((p) => ({
                    ...p,
                    bmdcRegistration: e.target.value,
                  }))
                }
                placeholder="BMDC-A-..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Email *
              </label>
              <input
                type="email"
                value={doctorForm.email}
                onChange={(e) =>
                  setDoctorForm((p) => ({ ...p, email: e.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone *
              </label>
              <input
                type="tel"
                value={doctorForm.phone}
                onChange={(e) =>
                  setDoctorForm((p) => ({ ...p, phone: e.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Specialization *
              </label>
              <input
                type="text"
                value={doctorForm.specialization}
                onChange={(e) =>
                  setDoctorForm((p) => ({
                    ...p,
                    specialization: e.target.value,
                  }))
                }
                placeholder="e.g., Cardiology"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Fee (৳) *
                </label>
                <input
                  type="number"
                  min="0"
                  value={doctorForm.consultationFee}
                  onChange={(e) =>
                    setDoctorForm((p) => ({
                      ...p,
                      consultationFee: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Slot (min)
                </label>
                <input
                  type="number"
                  min="5"
                  max="120"
                  value={doctorForm.slotDurationMin}
                  onChange={(e) =>
                    setDoctorForm((p) => ({
                      ...p,
                      slotDurationMin: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Qualifications (comma-separated)
            </label>
            <input
              type="text"
              value={doctorForm.qualificationsText}
              onChange={(e) =>
                setDoctorForm((p) => ({
                  ...p,
                  qualificationsText: e.target.value,
                }))
              }
              placeholder="MBBS (DMC), FCPS"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-[#F3F6F5] p-3 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={doctorForm.canApproveReports}
              onChange={(e) =>
                setDoctorForm((p) => ({
                  ...p,
                  canApproveReports: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            Authorize this doctor to approve &amp; publish diagnostic reports
            (`canApproveReports`)
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setDoctorOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={onboardingDoctor}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {onboardingDoctor ? "Onboarding..." : "Onboard Doctor"}
            </button>
          </div>
        </form>
      </Modal>

      {/* One-Time Temporary Password Modal */}
      <Modal
        isOpen={Boolean(tempCreds)}
        onClose={() => setTempCreds(null)}
        title="One-Time Temporary Credentials"
        size="sm"
      >
        {tempCreds && (
          <div className="space-y-4">
            {tempCreds.emailNotification?.sent ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <p>
                  Onboarding email with sign-in link and temporary password sent
                  to{" "}
                  <span className="font-mono font-semibold">
                    {tempCreds.emailNotification.recipient || tempCreds.email}
                  </span>
                  .
                </p>
              </div>
            ) : tempCreds.emailNotification ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                <p>
                  Automatic email failed (
                  {tempCreds.emailNotification.error || "SMTP error"}). Please
                  share this temporary password manually.
                </p>
              </div>
            ) : null}

            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Copy and share this temporary password securely.{" "}
                <span className="font-bold">
                  It will never be displayed again
                </span>{" "}
                after closing this modal, and the user must change it on first
                login.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F3F6F5] p-4 text-xs">
              <p>
                <span className="text-slate-500">Account:</span>{" "}
                <span className="font-semibold text-slate-900">
                  {tempCreds.fullName}
                </span>{" "}
                ({tempCreds.roleLabel})
              </p>
              <p className="font-mono text-slate-700">{tempCreds.email}</p>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                <span className="font-mono text-sm font-bold text-teal-800">
                  {tempCreds.temporaryPassword}
                </span>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                >
                  {copiedTemp ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTempCreds(null)}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Done
            </button>
          </div>
        )}
      </Modal>

      {/* Status Kill-Switch Modal */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={`Account Status · ${statusTarget?.fullName || ""}`}
        size="sm"
      >
        <form onSubmit={handleStatusSubmit} className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <p>
              Setting status to <span className="font-bold">SUSPENDED</span>{" "}
              revokes active refresh sessions and blocks API access immediately.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Target Status
            </label>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Audit Reason {nextStatus === "SUSPENDED" ? "*" : "(optional)"}
            </label>
            <textarea
              rows={2}
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Explain status change..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required={nextStatus === "SUSPENDED"}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setStatusTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updatingStatus}
              className={`rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                nextStatus === "SUSPENDED"
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-teal-700 hover:bg-teal-800"
              }`}
            >
              {updatingStatus ? "Updating..." : `Set ${nextStatus}`}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default StaffDoctorProvisioning;
