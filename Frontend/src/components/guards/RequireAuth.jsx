import { useSelector } from "react-redux";
import { Navigate, Outlet, useLocation } from "react-router-dom";

/**
 * Ensures the user has an authenticated session before accessing protected routes.
 */
const RequireAuth = ({ children }) => {
  const location = useLocation();
  const { isAuthenticated, accessToken } = useSelector((state) => state.auth);

  if (!isAuthenticated || !accessToken) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children || <Outlet />;
};

export default RequireAuth;
