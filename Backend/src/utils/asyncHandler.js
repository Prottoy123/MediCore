/**
 * Wraps an async Express route handler and forwards rejected promises to next().
 *
 * @param {Function} requestHandler - Async Express handler (req, res, next).
 * @returns {Function} Express middleware function.
 */
const asyncHandler = (requestHandler) => {
  return (req, res, next) => {
    Promise.resolve(requestHandler(req, res, next)).catch(next);
  };
};

export { asyncHandler };
export default asyncHandler;
