import { useCallback, useEffect, useState } from "react";
import { Building2, Edit3, MapPin, Phone, Plus, Power } from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { SkeletonCardGrid } from "../../components/ui/Loader.jsx";
import Modal from "../../components/ui/Modal.jsx";
import api from "../../services/api.js";
import { fetchPublicBranches } from "../../store/slices/branchSlice.js";

const BranchManager = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const isHqAdmin = !user?.branchId;

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");

  // Create Branch Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    code: "",
    name: "",
    city: "",
    address: "",
    phone: "",
  });
  const [creating, setCreating] = useState(false);

  // Edit Branch Modal
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    city: "",
    address: "",
    phone: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadBranches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/admin/branches");
      setBranches(res.data?.data || []);
    } catch (_error) {
      setBranches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post("/admin/branches", {
        code: createForm.code.trim().toUpperCase(),
        name: createForm.name.trim(),
        city: createForm.city.trim(),
        address: createForm.address.trim(),
        phone: createForm.phone.trim(),
      });
      toast.success("Branch created successfully");
      setCreateOpen(false);
      setCreateForm({ code: "", name: "", city: "", address: "", phone: "" });
      loadBranches();
      dispatch(fetchPublicBranches());
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to create branch."
      );
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (branch) => {
    setEditTarget(branch);
    setEditForm({
      name: branch.name || "",
      city: branch.city || "",
      address: branch.address || "",
      phone: branch.phone || "",
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await api.patch(`/admin/branches/${editTarget.id}`, {
        name: editForm.name.trim(),
        city: editForm.city.trim(),
        address: editForm.address.trim(),
        phone: editForm.phone.trim(),
      });
      toast.success("Branch details updated");
      setEditTarget(null);
      loadBranches();
      dispatch(fetchPublicBranches());
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to update branch."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (branch) => {
    setBusyId(branch.id);
    try {
      await api.patch(`/admin/branches/${branch.id}`, {
        isActive: !branch.isActive,
      });
      toast.success(
        `${branch.name} ${branch.isActive ? "deactivated" : "activated"}`
      );
      loadBranches();
      dispatch(fetchPublicBranches());
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to toggle branch status."
      );
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">
            Multi-Branch Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage MediCore diagnostic and consultation hubs across cities.
          </p>
        </div>

        {isHqAdmin && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Add New Branch
          </button>
        )}
      </div>

      {loading ? (
        <SkeletonCardGrid count={3} />
      ) : branches.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No branches found"
          description="Create your first MediCore branch to begin onboarding staff."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {branches.map((branch) => (
            <div
              key={branch.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-teal-800">
                    {branch.code}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      branch.isActive
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                        : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                    }`}
                  >
                    {branch.isActive ? "ACTIVE" : "INACTIVE"}
                  </span>
                </div>

                <h2 className="mt-2 font-heading text-lg font-bold text-slate-900">
                  {branch.name}
                </h2>
                <p className="text-xs font-medium text-teal-700">
                  {branch.city}
                </p>

                <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                  <p className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <span>{branch.address}</span>
                  </p>
                  <p className="flex items-center gap-1.5 font-mono text-xs">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>{branch.phone}</span>
                  </p>
                </div>

                {branch._count && (
                  <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-slate-200/80 bg-[#F3F6F5] p-3 text-center text-xs">
                    <div>
                      <p className="text-slate-500">Staff</p>
                      <p className="font-mono font-bold text-slate-900">
                        {branch._count.users}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Visits</p>
                      <p className="font-mono font-bold text-slate-900">
                        {branch._count.appointments}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Labs</p>
                      <p className="font-mono font-bold text-slate-900">
                        {branch._count.diagnosticOrders}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Bills</p>
                      <p className="font-mono font-bold text-slate-900">
                        {branch._count.invoices}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => openEditModal(branch)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyId === branch.id}
                  onClick={() => handleToggleActive(branch)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                    branch.isActive
                      ? "border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
                      : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {branch.isActive ? "Deactivate" : "Activate"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Branch Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Open New MediCore Branch"
        size="md"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Branch Code *
              </label>
              <input
                type="text"
                value={createForm.code}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, code: e.target.value }))
                }
                placeholder="e.g., MC-CTG-GEC"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                City *
              </label>
              <input
                type="text"
                value={createForm.city}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, city: e.target.value }))
                }
                placeholder="e.g., Chattogram"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Branch Name *
            </label>
            <input
              type="text"
              value={createForm.name}
              onChange={(e) =>
                setCreateForm((p) => ({ ...p, name: e.target.value }))
              }
              placeholder="e.g., Medicore Chattogram GEC"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Address *
            </label>
            <input
              type="text"
              value={createForm.address}
              onChange={(e) =>
                setCreateForm((p) => ({ ...p, address: e.target.value }))
              }
              placeholder="Street, Area"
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
              value={createForm.phone}
              onChange={(e) =>
                setCreateForm((p) => ({ ...p, phone: e.target.value }))
              }
              placeholder="+88017..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              required
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {creating ? "Creating..." : "Create Branch"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Branch Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Branch · ${editTarget?.code || ""}`}
        size="md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Branch Name *
            </label>
            <input
              type="text"
              value={editForm.name}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, name: e.target.value }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              City *
            </label>
            <input
              type="text"
              value={editForm.city}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, city: e.target.value }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Address *
            </label>
            <input
              type="text"
              value={editForm.address}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, address: e.target.value }))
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
              value={editForm.phone}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, phone: e.target.value }))
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              required
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {savingEdit ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default BranchManager;
