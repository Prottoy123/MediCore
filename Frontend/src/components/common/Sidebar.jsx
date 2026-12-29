import {
  Activity,
  Building2,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileText,
  FlaskConical,
  LayoutDashboard,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useSelector } from "react-redux";
import { Link, NavLink } from "react-router-dom";

const getNavItemsForUser = (user) => {
  if (!user) return [];

  if (user.role === "PATIENT") {
    return [
      { to: "/patient/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { to: "/patient/doctors", label: "Find Doctors", icon: Stethoscope },
      { to: "/patient/reports", label: "Lab Reports", icon: FileText },
      { to: "/patient/billing", label: "My Billing", icon: CreditCard },
    ];
  }

  if (user.role === "DOCTOR") {
    const items = [
      { to: "/doctor/queue", label: "Today's Queue", icon: Activity },
    ];
    if (user.doctorProfile?.canApproveReports) {
      items.push({
        to: "/doctor/approvals",
        label: "Report Approvals",
        icon: ClipboardCheck,
      });
    }
    return items;
  }

  if (user.role === "STAFF") {
    const dept = user.staffDepartment;
    const items = [];

    if (["FRONT_DESK", "OPERATIONS"].includes(dept)) {
      items.push(
        { to: "/staff/front-desk", label: "Front Desk Queue", icon: UserCheck },
        { to: "/staff/slots", label: "Slot Generator", icon: CalendarClock }
      );
    }

    if (["LAB", "OPERATIONS"].includes(dept)) {
      items.push({
        to: "/staff/lab",
        label: "Lab Pipeline",
        icon: FlaskConical,
      });
    }

    if (["FRONT_DESK", "FINANCE", "OPERATIONS"].includes(dept)) {
      items.push({
        to: "/staff/billing",
        label: "Counter Billing",
        icon: CreditCard,
      });
    }

    return items;
  }

  if (user.role === "ADMIN") {
    return [
      { to: "/admin/dashboard", label: "Analytics", icon: LayoutDashboard },
      { to: "/admin/branches", label: "Branches", icon: Building2 },
      { to: "/admin/users", label: "Users & Onboarding", icon: Users },
      { to: "/admin/audit-logs", label: "Audit Logs", icon: ShieldCheck },
    ];
  }

  return [];
};

const Sidebar = ({ isOpen, onClose }) => {
  const { user } = useSelector((state) => state.auth);
  const navItems = getNavItemsForUser(user);

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition ${
      isActive
        ? "border-l-[3px] border-teal-700 bg-teal-50/90 font-semibold text-teal-900 shadow-xs"
        : "font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
    }`;

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-68 flex-col border-r border-slate-200/80 bg-white shadow-xs transition-transform duration-200 lg:static lg:w-64 lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 font-heading text-base font-bold text-white shadow-xs">
              M
            </div>
            <div>
              <span className="font-heading text-lg font-bold tracking-tight text-slate-900">
                MediCore
              </span>
              <p className="text-xs text-slate-500">Clinical Portal</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
          <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={linkClass}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {user?.patientProfile?.patientCode ? (
          <div className="border-t border-slate-200/80 p-4">
            <div className="rounded-xl border border-teal-200/70 bg-teal-50/50 px-3.5 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                Unified Patient ID
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-teal-900">
                {user.patientProfile.patientCode}
              </p>
            </div>
          </div>
        ) : (
          user && (
            <div className="border-t border-slate-200/80 p-4">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5">
                <p className="text-xs font-medium text-slate-500">Signed in as</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-slate-800">
                  {user.staffDepartment
                    ? `${user.role} · ${user.staffDepartment.replace(/_/g, " ")}`
                    : user.role}
                </p>
              </div>
            </div>
          )
        )}
      </aside>
    </>
  );
};

export default Sidebar;
