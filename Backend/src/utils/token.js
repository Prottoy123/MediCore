import crypto from "crypto";
import jwt from "jsonwebtoken";

// Generate short-lived access token and long-lived refresh token
export const generateTokens = (user) => {
  const payload = {
    id: user.id,
    userId: user.id, // Compatibility alias if middleware reads decoded.userId
    role: user.role,
    staffDepartment: user.staffDepartment || null,
    branchId: user.branchId || null,
  };

  const accessToken = jwt.sign(payload, process.env.ACCESS_TOKEN_SECRET, {
    expiresIn: process.env.ACCESS_TOKEN_EXPIRY || "15m",
  });

  const refreshToken = jwt.sign(
    { id: user.id, userId: user.id },
    process.env.REFRESH_TOKEN_SECRET,
    {
      expiresIn: process.env.REFRESH_TOKEN_EXPIRY || "7d",
    }
  );

  return { accessToken, refreshToken };
};

// Verify incoming access token (used by userAuth.middleware.js & socket.config.js)
export const verifyAccessToken = (token) => {
  return jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
};

// Verify incoming refresh token
export const verifyRefreshToken = (token) => {
  return jwt.verify(token, process.env.REFRESH_TOKEN_SECRET);
};

// Hash refresh token with SHA-256 before storing in PostgreSQL
export const hashToken = (rawToken) => {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
};

// Safely compare incoming refresh token with stored hash
export const verifyTokenHash = (rawToken, storedHash) => {
  if (!rawToken || !storedHash) return false;

  const incomingHash = hashToken(rawToken);
  const incomingBuffer = Buffer.from(incomingHash, "utf8");
  const storedBuffer = Buffer.from(storedHash, "utf8");

  if (incomingBuffer.length !== storedBuffer.length) return false;
  return crypto.timingSafeEqual(incomingBuffer, storedBuffer);
};

// Cookie options (works for localhost dev and cross-site HTTPS production)
export const getCookieOptions = (maxAgeMs) => {
  const isProd = process.env.NODE_ENV === "production";
  const options = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
  };

  if (maxAgeMs) {
    options.maxAge = maxAgeMs;
  }

  return options;
};
