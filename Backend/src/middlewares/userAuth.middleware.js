import { prisma } from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { verifyAccessToken } from "../utils/token.js";

/**
 * Verifies the JWT access token from the Authorization Bearer header or accessToken cookie,
 * loads the minimal active user record from PostgreSQL, and attaches it to req.user.
 */
const verifyJWT = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : null;

  const token = req.cookies?.accessToken || bearerToken;

  if (!token) {
    throw new ApiError(401, "Unauthorized: authentication token is required");
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new ApiError(401, "Unauthorized: access token has expired");
    }
    throw new ApiError(401, "Unauthorized: invalid access token");
  }

  const userId = decoded?.id ?? decoded?.sub;
  if (!userId) {
    throw new ApiError(401, "Unauthorized: invalid token payload");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      staffDepartment: true,
      branchId: true,
      status: true,
    },
  });

  if (!user) {
    throw new ApiError(401, "Unauthorized: user account no longer exists");
  }

  if (user.status !== "ACTIVE") {
    throw new ApiError(403, "Forbidden: user account is not active");
  }

  req.user = user;
  next();
});

export { verifyJWT };
export default verifyJWT;
