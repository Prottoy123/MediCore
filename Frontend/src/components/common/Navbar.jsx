import { Building2, Menu } from "lucide-react";
import { useSelector } from "react-redux";
import NotificationBell from "./NotificationBell.jsx";
import UserMenuDropdown from "./UserMenuDropdown.jsx";

const Navbar = ({ onMenuClick }) => {
  const { user } = useSelector((state) => state.auth);

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-xl border border-slate-200/80 bg-white p-2 text-slate-600 transition hover:bg-slate-100 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        {user?.branch ? (
          <span className="hidden items-center gap-1.5 rounded-full border border-teal-200/80 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 sm:inline-flex">
            <Building2 className="h-3.5 w-3.5" />
            <span>{user.branch.name}</span>
            {user.branch.code && (
              <span className="font-mono text-xs text-teal-700">
                ({user.branch.code})
              </span>
            )}
          </span>
        ) : (
          <span className="hidden text-sm font-medium text-slate-500 md:inline">
            MediCore Multi-Branch Network
          </span>
        )}
      </div>

      <div className="flex items-center gap-3">
        <NotificationBell />
        <UserMenuDropdown />
      </div>
    </header>
  );
};

export default Navbar;
