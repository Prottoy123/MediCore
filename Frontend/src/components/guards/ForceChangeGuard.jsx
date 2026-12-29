import { useSelector } from "react-redux";
import { Navigate, Outlet } from "react-router-dom";

/**
 * Quarantine gate: redirects newly provisioned STAFF/DOCTOR users to /setup-password
 * until they replace their temporary password (mustChangePassword === false).
 */
const ForceChangeGuard = ({ children }) => {
  const { user } = useSelector((state) => state.auth);

  if (user?.mustChangePassword) {
    return <Navigate to="/setup-password" replace />;
  }

  return children || <Outlet />;
};

export default ForceChangeGuard;
