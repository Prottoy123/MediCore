import { configureStore } from "@reduxjs/toolkit";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import toast from "react-hot-toast";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";
import Navbar from "../src/components/common/Navbar.jsx";
import Sidebar from "../src/components/common/Sidebar.jsx";
import UserMenuDropdown from "../src/components/common/UserMenuDropdown.jsx";
import ForceChangeGuard from "../src/components/guards/ForceChangeGuard.jsx";
import RequireAuth from "../src/components/guards/RequireAuth.jsx";
import RoleGuard from "../src/components/guards/RoleGuard.jsx";
import Login from "../src/features/auth/Login.jsx";
import Register from "../src/features/auth/Register.jsx";
import authReducer from "../src/store/slices/authSlice.js";
import api from "../src/services/api.js";
import billingReducer from "../src/store/slices/billingSlice.js";
import branchReducer from "../src/store/slices/branchSlice.js";
import diagnosticReducer from "../src/store/slices/diagnosticSlice.js";
import notificationReducer from "../src/store/slices/notificationSlice.js";
import queueReducer from "../src/store/slices/queueSlice.js";

vi.mock("react-hot-toast", () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

const renderWithProviders = (ui, { preloadedAuth, initialEntries = ["/"] } = {}) => {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      branch: branchReducer,
      queue: queueReducer,
      diagnostic: diagnosticReducer,
      billing: billingReducer,
      notification: notificationReducer,
    },
    preloadedState: {
      auth: preloadedAuth || {
        user: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </Provider>
  );
};

describe("Navigation, Auth Guards & Role Firewall UI", () => {
  test("RequireAuth redirects unauthenticated visitor cleanly to /login without trap", () => {
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<div>Login Page Target</div>} />
        <Route element={<RequireAuth />}>
          <Route path="/patient/dashboard" element={<div>Secret Dashboard</div>} />
        </Route>
      </Routes>,
      { initialEntries: ["/patient/dashboard"] }
    );

    expect(screen.getByText("Login Page Target")).toBeInTheDocument();
    expect(screen.queryByText("Secret Dashboard")).not.toBeInTheDocument();
  });

  test("ForceChangeGuard redirects temp-password user to /setup-password", () => {
    renderWithProviders(
      <Routes>
        <Route path="/setup-password" element={<div>Setup Password Screen</div>} />
        <Route element={<ForceChangeGuard />}>
          <Route path="/staff/front-desk" element={<div>Staff Desk</div>} />
        </Route>
      </Routes>,
      {
        preloadedAuth: {
          user: { id: "u1", role: "STAFF", staffDepartment: "FRONT_DESK", mustChangePassword: true },
          accessToken: "tok",
          isAuthenticated: true,
        },
        initialEntries: ["/staff/front-desk"],
      }
    );

    expect(screen.getByText("Setup Password Screen")).toBeInTheDocument();
  });

  test("RoleGuard blocks FRONT_DESK from LAB routes and blocks non-approver Doctor from Report Approvals", () => {
    renderWithProviders(
      <Routes>
        <Route path="/staff/front-desk" element={<div>Front Desk Home</div>} />
        <Route
          element={
            <RoleGuard allowedRoles={["STAFF"]} allowedDepartments={["LAB", "OPERATIONS"]} />
          }
        >
          <Route path="/staff/lab" element={<div>Lab Pipeline</div>} />
        </Route>
      </Routes>,
      {
        preloadedAuth: {
          user: { id: "u1", role: "STAFF", staffDepartment: "FRONT_DESK" },
          accessToken: "tok",
          isAuthenticated: true,
        },
        initialEntries: ["/staff/lab"],
      }
    );

    expect(screen.getByText("Front Desk Home")).toBeInTheDocument();

    renderWithProviders(
      <Routes>
        <Route path="/doctor/queue" element={<div>Doctor Queue Home</div>} />
        <Route
          element={
            <RoleGuard allowedRoles={["DOCTOR"]} requireReportApproval={true} />
          }
        >
          <Route path="/doctor/approvals" element={<div>Approvals Page</div>} />
        </Route>
      </Routes>,
      {
        preloadedAuth: {
          user: {
            id: "d1",
            role: "DOCTOR",
            doctorProfile: { id: "dp1", canApproveReports: false },
          },
          accessToken: "tok",
          isAuthenticated: true,
        },
        initialEntries: ["/doctor/approvals"],
      }
    );

    expect(screen.getByText("Doctor Queue Home")).toBeInTheDocument();
  });

  test("Sidebar removes Profile & Security link while UserMenuDropdown exposes it, and Navbar has no redundant Back button", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <div>
        <Navbar onMenuClick={() => {}} />
        <Sidebar isOpen={true} onClose={() => {}} />
      </div>,
      {
        preloadedAuth: {
          user: {
            id: "u1",
            fullName: "Nadia Akter",
            role: "STAFF",
            staffDepartment: "FRONT_DESK",
            branch: { id: "b1", name: "Medicore Uttara Flagship", code: "MC-DHK-UTT" },
          },
          accessToken: "tok",
          isAuthenticated: true,
        },
      }
    );

    // Navbar must not render a Back button on top-level shell
    expect(screen.queryByRole("button", { name: /^Back$/i })).not.toBeInTheDocument();

    // Sidebar must have Front Desk Queue, Slot Generator, Counter Billing, and NO Profile & Security
    expect(screen.getByText("Front Desk Queue")).toBeInTheDocument();
    expect(screen.getByText("Slot Generator")).toBeInTheDocument();
    expect(screen.getByText("Counter Billing")).toBeInTheDocument();
    expect(screen.queryByText(/Profile & Security/i)).not.toBeInTheDocument();

    // Top-right user menu contains Profile & Security when opened
    await user.click(screen.getByText("Nadia Akter"));
    expect(screen.getByRole("link", { name: /Profile & Security/i })).toHaveAttribute(
      "href",
      "/profile"
    );
  });

  test("Login and Register use explicit <Link to='/'> for Back to Home and MediCore logo", () => {
    const { unmount } = renderWithProviders(<Login />);
    const backLinksLogin = screen.getAllByRole("link", { name: /Back to Home|MediCore/i });
    expect(backLinksLogin.length).toBeGreaterThanOrEqual(2);
    for (const el of backLinksLogin) {
      expect(el).toHaveAttribute("href", "/");
    }
    unmount();

    renderWithProviders(<Register />);
    const backToHomeReg = screen.getByRole("link", { name: /Back to Home/i });
    expect(backToHomeReg).toHaveAttribute("href", "/");
  });

  test("Login prefills email and displays onboarding guidance from ?email=...&onboarding=1", () => {
    renderWithProviders(<Login />, {
      initialEntries: ["/login?email=dr.hasan%40medicore.com&onboarding=1"],
    });

    expect(screen.getByLabelText(/Email or Phone/i)).toHaveValue("dr.hasan@medicore.com");
    expect(screen.getByText(/Account Onboarding:/i)).toBeInTheDocument();
  });

  test("Sign Out from protected route navigates cleanly to homepage / even if /auth/logout returns 401", async () => {
    const user = userEvent.setup();
    const postSpy = vi
      .spyOn(api, "post")
      .mockRejectedValueOnce({ response: { status: 401 } });

    renderWithProviders(
      <Routes>
        <Route path="/" element={<div>Public Homepage Target</div>} />
        <Route path="/login" element={<div>Login Page Target</div>} />
        <Route element={<RequireAuth />}>
          <Route
            path="/patient/dashboard"
            element={<UserMenuDropdown />}
          />
        </Route>
      </Routes>,
      {
        preloadedAuth: {
          user: { id: "pat-1", fullName: "Rafiqul Alam", role: "PATIENT" },
          accessToken: "expired-tok",
          isAuthenticated: true,
        },
        initialEntries: ["/patient/dashboard"],
      }
    );

    await user.click(screen.getByText("Rafiqul Alam"));
    await user.click(screen.getByRole("button", { name: /Sign Out/i }));

    expect(await screen.findByText("Public Homepage Target")).toBeInTheDocument();
    expect(screen.queryByText("Login Page Target")).not.toBeInTheDocument();
    postSpy.mockRestore();
  });

  test("api response interceptor skips 401 refresh/login redirect on /auth/logout and when logging out", async () => {
    const originalAdapter = api.defaults.adapter;
    const axiosPostSpy = vi.spyOn(axios, "post").mockRejectedValue(new Error("should not call refresh"));
    toast.error.mockClear();

    api.defaults.adapter = async (config) => {
      throw Object.assign(new Error("Request failed with status code 401"), {
        config,
        response: { status: 401, data: { message: "jwt expired" } },
      });
    };

    try {
      await expect(api.post("/auth/logout")).rejects.toBeDefined();
      api.setLoggingOut(true);
      await expect(api.get("/notifications")).rejects.toBeDefined();

      expect(axiosPostSpy).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    } finally {
      api.setLoggingOut(false);
      api.defaults.adapter = originalAdapter;
      axiosPostSpy.mockRestore();
    }
  });
});
