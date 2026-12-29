import { useEffect, useMemo, useState } from "react";
import { KeyRound, Save, ShieldCheck, UserCheck } from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import api from "../../services/api.js";
import {
  updateTokens,
  updateUserProfile,
} from "../../store/slices/authSlice.js";
import { getLocalTodayDate, toDateInputValue } from "../../utils/formatters.js";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const listToText = (arr) => (Array.isArray(arr) ? arr.join(", ") : "");
const textToList = (str) =>
  String(str || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const arraysEqual = (a = [], b = []) =>
  a.length === b.length && a.every((val, idx) => val === b[idx]);

const buildProfileFormState = (user) => ({
  fullName: user?.fullName || "",
  phone: user?.phone || "",
  // Patient fields
  dateOfBirth: toDateInputValue(user?.patientProfile?.dateOfBirth),
  gender: user?.patientProfile?.gender || "",
  bloodGroup: user?.patientProfile?.bloodGroup || "",
  allergiesText: listToText(user?.patientProfile?.allergies),
  chronicText: listToText(user?.patientProfile?.chronicConditions),
  emergencyContact: user?.patientProfile?.emergencyContact || "",
  address: user?.patientProfile?.address || "",
  // Doctor fields
  specialization: user?.doctorProfile?.specialization || "",
  qualificationsText: listToText(user?.doctorProfile?.qualifications),
  consultationFee:
    user?.doctorProfile?.consultationFee !== undefined
      ? String(user.doctorProfile.consultationFee)
      : "",
  slotDurationMin:
    user?.doctorProfile?.slotDurationMin !== undefined
      ? String(user.doctorProfile.slotDurationMin)
      : "15",
});

const ProfileSettings = () => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);

  const [form, setForm] = useState(() => buildProfileFormState(user));
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    oldPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setForm(buildProfileFormState(user));
  }, [user]);

  // Compute exact changed fields so unmodified forms never fire unnecessary API calls
  const changedPayload = useMemo(() => {
    if (!user) return {};
    const diff = {};

    if (form.fullName.trim() !== (user.fullName || "")) {
      diff.fullName = form.fullName.trim();
    }
    if (form.phone.trim() !== (user.phone || "")) {
      diff.phone = form.phone.trim();
    }

    if (user.role === "PATIENT" && user.patientProfile) {
      const origDob = toDateInputValue(user.patientProfile.dateOfBirth);
      if (form.dateOfBirth !== origDob) {
        diff.dateOfBirth = form.dateOfBirth || null;
      }
      if (form.gender !== (user.patientProfile.gender || "")) {
        diff.gender = form.gender || null;
      }
      if (form.bloodGroup !== (user.patientProfile.bloodGroup || "")) {
        diff.bloodGroup = form.bloodGroup || null;
      }
      if (
        form.emergencyContact.trim() !==
        (user.patientProfile.emergencyContact || "")
      ) {
        diff.emergencyContact = form.emergencyContact.trim() || null;
      }
      if (form.address.trim() !== (user.patientProfile.address || "")) {
        diff.address = form.address.trim() || null;
      }

      const nextAllergies = textToList(form.allergiesText);
      if (!arraysEqual(nextAllergies, user.patientProfile.allergies || [])) {
        diff.allergies = nextAllergies;
      }

      const nextChronic = textToList(form.chronicText);
      if (
        !arraysEqual(
          nextChronic,
          user.patientProfile.chronicConditions || []
        )
      ) {
        diff.chronicConditions = nextChronic;
      }
    }

    if (user.role === "DOCTOR" && user.doctorProfile) {
      if (
        form.specialization.trim() !==
        (user.doctorProfile.specialization || "")
      ) {
        diff.specialization = form.specialization.trim();
      }

      const nextQuals = textToList(form.qualificationsText);
      if (!arraysEqual(nextQuals, user.doctorProfile.qualifications || [])) {
        diff.qualifications = nextQuals;
      }

      if (
        Number(form.consultationFee) !==
        Number(user.doctorProfile.consultationFee)
      ) {
        diff.consultationFee = Number(form.consultationFee);
      }

      if (
        parseInt(form.slotDurationMin, 10) !==
        Number(user.doctorProfile.slotDurationMin)
      ) {
        diff.slotDurationMin = parseInt(form.slotDurationMin, 10);
      }
    }

    return diff;
  }, [form, user]);

  const hasProfileChanges = Object.keys(changedPayload).length > 0;

  const handleProfileSave = async (e) => {
    e.preventDefault();
    if (!hasProfileChanges) {
      toast("No changes to save");
      return;
    }

    setSavingProfile(true);
    try {
      const response = await api.patch("/auth/profile", changedPayload);
      const updated = response.data?.data;
      if (updated) {
        dispatch(updateUserProfile(updated));
      }
      toast.success("Profile updated successfully");
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();

    if (passwordForm.newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    if (passwordForm.newPassword === passwordForm.oldPassword) {
      toast.error("New password must be different from current password.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const response = await api.patch("/auth/change-password", {
        oldPassword: passwordForm.oldPassword,
        newPassword: passwordForm.newPassword,
      });

      const { accessToken, refreshToken } = response.data?.data || {};
      if (accessToken) {
        dispatch(updateTokens({ accessToken, refreshToken }));
      }
      setPasswordForm({
        oldPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      toast.success("Password updated successfully");
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Failed to update password."
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleField = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">
          Profile &amp; Security
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your identity details, role-specific clinical profile, and
          account password.
        </p>
      </div>

      {/* Identity Overview Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-teal-700 font-heading text-base font-bold text-white">
            {user?.fullName?.charAt(0)?.toUpperCase() || "U"}
          </div>
          <div>
            <p className="font-heading text-base font-bold text-slate-900">
              {user?.fullName}
            </p>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={user?.status || "ACTIVE"} />
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
            {user?.staffDepartment
              ? `${user.role} · ${user.staffDepartment}`
              : user?.role}
          </span>
          {user?.patientProfile?.patientCode && (
            <span className="rounded-md bg-teal-50 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-teal-800">
              {user.patientProfile.patientCode}
            </span>
          )}
          {user?.doctorProfile?.bmdcRegistration && (
            <span className="rounded-md bg-teal-50 px-2.5 py-1 font-mono text-xs font-semibold text-teal-800">
              {user.doctorProfile.bmdcRegistration}
            </span>
          )}
          {user?.doctorProfile?.canApproveReports && (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Report Approver
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Card 1: Profile Information */}
        <form
          onSubmit={handleProfileSave}
          className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs lg:col-span-2"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
            <UserCheck className="h-5 w-5 text-teal-700" />
            <h2 className="font-heading text-base font-bold text-slate-900">
              Profile Information
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Full Name
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={handleField("fullName")}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Phone Number
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={handleField("phone")}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            {user?.role === "PATIENT" && user?.patientProfile && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    max={getLocalTodayDate()}
                    value={form.dateOfBirth}
                    onChange={handleField("dateOfBirth")}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Gender
                    </label>
                    <select
                      value={form.gender}
                      onChange={handleField("gender")}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                    >
                      <option value="">Select</option>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Blood Group
                    </label>
                    <select
                      value={form.bloodGroup}
                      onChange={handleField("bloodGroup")}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                    >
                      <option value="">Select</option>
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Emergency Contact
                  </label>
                  <input
                    type="tel"
                    value={form.emergencyContact}
                    onChange={handleField("emergencyContact")}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Address
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={handleField("address")}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Known Allergies (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.allergiesText}
                    onChange={handleField("allergiesText")}
                    placeholder="e.g., Penicillin, Sulfa"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Chronic Conditions (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.chronicText}
                    onChange={handleField("chronicText")}
                    placeholder="e.g., Hypertension, Type 2 Diabetes"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>
              </>
            )}

            {user?.role === "DOCTOR" && user?.doctorProfile && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Specialization
                  </label>
                  <input
                    type="text"
                    value={form.specialization}
                    onChange={handleField("specialization")}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Fee (৳ BDT)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={form.consultationFee}
                      onChange={handleField("consultationFee")}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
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
                      value={form.slotDurationMin}
                      onChange={handleField("slotDurationMin")}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Qualifications (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.qualificationsText}
                    onChange={handleField("qualificationsText")}
                    placeholder="e.g., MBBS (DMC), FCPS (Cardiology)"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                  />
                </div>
              </>
            )}
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={!hasProfileChanges || savingProfile}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>

        {/* Card 2: Password Change */}
        <form
          onSubmit={handlePasswordChange}
          className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
            <KeyRound className="h-5 w-5 text-teal-700" />
            <h2 className="font-heading text-base font-bold text-slate-900">
              Change Password
            </h2>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Current Password
              </label>
              <input
                type="password"
                value={passwordForm.oldPassword}
                onChange={(e) =>
                  setPasswordForm((prev) => ({
                    ...prev,
                    oldPassword: e.target.value,
                  }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                New Password
              </label>
              <input
                type="password"
                value={passwordForm.newPassword}
                onChange={(e) =>
                  setPasswordForm((prev) => ({
                    ...prev,
                    newPassword: e.target.value,
                  }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Confirm New Password
              </label>
              <input
                type="password"
                value={passwordForm.confirmPassword}
                onChange={(e) =>
                  setPasswordForm((prev) => ({
                    ...prev,
                    confirmPassword: e.target.value,
                  }))
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {savingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProfileSettings;
