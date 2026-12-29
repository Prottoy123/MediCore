import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, test, vi } from "vitest";
import authReducer, {
  clearMustChangePassword,
  logoutState,
  setCredentials,
} from "../src/store/slices/authSlice.js";
import billingReducer, {
  fetchBillingSummary,
  fetchInvoices,
} from "../src/store/slices/billingSlice.js";
import notificationReducer, {
  markAllRead,
  markNotificationRead,
  pushLiveNotification,
} from "../src/store/slices/notificationSlice.js";
import queueReducer, {
  applyLiveQueueUpdate,
} from "../src/store/slices/queueSlice.js";
import {
  formatBDT,
  formatDateOnly,
  getLocalTodayDate,
  getRoleHomePath,
  groupDoctorSchedules,
  toDateInputValue,
} from "../src/utils/formatters.js";

describe("Frontend Formatters & Timezone Helpers", () => {
  test("formatBDT formats currency safely with Bangladeshi Taka prefix", () => {
    expect(formatBDT(2400)).toBe("৳2,400.00");
    expect(formatBDT(0)).toBe("৳0.00");
    expect(formatBDT("bad")).toBe("৳0.00");
  });

  test("formatDateOnly and toDateInputValue prevent UTC day-shift regression", () => {
    expect(formatDateOnly("2026-12-29T00:00:00.000Z")).toBe("29 Dec 2026");
    expect(toDateInputValue("2026-05-14T00:00:00.000Z")).toBe("2026-05-14");
  });

  test("getLocalTodayDate uses local calendar components (no premature UTC yesterday shift)", () => {
    vi.useFakeTimers();
    // Simulate a Date whose local calendar getters reflect Dec 29
    const localDate = new Date(2026, 11, 29, 0, 30, 0);
    vi.setSystemTime(localDate);
    expect(getLocalTodayDate()).toBe("2026-12-29");
  });

  test("groupDoctorSchedules merges repeated branch shifts into one concise row", () => {
    const schedules = [0, 1, 2, 3, 4, 6].map((dayOfWeek, idx) => ({
      id: `s-${idx}`,
      dayOfWeek,
      startTime: "17:00",
      endTime: "19:30",
      slotDurationMin: 15,
      branch: { id: "b-utt", name: "Medicore Uttara Flagship" },
    }));
    const grouped = groupDoctorSchedules(schedules);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].branchName).toBe("Medicore Uttara Flagship");
    expect(grouped[0].daysLabel).toBe("Sun, Mon, Tue, Wed, Thu, Sat");
    expect(grouped[0].startTime).toBe("17:00");
    expect(grouped[0].endTime).toBe("19:30");
  });

  test("getRoleHomePath enforces mustChangePassword and resolves every role/department", () => {
    expect(getRoleHomePath(null)).toBe("/login");
    expect(
      getRoleHomePath({ role: "STAFF", staffDepartment: "LAB", mustChangePassword: true })
    ).toBe("/setup-password");
    expect(getRoleHomePath({ role: "PATIENT" })).toBe("/patient/dashboard");
    expect(getRoleHomePath({ role: "DOCTOR" })).toBe("/doctor/queue");
    expect(getRoleHomePath({ role: "ADMIN" })).toBe("/admin/dashboard");
    expect(getRoleHomePath({ role: "STAFF", staffDepartment: "LAB" })).toBe("/staff/lab");
    expect(getRoleHomePath({ role: "STAFF", staffDepartment: "FINANCE" })).toBe("/staff/billing");
    expect(getRoleHomePath({ role: "STAFF", staffDepartment: "FRONT_DESK" })).toBe("/staff/front-desk");
  });
});

describe("Redux Slices State & Concurrency Integrity", () => {
  test("billingSlice keeps loading=true for invoices even when summary resolves first (prevents No invoices flash)", () => {
    const store = configureStore({ reducer: { billing: billingReducer } });

    store.dispatch({ type: fetchInvoices.pending.type });
    store.dispatch({ type: fetchBillingSummary.pending.type });
    store.dispatch({
      type: fetchBillingSummary.fulfilled.type,
      payload: { totals: { netBilled: 2400 } },
    });

    // Summary is ready, but invoices are STILL loading -> loading must stay true!
    expect(store.getState().billing.summary.totals.netBilled).toBe(2400);
    expect(store.getState().billing.summaryLoading).toBe(false);
    expect(store.getState().billing.loading).toBe(true);

    store.dispatch({
      type: fetchInvoices.fulfilled.type,
      payload: { records: [{ id: "inv-1", invoiceNumber: "INV-2026-0002" }], pagination: { totalDocs: 1 } },
    });

    expect(store.getState().billing.loading).toBe(false);
    expect(store.getState().billing.invoices).toHaveLength(1);
  });

  test("queueSlice merges anonymized Socket updates while preserving operational PII for Doctor/Staff", () => {
    const preloadedQueue = {
      activeQueue: {
        currentServingSerial: 0,
        delayMinutes: 0,
        counts: { waiting: 1 },
        queue: [
          {
            appointmentId: "apt-1",
            serialNumber: 1,
            status: "BOOKED",
            delayMinutes: 0,
            patient: { fullName: "Rafiqul Alam", patientCode: "MC-PT-1001" },
          },
        ],
      },
      availableSlots: [],
      needsOperationalRefresh: false,
      loading: false,
      error: null,
    };

    const next = queueReducer(
      preloadedQueue,
      applyLiveQueueUpdate({
        currentServingSerial: 1,
        delayMinutes: 15,
        counts: { waiting: 1 },
        queue: [{ serialNumber: 1, status: "CHECKED_IN", delayMinutes: 15 }],
      })
    );

    expect(next.activeQueue.queue[0].status).toBe("CHECKED_IN");
    expect(next.activeQueue.queue[0].patient.fullName).toBe("Rafiqul Alam");
    expect(next.needsOperationalRefresh).toBe(false);
  });

  test("notificationSlice deduplicates live push notifications and tracks unread count", () => {
    const store = configureStore({ reducer: { notification: notificationReducer } });

    store.dispatch(pushLiveNotification({ id: "n-1", title: "Lab Report Ready", isRead: false }));
    store.dispatch(pushLiveNotification({ id: "n-1", title: "Lab Report Ready", isRead: false }));
    expect(store.getState().notification.items).toHaveLength(1);
    expect(store.getState().notification.unreadCount).toBe(1);

    store.dispatch({ type: markNotificationRead.fulfilled.type, payload: { id: "n-1" } });
    expect(store.getState().notification.unreadCount).toBe(0);

    store.dispatch(pushLiveNotification({ id: "n-2", title: "Delay", isRead: false }));
    store.dispatch({ type: markAllRead.fulfilled.type });
    expect(store.getState().notification.unreadCount).toBe(0);
    expect(store.getState().notification.items.every((n) => n.isRead)).toBe(true);
  });

  test("authSlice sets credentials, clears mustChangePassword, and resets cleanly on logout", () => {
    const store = configureStore({ reducer: { auth: authReducer } });
    store.dispatch(
      setCredentials({
        user: { id: "u1", role: "STAFF", mustChangePassword: true },
        accessToken: "jwt-1",
      })
    );
    expect(store.getState().auth.isAuthenticated).toBe(true);
    store.dispatch(clearMustChangePassword());
    expect(store.getState().auth.user.mustChangePassword).toBe(false);
    store.dispatch(logoutState());
    expect(store.getState().auth.isAuthenticated).toBe(false);
  });
});
