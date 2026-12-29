import { rateLimit } from "express-rate-limit";

/**
 * Factory function that creates an express-rate-limit middleware with consistent JSON output.
 *
 * @param {object} [options={}]
 * @param {number} [options.windowMs=900000] - Time window in milliseconds (default: 15 minutes).
 * @param {number} [options.max=100] - Maximum requests allowed per IP in the window.
 * @param {string} [options.message="Too many requests, please try again later."] - Error message on limit exceeded.
 * @returns {Function} Express rate-limit middleware.
 */
const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 100,
  message = "Too many requests, please try again later.",
} = {}) => {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        statusCode: 429,
        message,
        errors: [],
      });
    },
    skip: () =>
  process.env.NODE_ENV === "test" ||
  process.env.DISABLE_RATE_LIMIT === "true",

  });
};

// Reusable default limiters for API and auth routes
const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: "Too many requests from this IP, please try again later.",
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication attempts, please try again later.",
});

export { createRateLimiter, apiLimiter, authLimiter };
export default createRateLimiter;
