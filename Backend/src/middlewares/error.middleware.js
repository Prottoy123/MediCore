import { Prisma } from "@prisma/client";
import {
  PrismaClientInitializationError,
  PrismaClientKnownRequestError,
  PrismaClientValidationError,
} from "@prisma/client/runtime/library";
import { ZodError } from "zod";
import { ApiError } from "../utils/ApiError.js";

/**
 * Checks whether an error is a Prisma known request error across generated and runtime builds.
 *
 * @param {*} err
 * @returns {boolean}
 */
const isPrismaKnownRequestError = (err) => {
  return (
    (typeof Prisma?.PrismaClientKnownRequestError === "function" &&
      err instanceof Prisma.PrismaClientKnownRequestError) ||
    err instanceof PrismaClientKnownRequestError ||
    err?.name === "PrismaClientKnownRequestError"
  );
};

/**
 * Global Express error-handling middleware.
 * Normalizes ApiError, ZodError, Prisma errors, and unexpected exceptions into JSON.
 */
const errorHandler = (err, _req, res, _next) => {
  const isDevelopment = process.env.NODE_ENV === "development";
  const isTest = process.env.NODE_ENV === "test";

  let statusCode = err?.statusCode || 500;
  let message = err?.message || "Internal server error";
  let errors = Array.isArray(err?.errors) ? err.errors : [];

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors || [];
  } else if (err instanceof ZodError || err?.name === "ZodError") {
    statusCode = 400;
    message = "Validation failed";
    errors = (err.issues || []).map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
  } else if (isPrismaKnownRequestError(err)) {
    switch (err.code) {
      case "P2002": {
        statusCode = 409;
        const targets = Array.isArray(err.meta?.target)
          ? err.meta.target.join(", ")
          : err.meta?.target;
        message = targets
          ? `Conflict: duplicate value for ${targets}`
          : "Conflict: record already exists";
        break;
      }
      case "P2025":
        statusCode = 404;
        message = "Requested record was not found";
        break;
      case "P2024":
      case "P2028":
        statusCode = 503;
        message = "Service unavailable: database is temporarily busy";
        break;
      default:
        statusCode = 400;
        message = "Database request failed";
        break;
    }
  } else if (
    err instanceof PrismaClientValidationError ||
    err?.name === "PrismaClientValidationError"
  ) {
    statusCode = 400;
    message = "Invalid database query parameters";
  } else if (
    err instanceof PrismaClientInitializationError ||
    err?.name === "PrismaClientInitializationError"
  ) {
    statusCode = 503;
    message = "Service unavailable: unable to connect to the database";
  } else if (
    err?.code === "22003" ||
    String(err?.message || "").includes("numeric field overflow")
  ) {
    statusCode = 400;
    message = "Numeric value exceeds allowed precision";
  } else if (err?.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Token has expired";
  } else if (err?.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid authentication token";
  } else if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    statusCode = 400;
    message = "Invalid JSON request body";
  }

  if (statusCode >= 500 && !isDevelopment && !isTest) {
    message = "Internal server error";
  }

  if (statusCode >= 500 && !isTest) {
    console.error(err);
  }

  const responseBody = {
    success: false,
    statusCode,
    message,
    errors,
  };

  if (isDevelopment && err?.stack) {
    responseBody.stack = err.stack;
  }

  return res.status(statusCode).json(responseBody);
};

export { errorHandler };
export default errorHandler;
