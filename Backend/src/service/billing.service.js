import crypto from "crypto";
import { ApiError } from "../utils/ApiError.js";
import { getIO } from "../config/socket.config.js";

export const VALID_INVOICE_STATUSES = [
  "UNPAID",
  "PARTIALLY_PAID",
  "PAID",
  "REFUNDED",
  "VOID",
];

export const VALID_ITEM_TYPES = ["CONSULTATION", "DIAGNOSTIC_TEST", "OTHER"];
export const COUNTER_PAYMENT_CHANNELS = ["CASH", "CARD_POS", "MFS_COUNTER"];
export const MAX_MONEY_AMOUNT = 99999999.99; // Matches PostgreSQL @db.Decimal(10, 2)

// Prevent JavaScript floating-point drift (e.g., 0.1 + 0.2 !== 0.3)
export const roundMoney = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

// Reject null, empty strings, booleans, objects/arrays, NaN, Infinity, or DECIMAL(10,2) overflows
const parseStrictMoneyNumber = (value, fieldName = "amount") => {
  if (
    value === null ||
    value === undefined ||
    typeof value === "boolean" ||
    typeof value === "object" ||
    (typeof value === "string" && value.trim() === "")
  ) {
    throw new ApiError(400, `${fieldName} must be a valid number.`);
  }

  const rawNum = Number(value);
  if (!Number.isFinite(rawNum)) {
    throw new ApiError(400, `${fieldName} must be a finite number.`);
  }

  const parsed = roundMoney(rawNum);
  if (parsed > MAX_MONEY_AMOUNT) {
    throw new ApiError(
      400,
      `${fieldName} cannot exceed ${MAX_MONEY_AMOUNT.toLocaleString("en-US")}.`
    );
  }
  return parsed;
};

// Parse and validate positive monetary amounts
export const parsePositiveAmount = (value, fieldName = "amount") => {
  const parsed = parseStrictMoneyNumber(value, fieldName);
  if (parsed <= 0) {
    throw new ApiError(400, `${fieldName} must be a positive number greater than 0.`);
  }
  return parsed;
};

// Parse and validate non-negative monetary amounts (e.g., discount = 0)
export const parseNonNegativeAmount = (value, fieldName = "amount") => {
  const parsed = parseStrictMoneyNumber(value, fieldName);
  if (parsed < 0) {
    throw new ApiError(400, `${fieldName} must be a non-negative number.`);
  }
  return parsed;
};

// Generate collision-safe invoice and transaction codes under concurrency
export const generateBillingCode = (prefix) => {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${year}${month}${day}-${randomPart}`;
};

// Validate counter payment channel (keeps ONLINE_GATEWAY reserved for future webhooks)
export const validatePaymentChannel = (channelInput) => {
  const channel = channelInput
    ? String(channelInput).trim().toUpperCase()
    : "CASH";

  if (channel === "ONLINE_GATEWAY") {
    throw new ApiError(
      400,
      "ONLINE_GATEWAY is reserved for future automated payment gateway webhooks. Use CASH, CARD_POS, or MFS_COUNTER for counter transactions."
    );
  }

  if (!COUNTER_PAYMENT_CHANNELS.includes(channel)) {
    throw new ApiError(
      400,
      `Invalid payment channel. Allowed counter channels: ${COUNTER_PAYMENT_CHANNELS.join(", ")}.`
    );
  }

  return channel;
};

// Derive consistent dueAmount and InvoiceStatus after any financial mutation
export const computeInvoiceBalance = ({
  netAmount,
  paidAmount,
  refundedAmount,
}) => {
  const net = roundMoney(netAmount);
  const paid = roundMoney(paidAmount);
  const refunded = roundMoney(refundedAmount);
  const netCollected = roundMoney(paid - refunded);

  // Full refund closes the invoice cleanly without re-creating a due balance
  if (paid > 0 && netCollected <= 0) {
    return {
      dueAmount: 0,
      status: "REFUNDED",
    };
  }

  const dueAmount = Math.max(0, roundMoney(net - netCollected));

  if (dueAmount === 0) {
    return { dueAmount: 0, status: "PAID" };
  }

  if (netCollected > 0) {
    return { dueAmount, status: "PARTIALLY_PAID" };
  }

  return { dueAmount, status: "UNPAID" };
};

// Safe Socket.io helper for billing notifications
export const emitBillingNotification = (userId, payload) => {
  try {
    const io = getIO();
    if (io && userId) {
      io.to(`user:${userId}`).emit("notification", payload);
    }
  } catch (error) {
    // Never disrupt a committed financial transaction if Socket.io is offline
  }
};
