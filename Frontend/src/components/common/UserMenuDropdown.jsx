import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, LogOut, User } from "lucide-react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api.js";
import { logoutState } from "../../store/slices/authSlice.js";
import { clearBillingState } from "../../store/slices/billingSlice.js";
import { clearDiagnosticState } from "../../store/slices/diagnosticSlice.js";
import { clearNotificationsState } from "../../store/slices/notificationSlice.js";
import { clearQueueState } from "../../store/slices/queueSlice.js";

const UserMenuDropdown = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const { user } = useSelector((state) => state.auth);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Zombie-safe logout: suppress 401 login redirect, leave protected route first, then clear state
  const handleLogout = async () => {
    api.setLoggingOut?.(true);
    try {
      await api.post("/auth/logout");
    } catch (_error) {
      // Proceed with client cleanup even if token already expired
    } finally {
      flushSync(() => {
        navigate("/", { replace: true });
      });
      dispatch(logoutState());
      dispatch(clearQueueState());
      dispatch(clearDiagnosticState());
      dispatch(clearBillingState());
      dispatch(clearNotificationsState());
      api.setLoggingOut?.(false);
      toast.success("Logged out successfully");
    }
  };

  if (!user) return null;

  const roleLabel = user.staffDepartment
    ? `${user.role} · ${user.staffDepartment.replace(/_/g, " ")}`
    : user.role;

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-left shadow-xs transition hover:bg-slate-50"
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
          {user.fullName?.charAt(0)?.toUpperCase() || "U"}
        </div>
        <div className="hidden sm:block">
          <p className="text-sm font-semibold leading-tight text-slate-900">
            {user.fullName}
          </p>
          <p className="text-xs text-slate-500">{roleLabel}</p>
        </div>
        <ChevronDown className="h-4 w-4 text-slate-400" />
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200/80 bg-white py-1.5 shadow-lg">
          <Link
            to="/profile"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <User className="h-4 w-4 text-slate-400" />
            Profile &amp; Security
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-rose-600 hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
};

export default UserMenuDropdown;
