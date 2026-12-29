import crypto from "crypto";
import { ApiError } from "../utils/ApiError.js";
import { getIO } from "../config/socket.config.js";

const VALID_RESULT_FLAGS = ["NORMAL", "HIGH", "LOW", "CRITICAL"];

// Strict lab workflow state machine (LAB staff can only reach PENDING_APPROVAL)
export const DIAGNOSTIC_TRANSITIONS = {
  ORDERED: ["SAMPLE_COLLECTED"],
  SAMPLE_COLLECTED: ["IN_LAB"],
  IN_LAB: ["PENDING_APPROVAL"],
  PENDING_APPROVAL: [], // Moved to PUBLISHED or sent back to IN_LAB only via /review
  PUBLISHED: [],
  CANCELLED: [],
};

// Generate collision-safe codes under concurrent requests (e.g., LAB-20261229-A4F19C)
export const generateDiagnosticCode = (prefix) => {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${year}${month}${day}-${randomPart}`;
};

// Safe Socket.io emitter (never breaks HTTP transactions or Jest tests)
export const emitUserEvent = (userId, eventName, payload) => {
  try {
    const io = getIO();
    if (io && userId) {
      io.to(`user:${userId}`).emit(eventName, payload);
    }
  } catch (error) {
    // Ignore socket errors so DB-committed requests still succeed
  }
};

// Validate and normalize structured diagnostic test results array
export const validateResultData = (resultData) => {
  if (!Array.isArray(resultData) || resultData.length === 0) {
    throw new ApiError(
      400,
      "resultData must be a non-empty array of test parameter measurements."
    );
  }

  return resultData.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new ApiError(
        400,
        `resultData item at index ${index} must be an object.`
      );
    }

    const parameter = entry.parameter ? String(entry.parameter).trim() : "";
    const hasValue =
      entry.value !== undefined &&
      entry.value !== null &&
      String(entry.value).trim() !== "";

    if (!parameter || !hasValue) {
      throw new ApiError(
        400,
        `resultData item at index ${index} requires both "parameter" and "value".`
      );
    }

    const flag = entry.flag
      ? String(entry.flag).trim().toUpperCase()
      : "NORMAL";

    if (!VALID_RESULT_FLAGS.includes(flag)) {
      throw new ApiError(
        400,
        `Invalid flag "${flag}" at index ${index}. Allowed: ${VALID_RESULT_FLAGS.join(", ")}.`
      );
    }

    return {
      parameter,
      value: String(entry.value).trim(),
      unit: entry.unit ? String(entry.unit).trim() : "",
      range: entry.range ? String(entry.range).trim() : "",
      flag,
    };
  });
};

// Privacy filter: patients NEVER see draft lab results until status is PUBLISHED
export const sanitizeOrderForViewer = (order, viewerRole) => {
  if (!order) return null;

  if (viewerRole === "PATIENT" && order.status !== "PUBLISHED") {
    return {
      ...order,
      resultData: null,
      labNotes: null,
      clinicalRemarks: null,
    };
  }

  return order;
};
