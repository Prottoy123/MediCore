/**
 * Custom error class for operational API errors.
 * Keeps HTTP status codes and validation details consistent across the app.
 */
class ApiError extends Error {
  /**
   * @param {number} statusCode - HTTP status code (e.g. 400, 401, 404).
   * @param {string} [message="Something went wrong"] - Human-readable error message.
   * @param {Array} [errors=[]] - Optional list of field or validation errors.
   * @param {string} [stack=""] - Optional custom stack trace.
   */
  constructor(
    statusCode,
    message = "Something went wrong",
    errors = [],
    stack = ""
  ) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.data = null;
    this.message = message;
    this.success = false;
    this.errors = errors;
    this.isOperational = true;

    if (stack) {
      this.stack = stack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export { ApiError };
export default ApiError;
