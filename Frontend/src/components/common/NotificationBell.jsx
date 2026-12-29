import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchNotifications,
  markAllRead,
  markNotificationRead,
} from "../../store/slices/notificationSlice.js";
import { formatDateTime } from "../../utils/formatters.js";

const NotificationBell = () => {
  const dispatch = useDispatch();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const { items, unreadCount, loading } = useSelector(
    (state) => state.notification
  );

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      dispatch(fetchNotifications({ limit: 15 }));
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={handleToggle}
        className="relative rounded-xl border border-slate-200/80 bg-white p-2.5 text-slate-600 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-xs font-semibold tabular-nums text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-lg sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
            <div>
              <span className="font-heading text-sm font-bold text-slate-900">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="ml-2 font-mono text-xs tabular-nums text-teal-700">
                  {unreadCount} unread
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => dispatch(markAllRead())}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {loading && items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                Loading notifications...
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                You are all caught up.
              </p>
            ) : (
              items.slice(0, 15).map((item) => (
                <button
                  key={item.id || `${item.title}-${item.createdAt}`}
                  type="button"
                  onClick={() => {
                    if (item.id && !item.isRead) {
                      dispatch(markNotificationRead(item.id));
                    }
                  }}
                  className={`block w-full px-4 py-3 text-left transition hover:bg-slate-50 ${
                    !item.isRead ? "bg-teal-50/40" : "bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </p>
                    {!item.isRead && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-teal-700" />
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                    {item.message}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {formatDateTime(item.createdAt)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
