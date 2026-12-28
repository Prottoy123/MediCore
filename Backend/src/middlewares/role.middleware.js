import { ApiError } from "../utils/ApiError.js";

/**
 * Restricts route access by user role and, for STAFF users, by staff department.
 *
 * @param {string[]} [allowedRoles=[]] - Roles allowed to access the route.
 * @param {string[]} [allowedDepartments=[]] - Staff departments allowed when role is "STAFF".
 * @returns {Function} Express middleware function.
 */
const restrictTo = (allowedRoles = [], allowedDepartments = []) => {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication required"));
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(403, "Access denied: insufficient role permissions")
      );
    }

    // For STAFF users, also verify their department when allowedDepartments is provided
    if (req.user.role === "STAFF" && allowedDepartments.length > 0) {
      if (
        !req.user.staffDepartment ||
        !allowedDepartments.includes(req.user.staffDepartment)
      ) {
        return next(
          new ApiError(403, "Access denied: department not authorized")
        );
      }
    }

    return next();
  };
};

export { restrictTo };
export default restrictTo;
