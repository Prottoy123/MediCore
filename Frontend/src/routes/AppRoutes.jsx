import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "../components/common/AppLayout.jsx";
import ForceChangeGuard from "../components/guards/ForceChangeGuard.jsx";
import RequireAuth from "../components/guards/RequireAuth.jsx";
import RoleGuard from "../components/guards/RoleGuard.jsx";
import Loader from "../components/ui/Loader.jsx";

const Landing = lazy(() => import("../features/public/Landing.jsx"));
const Login = lazy(() => import("../features/auth/Login.jsx"));
const Register = lazy(() => import("../features/auth/Register.jsx"));
const SetupPassword = lazy(() => import("../features/auth/SetupPassword.jsx"));
const ProfileSettings = lazy(
  () => import("../features/auth/ProfileSettings.jsx")
);

const PatientDashboard = lazy(
  () => import("../features/patient/PatientDashboard.jsx")
);
const DoctorDiscovery = lazy(
  () => import("../features/patient/DoctorDiscovery.jsx")
);
const BookAppointment = lazy(
  () => import("../features/patient/BookAppointment.jsx")
);
const LiveQueueTracker = lazy(
  () => import("../features/patient/LiveQueueTracker.jsx")
);
const ReportsVault = lazy(
  () => import("../features/patient/ReportsVault.jsx")
);
const PatientBilling = lazy(
  () => import("../features/patient/PatientBilling.jsx")
);

const DoctorQueueDesk = lazy(
  () => import("../features/doctor/DoctorQueueDesk.jsx")
);
const ConsultationWorkspace = lazy(
  () => import("../features/doctor/ConsultationWorkspace.jsx")
);
const ReportApprovalDesk = lazy(
  () => import("../features/doctor/ReportApprovalDesk.jsx")
);

const FrontDeskQueue = lazy(
  () => import("../features/staff/FrontDeskQueue.jsx")
);
const SlotGenerator = lazy(() => import("../features/staff/SlotGenerator.jsx"));
const LabPipelineDesk = lazy(
  () => import("../features/staff/LabPipelineDesk.jsx")
);
const CounterBillingDesk = lazy(
  () => import("../features/staff/CounterBillingDesk.jsx")
);

const AdminAnalyticsDashboard = lazy(
  () => import("../features/admin/AdminAnalyticsDashboard.jsx")
);
const BranchManager = lazy(() => import("../features/admin/BranchManager.jsx"));
const StaffDoctorProvisioning = lazy(
  () => import("../features/admin/StaffDoctorProvisioning.jsx")
);
const AuditLogExplorer = lazy(
  () => import("../features/admin/AuditLogExplorer.jsx")
);

const AppRoutes = () => {
  return (
    <Suspense fallback={<Loader fullScreen label="Loading workspace..." />}>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Quarantine Route (inside RequireAuth, outside ForceChangeGuard to prevent redirect loops) */}
        <Route element={<RequireAuth />}>
          <Route path="/setup-password" element={<SetupPassword />} />
        </Route>

        {/* Protected Authenticated Workspace */}
        <Route element={<RequireAuth />}>
          <Route element={<ForceChangeGuard />}>
            <Route element={<AppLayout />}>
              {/* Global Authenticated Route */}
              <Route path="/profile" element={<ProfileSettings />} />

              {/* Patient Routes */}
              <Route element={<RoleGuard allowedRoles={["PATIENT"]} />}>
                <Route
                  path="/patient/dashboard"
                  element={<PatientDashboard />}
                />
                <Route path="/patient/doctors" element={<DoctorDiscovery />} />
                <Route
                  path="/patient/book/:doctorId"
                  element={<BookAppointment />}
                />
                <Route
                  path="/patient/queue/:appointmentId"
                  element={<LiveQueueTracker />}
                />
                <Route path="/patient/reports" element={<ReportsVault />} />
                <Route path="/patient/billing" element={<PatientBilling />} />
              </Route>

              {/* Doctor Routes */}
              <Route element={<RoleGuard allowedRoles={["DOCTOR"]} />}>
                <Route path="/doctor/queue" element={<DoctorQueueDesk />} />
                <Route
                  path="/doctor/consultation/:appointmentId"
                  element={<ConsultationWorkspace />}
                />
              </Route>
              <Route
                element={
                  <RoleGuard
                    allowedRoles={["DOCTOR"]}
                    requireReportApproval={true}
                  />
                }
              >
                <Route
                  path="/doctor/approvals"
                  element={<ReportApprovalDesk />}
                />
              </Route>

              {/* Staff Routes (Role + Department Firewall) */}
              <Route
                element={
                  <RoleGuard
                    allowedRoles={["STAFF"]}
                    allowedDepartments={["FRONT_DESK", "OPERATIONS"]}
                  />
                }
              >
                <Route path="/staff/front-desk" element={<FrontDeskQueue />} />
                <Route path="/staff/slots" element={<SlotGenerator />} />
              </Route>

              <Route
                element={
                  <RoleGuard
                    allowedRoles={["STAFF"]}
                    allowedDepartments={["LAB", "OPERATIONS"]}
                  />
                }
              >
                <Route path="/staff/lab" element={<LabPipelineDesk />} />
              </Route>

              <Route
                element={
                  <RoleGuard
                    allowedRoles={["STAFF"]}
                    allowedDepartments={["FRONT_DESK", "FINANCE", "OPERATIONS"]}
                  />
                }
              >
                <Route path="/staff/billing" element={<CounterBillingDesk />} />
              </Route>

              {/* Admin Routes */}
              <Route element={<RoleGuard allowedRoles={["ADMIN"]} />}>
                <Route
                  path="/admin/dashboard"
                  element={<AdminAnalyticsDashboard />}
                />
                <Route path="/admin/branches" element={<BranchManager />} />
                <Route
                  path="/admin/users"
                  element={<StaffDoctorProvisioning />}
                />
                <Route path="/admin/audit-logs" element={<AuditLogExplorer />} />
              </Route>
            </Route>
          </Route>
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
