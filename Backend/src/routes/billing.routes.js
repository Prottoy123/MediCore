import { Router } from "express";
import {
  createInvoice,
  getInvoices,
  getInvoiceById,
  applyInvoiceDiscount,
  recordPayment,
  processRefund,
  getBillingSummary,
} from "../controllers/billing.controller.js";
import { verifyJWT } from "../middlewares/userAuth.middleware.js";
import { restrictTo } from "../middlewares/role.middleware.js";

const router = Router();

// Every billing endpoint requires an authenticated ACTIVE user
router.use(verifyJWT);

// Static financial summary route placed BEFORE parameterized /:invoiceId routes
router.get(
  "/summary",
  restrictTo(["ADMIN", "STAFF"], ["FINANCE", "OPERATIONS"]),
  getBillingSummary
);

// Create counter invoices (Front Desk, Finance, Operations, Admin)
router.post(
  "/invoices",
  restrictTo(["ADMIN", "STAFF"], ["FRONT_DESK", "FINANCE", "OPERATIONS"]),
  createInvoice
);

// View invoices (Patients see only their own; LAB and DOCTOR have no financial ledger access)
router.get(
  "/invoices",
  restrictTo(
    ["ADMIN", "PATIENT", "STAFF"],
    ["FRONT_DESK", "FINANCE", "OPERATIONS"]
  ),
  getInvoices
);

router.get(
  "/invoices/:invoiceId",
  restrictTo(
    ["ADMIN", "PATIENT", "STAFF"],
    ["FRONT_DESK", "FINANCE", "OPERATIONS"]
  ),
  getInvoiceById
);

// Record counter payment (Full or Partial)
router.post(
  "/invoices/:invoiceId/pay",
  restrictTo(["ADMIN", "STAFF"], ["FRONT_DESK", "FINANCE", "OPERATIONS"]),
  recordPayment
);

// Sensitive financial overrides (Discounts & Refunds) restricted strictly to FINANCE, OPERATIONS, ADMIN
router.patch(
  "/invoices/:invoiceId/discount",
  restrictTo(["ADMIN", "STAFF"], ["FINANCE", "OPERATIONS"]),
  applyInvoiceDiscount
);

router.post(
  "/invoices/:invoiceId/refund",
  restrictTo(["ADMIN", "STAFF"], ["FINANCE", "OPERATIONS"]),
  processRefund
);

export default router;
