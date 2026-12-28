/**
 * Standard wrapper for successful API JSON responses.
 */
class ApiResponse {
  /**
   * @param {number} statusCode - HTTP status code (e.g. 200, 201).
   * @param {*} [data=null] - Response payload.
   * @param {string} [message="Success"] - Short summary message.
   */
  constructor(statusCode, data = null, message = "Success") {
    this.statusCode = statusCode;
    this.data = data;
    this.message = message;
    this.success = statusCode < 400;
  }
}

export { ApiResponse };
export default ApiResponse;
