import { configureStore } from "@reduxjs/toolkit";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";
import AuditLogExplorer from "../src/features/admin/AuditLogExplorer.jsx";
import StaffDoctorProvisioning from "../src/features/admin/StaffDoctorProvisioning.jsx";
import ConsultationWorkspace from "../src/features/doctor/ConsultationWorkspace.jsx";
import ReportsVault from "../src/features/patient/ReportsVault.jsx";
import Landing from "../src/features/public/Landing.jsx";
import CounterBillingDesk from "../src/features/staff/CounterBillingDesk.jsx";
import FrontDeskQueue from "../src/features/staff/FrontDeskQueue.jsx";
import LabPipelineDesk from "../src/features/staff/LabPipelineDesk.jsx";
import SlotGenerator from "../src/features/staff/SlotGenerator.jsx";
import api from "../src/services/api.js";
import authReducer from "../src/store/slices/authSlice.js";
import billingReducer from "../src/store/slices/billingSlice.js";
import branchReducer from "../src/store/slices/branchSlice.js";
import diagnosticReducer from "../src/store/slices/diagnosticSlice.js";
import notificationReducer from "../src/store/slices/notificationSlice.js";
import queueReducer from "../src/store/slices/queueSlice.js";

vi.mock("../src/hooks/useSocket.js", () => ({
  joinQueueRoom: vi.fn(),
  leaveQueueRoom: vi.fn(),
  useSocket: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock("../src/services/api.js", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

const createStore = (authUser, extraState = {}) =>
  configureStore({
    reducer: {
      auth: authReducer,
      branch: branchReducer,
      queue: queueReducer,
      diagnostic: diagnosticReducer,
      billing: billingReducer,
      notification: notificationReducer,
    },
    preloadedState: {
      auth: {
        user: authUser,
        accessToken: authUser ? "mock-jwt" : null,
        refreshToken: authUser ? "mock-ref" : null,
        isAuthenticated: Boolean(authUser),
      },
      branch: {
        branches: [{ id: "br-utt", code: "MC-DHK-UTT", name: "Medicore Uttara Flagship" }],
        loading: false,
        error: null,
      },
      ...extraState,
    },
  });

describe("Key Portal Components & Contract Regression Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("CounterBillingDesk skips /billing/summary for FRONT_DESK and renders invoices + hides Discount/Refund", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/billing/invoices") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "inv-1",
                  invoiceNumber: "INV-2026-0002",
                  status: "PARTIALLY_PAID",
                  subtotal: 2400,
                  discountAmount: 0,
                  netAmount: 2400,
                  paidAmount: 1000,
                  refundedAmount: 0,
                  dueAmount: 1400,
                  version: 1,
                  createdAt: "2026-12-29T00:00:00.000Z",
                  patient: { patientCode: "MC-PT-1001", user: { fullName: "Rafiqul Alam" } },
                },
              ],
              pagination: { currentPage: 1, totalPages: 1 },
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const store = createStore({
      id: "fd-1",
      role: "STAFF",
      staffDepartment: "FRONT_DESK",
      branchId: "br-utt",
      branch: { id: "br-utt", name: "Medicore Uttara Flagship" },
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <CounterBillingDesk />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getByText("INV-2026-0002")).toBeInTheDocument();
    });

    expect(api.get.mock.calls.some(([url]) => url === "/billing/summary")).toBe(false);
    expect(screen.getByRole("button", { name: /^Details$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Discount$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Refund$/i })).not.toBeInTheDocument();
  });

  test("CounterBillingDesk (FINANCE) hides Discount on PAID invoices, opens Details modal & Create Invoice stacked form", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation((url) => {
      if (url === "/billing/invoices") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "inv-paid",
                  invoiceNumber: "INV-PAID-01",
                  status: "PAID",
                  subtotal: 500,
                  discountAmount: 0,
                  netAmount: 500,
                  paidAmount: 500,
                  refundedAmount: 0,
                  dueAmount: 0,
                  version: 2,
                  createdAt: "2026-12-29T00:00:00.000Z",
                  patient: { patientCode: "MC-PT-1001", user: { fullName: "Rafiqul Alam" } },
                  items: [{ id: "i1", itemType: "OTHER", description: "Fee", quantity: 1, unitPrice: 500, totalPrice: 500 }],
                  transactions: [],
                },
              ],
              pagination: { currentPage: 1, totalPages: 1 },
            },
          },
        });
      }
      if (url === "/billing/summary") {
        return Promise.resolve({
          data: {
            data: {
              totals: {
                invoiceCount: 1,
                netBilled: 500,
                netCollected: 500,
                totalDiscount: 0,
                outstandingDue: 0,
                totalRefunded: 0,
              },
            },
          },
        });
      }
      if (url === "/billing/invoices/inv-paid") {
        return Promise.resolve({
          data: {
            data: {
              id: "inv-paid",
              invoiceNumber: "INV-PAID-01",
              status: "PAID",
              subtotal: 500,
              discountAmount: 0,
              netAmount: 500,
              paidAmount: 500,
              refundedAmount: 0,
              dueAmount: 0,
              version: 2,
              createdAt: "2026-12-29T00:00:00.000Z",
              branch: { name: "Medicore Uttara Flagship" },
              patient: { patientCode: "MC-PT-1001", user: { fullName: "Rafiqul Alam" } },
              items: [{ id: "i1", itemType: "OTHER", description: "Consultation Fee", quantity: 1, unitPrice: 500, totalPrice: 500 }],
              transactions: [],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    const store = createStore({
      id: "fin-1",
      role: "STAFF",
      staffDepartment: "FINANCE",
      branchId: "br-utt",
      branch: { id: "br-utt", name: "Medicore Uttara Flagship" },
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <CounterBillingDesk />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getByText("INV-PAID-01")).toBeInTheDocument();
    });

    expect(screen.getByText("Total Billed")).toBeInTheDocument();
    // Discount must be hidden on PAID invoice; Refund stays visible since paid > 0
    expect(screen.queryByRole("button", { name: /^Discount$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Refund$/i })).toBeInTheDocument();

    // Details modal opens cleanly
    await user.click(screen.getByRole("button", { name: /Details/i }));
    await waitFor(() => {
      expect(screen.getByText(/Invoice Details · INV-PAID-01/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Consultation Fee")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Close modal/i }));

    // Create Invoice modal displays Quick Patient Lookup and unclipped Unit Price label
    await user.click(screen.getByRole("button", { name: /Create Invoice/i }));
    expect(screen.getByText("Quick Patient Lookup")).toBeInTheDocument();
    expect(screen.getByText(/Unit Price \(৳ BDT\)/i)).toBeInTheDocument();
  });

  test("FrontDeskQueue & SlotGenerator unpack branch doctors from records and wire PatientLookupInput", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation((url) => {
      if (url === "/appointments/doctors") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "doc-1",
                  specialization: "Cardiology",
                  user: { fullName: "Dr. Farhana Rahman" },
                  schedules: [
                    { id: "s1", dayOfWeek: 0, startTime: "17:00", endTime: "19:30", slotDurationMin: 15 },
                    { id: "s2", dayOfWeek: 1, startTime: "17:00", endTime: "19:30", slotDurationMin: 15 },
                  ],
                },
              ],
            },
          },
        });
      }
      if (url === "/appointments/patients/search") {
        return Promise.resolve({
          data: {
            data: [
              { id: "p1", patientCode: "MC-PT-1002", fullName: "Tasnim Tabassum", phone: "+8801710000032" },
            ],
          },
        });
      }
      if (url === "/diagnostics/tests") {
        return Promise.resolve({ data: { data: [] } });
      }
      if (url === "/appointments/queue") {
        return Promise.resolve({
          data: { data: { currentServingSerial: 0, counts: {}, queue: [] } },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    const store = createStore({
      id: "fd-1",
      role: "STAFF",
      staffDepartment: "FRONT_DESK",
      branchId: "br-utt",
      branch: { id: "br-utt", name: "Medicore Uttara Flagship" },
    });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <FrontDeskQueue />
          <SlotGenerator />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Dr\. Farhana Rahman/i).length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.queryByText(/No scheduled doctors in branch/i)).not.toBeInTheDocument();

    // Grouped schedule appears once in SlotGenerator as Sun, Mon
    expect(screen.getByText(/Sun, Mon: 17:00–19:30/)).toBeInTheDocument();

    // Open Walk-In Booking modal and search patient by name
    await user.click(screen.getByRole("button", { name: /Walk-In Booking/i }));
    const lookupInput = screen.getByPlaceholderText(/Search patient by name/i);
    await user.type(lookupInput, "Tasnim");

    await waitFor(() => {
      expect(screen.getByText("Tasnim Tabassum")).toBeInTheDocument();
    });
    await user.click(screen.getByText("Tasnim Tabassum"));
    expect(screen.getByDisplayValue("MC-PT-1002")).toBeInTheDocument();
  });

  test("ReportsVault shows 5 pipeline stages, LabPipelineDesk renders Submit Results headers, AuditLogExplorer color-codes badges", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation((url) => {
      if (url === "/diagnostics/orders") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "ord-1",
                  orderCode: "LAB-2026-0003",
                  sampleCode: "SMP-UTT-9003",
                  status: "IN_LAB",
                  version: 2,
                  createdAt: "2026-12-29T00:00:00.000Z",
                  test: { code: "CBC-01", name: "Complete Blood Count", sampleType: "Blood", referenceRanges: { Hemoglobin: "13-17" } },
                  branch: { name: "Medicore Uttara Flagship" },
                  patient: { patientCode: "MC-PT-1001", user: { fullName: "Rafiqul Alam" } },
                },
              ],
              pagination: { currentPage: 1, totalPages: 1 },
            },
          },
        });
      }
      if (url === "/admin/audit-logs") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "log-1",
                  action: "CANCEL_APPOINTMENT",
                  entityType: "Appointment",
                  entityId: "a1",
                  createdAt: "2026-12-29T00:00:00.000Z",
                  actor: { fullName: "Rafiqul Alam" },
                  actorRole: "PATIENT",
                },
                {
                  id: "log-2",
                  action: "BOOK_APPOINTMENT",
                  entityType: "Appointment",
                  entityId: "a2",
                  createdAt: "2026-12-29T00:00:00.000Z",
                  actor: { fullName: "Nadia" },
                  actorRole: "STAFF",
                },
              ],
              pagination: { currentPage: 1, totalPages: 1 },
            },
          },
        });
      }
      if (url === "/admin/users") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "u-adm-check",
                  fullName: "Nadia Akter",
                  email: "frontdesk.uttara@medicore.com",
                  phone: "+8801710000011",
                  role: "STAFF",
                  staffDepartment: "FRONT_DESK",
                  status: "ACTIVE",
                  branch: { name: "Medicore Uttara Flagship" },
                },
              ],
              pagination: { currentPage: 1, totalPages: 1 },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });

    const labStore = createStore({
      id: "lab-1",
      role: "STAFF",
      staffDepartment: "LAB",
      branchId: "br-utt",
    });

    const { unmount } = render(
      <Provider store={labStore}>
        <MemoryRouter>
          <ReportsVault />
          <LabPipelineDesk />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/LAB-2026-0003/).length).toBeGreaterThanOrEqual(2);
    });

    // ReportsVault 5 steps for pending IN_LAB order (Pending Approval & Published exist in stepper alongside status tabs)
    expect(screen.getAllByText("Published").length).toBeGreaterThanOrEqual(2);

    // Open LabPipelineDesk Submit Lab Results modal
    await user.click(screen.getByRole("button", { name: /Submit Results/i }));
    expect(screen.getAllByText("Value *").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Reference Range").length).toBeGreaterThanOrEqual(1);
    unmount();

    const adminStore = createStore({ id: "adm-1", role: "ADMIN" });
    render(
      <Provider store={adminStore}>
        <MemoryRouter>
          <AuditLogExplorer />
          <StaffDoctorProvisioning />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getByText("CANCEL_APPOINTMENT")).toBeInTheDocument();
    });
    expect(screen.getByText("CANCEL_APPOINTMENT").className).toMatch(/rose/);
    expect(screen.getByText("BOOK_APPOINTMENT").className).toMatch(/emerald/);
    expect(screen.getByText("Account Access")).toBeInTheDocument();
    expect(screen.queryByText(/Kill-Switch/i)).not.toBeInTheDocument();
  });

  test("StaffDoctorProvisioning displays emailNotification confirmation after provisioning doctor", async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue({
      data: { data: { records: [], pagination: { currentPage: 1, totalPages: 1 } } },
    });
    api.post.mockResolvedValueOnce({
      data: {
        data: {
          doctor: {
            id: "doc-u1",
            fullName: "Dr. Samira Khan",
            email: "samira@medicore.com",
            doctorProfile: { bmdcRegistration: "BMDC-A-77100" },
          },
          temporaryPassword: "Mc@Temp9988",
          emailNotification: {
            sent: true,
            recipient: "samira@medicore.com",
          },
        },
      },
    });

    const adminStore = createStore({ id: "adm-1", role: "ADMIN" });
    render(
      <Provider store={adminStore}>
        <MemoryRouter>
          <StaffDoctorProvisioning />
        </MemoryRouter>
      </Provider>
    );

    await user.click(screen.getByRole("button", { name: /Onboard Doctor/i }));
    await user.type(screen.getByPlaceholderText("Dr. ..."), "Dr. Samira Khan");
    await user.type(screen.getByPlaceholderText("BMDC-A-..."), "BMDC-A-77100");
    const modalInputs = document.querySelectorAll('form input[type="email"], form input[type="tel"]');
    await user.type(modalInputs[0], "samira@medicore.com");
    await user.type(modalInputs[1], "+8801711223344");
    await user.type(screen.getByPlaceholderText("e.g., Cardiology"), "Dermatology");

    await user.click(screen.getAllByRole("button", { name: /Onboard Doctor/i })[1]);

    await waitFor(() => {
      expect(screen.getByText(/Onboarding email with sign-in link/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Mc@Temp9988")).toBeInTheDocument();
  });

  test("ConsultationWorkspace hydrates direct URL load via /appointments/my?limit=100 without 404 endpoint call", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/appointments/my") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "apt-99",
                  appointmentCode: "APT-DEMO-001",
                  serialNumber: 1,
                  status: "CHECKED_IN",
                  version: 2,
                  branchId: "br-utt",
                  appointmentDate: "2026-12-29T00:00:00.000Z",
                  patient: { id: "pat-1", patientCode: "MC-PT-1001", user: { fullName: "Rafiqul Alam" } },
                  branch: { name: "Medicore Uttara Flagship" },
                },
              ],
            },
          },
        });
      }
      if (url === "/diagnostics/tests") {
        return Promise.resolve({ data: { data: [] } });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    const docStore = createStore({ id: "doc-u", role: "DOCTOR" });
    render(
      <Provider store={docStore}>
        <MemoryRouter initialEntries={["/doctor/consultation/apt-99"]}>
          <Routes>
            <Route path="/doctor/consultation/:appointmentId" element={<ConsultationWorkspace />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getByText("Rafiqul Alam")).toBeInTheDocument();
    });
    expect(api.get).toHaveBeenCalledWith("/appointments/my", { params: { limit: 100 } });
  });

  test("Landing renders branches, specialty filter pills, grouped shifts, and public diagnostic test catalog", async () => {
    const user = userEvent.setup();
    api.get.mockImplementation((url) => {
      if (url === "/appointments/doctors") {
        return Promise.resolve({
          data: {
            data: {
              records: [
                {
                  id: "doc-1",
                  bmdcRegistration: "BMDC-44120",
                  specialization: "Cardiology",
                  consultationFee: 1200,
                  slotDurationMin: 15,
                  qualifications: ["MBBS", "FCPS (Cardiology)"],
                  user: { fullName: "Dr. Farhana Rahman" },
                  schedules: [
                    {
                      id: "s1",
                      dayOfWeek: 0,
                      startTime: "17:00",
                      endTime: "19:30",
                      branch: { id: "br-utt", name: "Medicore Uttara Flagship" },
                    },
                    {
                      id: "s2",
                      dayOfWeek: 1,
                      startTime: "17:00",
                      endTime: "19:30",
                      branch: { id: "br-utt", name: "Medicore Uttara Flagship" },
                    },
                  ],
                },
              ],
              pagination: { totalDocs: 1 },
            },
          },
        });
      }
      if (url === "/diagnostics/tests") {
        return Promise.resolve({
          data: {
            data: [
              {
                id: "t-1",
                code: "CBC-01",
                name: "Complete Blood Count",
                category: "Hematology",
                sampleType: "Blood",
                turnaroundHours: 6,
                price: 550,
              },
              {
                id: "t-2",
                code: "LIP-01",
                name: "Lipid Profile",
                category: "Biochemistry",
                sampleType: "Serum",
                turnaroundHours: 12,
                price: 1100,
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });

    const guestStore = createStore(null, {
      branch: {
        branches: [
          {
            id: "br-utt",
            code: "MC-DHK-UTT",
            name: "Medicore Uttara Flagship",
            city: "Dhaka",
            address: "Sector 7, Uttara",
            phone: "+8801710000001",
          },
        ],
        loading: false,
        error: null,
      },
    });

    render(
      <Provider store={guestStore}>
        <MemoryRouter>
          <Landing />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(screen.getByText("Dr. Farhana Rahman")).toBeInTheDocument();
      expect(screen.getByText("Complete Blood Count")).toBeInTheDocument();
    });

    expect(screen.getByText(/Medicore Uttara Flagship · Sun, Mon/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cardiology" })).toBeInTheDocument();
    expect(screen.getByText("৳550.00")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Biochemistry" }));
    expect(screen.queryByText("Complete Blood Count")).not.toBeInTheDocument();
    expect(screen.getByText("Lipid Profile")).toBeInTheDocument();
  });
});
