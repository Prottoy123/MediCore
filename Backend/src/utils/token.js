import "dotenv/config";
import jwt from "jsonwebtoken";

const getAccessSecret = () => {
  if (process.env.ACCESS_TOKEN_SECRET) {
    return process.env.ACCESS_TOKEN_SECRET;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("ACCESS_TOKEN_SECRET is required in production");
  }
  return "dev-access-token-secret-change-in-production";
};

const getRefreshSecret = () => {
  if (process.env.REFRESH_TOKEN_SECRET) {
    return process.env.REFRESH_TOKEN_SECRET;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("REFRESH_TOKEN_SECRET is required in production");
  }
  return "dev-refresh-token-secret-change-in-production";
};

/**
 * Signs a short-lived JWT access token.
 *
 * @param {object} payload - Claims to embed in the token.
 * @returns {string} Signed JWT string.
 */
const generateAccessToken = (payload) => {
  return jwt.sign(payload, getAccessSecret(), {
    expiresIn: process.env.ACCESS_TOKEN_EXPIRY || "15m",
  });
};

/**
 * Signs a long-lived JWT refresh token.
 *
 * @param {object} payload - Claims to embed in the token.
 * @returns {string} Signed JWT string.
 */
const generateRefreshToken = (payload) => {
  return jwt.sign(payload, getRefreshSecret(), {
    expiresIn: process.env.REFRESH_TOKEN_EXPIRY || "7d",
  });
};

/**
 * Verifies a JWT access token and returns its decoded payload.
 *
 * @param {string} token - Raw JWT string.
 * @returns {object} Decoded token payload.
 */
const verifyAccessToken = (token) => {
  return jwt.verify(token, getAccessSecret());
};

/**
 * Verifies a JWT refresh token and returns its decoded payload.
 *
 * @param {string} token - Raw JWT string.
 * @returns {object} Decoded token payload.
 */
const verifyRefreshToken = (token) => {
  return jwt.verify(token, getRefreshSecret());
};

/**
 * Builds standard HTTP-only cookie options for auth tokens.
 *
 * @param {number} [maxAge] - Optional cookie lifetime in milliseconds.
 * @returns {object} Express cookie options object.
 */
const getCookieOptions = (maxAge) => {
  const isProduction = process.env.NODE_ENV === "production";
  const options = {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  };

  if (maxAge !== undefined) {
    options.maxAge = maxAge;
  }

  return options;
};

export {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  getCookieOptions,
};
