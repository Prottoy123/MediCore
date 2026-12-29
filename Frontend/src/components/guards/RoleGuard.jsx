import { useEffect } from "react";
import toast from "react-hot-toast";
import { useSelector } from "react-redux";
import { Navigate, Outlet } from "react-router-dom";
import { getRoleHomePath } from "../../utils/formatters.js";

/**
 * Frontend mirror of backend restrictTo(allowedRoles, allowedDepartments).
 * Blocks unauthorized roles or STAFF departments and redirects safely.
 */
const RoleGuard = ({
  allowedRoles = [],
  allowedDepartments = [],
  requireReportApproval = false,
  children,
}) => {
  const { user } = useSelector((state) => state.auth);

  const isRoleAllowed =
    allowedRoles.length === 0 || (user && allowedRoles.includes(user.role));

  const isDepartmentAllowed =
    user?.role !== "STAFF" ||
    allowedDepartments.length === 0 ||
    (user.staffDepartment && allowedDepartments.includes(user.staffDepartment));

  const isApproverAllowed =
    !requireReportApproval || Boolean(user?.doctorProfile?.canApproveReports);

  const isAuthorized = Boolean(
    user && isRoleAllowed && isDepartmentAllowed && isApproverAllowed
  );

  useEffect(() => {
    if (user && !isAuthorized) {
      toast.error("Access Denied", { id: "role-guard-denied" });
    }
  }, [user, isAuthorized]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!isAuthorized) {
    return <Navigate to={getRoleHomePath(user)} replace />;
  }

  return children || <Outlet />;
};

export default RoleGuard;
