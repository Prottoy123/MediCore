import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, KeyRound, LogOut, ShieldAlert } from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import api from "../../services/api.js";
import {
  clearMustChangePassword,
  logoutState,
  updateTokens,
} from "../../store/slices/authSlice.js";
import { getRoleHomePath } from "../../utils/formatters.js";

const SetupPassword = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (user && !user.mustChangePassword) {
      navigate(getRoleHomePath(user), { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");

    if (!oldPassword || !newPassword || !confirmPassword) {
      setErrorMessage("All password fields are required.");
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword === oldPassword) {
      setErrorMessage("New password must differ from your temporary password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("New password and confirmation do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.patch("/auth/change-password", {
        oldPassword,
        newPassword,
      });

      const { accessToken, refreshToken } = response.data?.data || {};
      dispatch(clearMustChangePassword());
      if (accessToken) {
        dispatch(updateTokens({ accessToken, refreshToken }));
      }

      toast.success("Password updated! Workspace unlocked.");
      navigate(
        getRoleHomePath({ ...user, mustChangePassword: false }),
        { replace: true }
      );
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message || "Failed to update password."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async (redirectPath = "/") => {
    api.setLoggingOut?.(true);
    try {
      await api.post("/auth/logout");
    } catch (_error) {
      // Clear local session regardless
    } finally {
      flushSync(() => {
        navigate(redirectPath, { replace: true });
      });
      dispatch(logoutState());
      api.setLoggingOut?.(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F6F5] px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div>
          <button
            type="button"
            onClick={() => handleSignOut("/login")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-teal-600/40 hover:bg-teal-50/50 hover:text-teal-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Sign In</span>
          </button>
        </div>
        <div className="w-full rounded-xl border border-slate-200/80 bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <button
            type="button"
            onClick={() => handleSignOut("/")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>

        <h1 className="mt-5 font-heading text-xl font-bold text-slate-900">
          Set Your Personal Password
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Welcome, <span className="font-semibold">{user?.fullName}</span>. Your
          account was created with a one-time temporary password and must be
          updated before accessing your workspace.
        </p>

        {errorMessage && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Temporary / Current Password
            </label>
            <input
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              placeholder="Enter temporary password"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Choose a strong password"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Confirm New Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? "Updating Password..." : "Update Password & Continue"}
          </button>
        </form>
        </div>
      </div>
    </div>
  );
};

export default SetupPassword;
