import { Router } from "express";
import {
  getDiagnosticTests,
  createDiagnosticTest,
  updateDiagnosticTest,
  createDiagnosticOrder,
  getDiagnosticOrders,
  getDiagnosticOrderById,
  updateDiagnosticOrderStatus,
  reviewDiagnosticReport,
  cancelDiagnosticOrder,
} from "../controllers/diagnostic.controller.js";
import { verifyJWT } from "../middlewares/userAuth.middleware.js";
import { restrictTo } from "../middlewares/role.middleware.js";

const router = Router();

// Public catalog discovery (patients can check test prices and sample types)
router.get("/tests", getDiagnosticTests);

// All routes below require an authenticated ACTIVE user
router.use(verifyJWT);

// Admin master catalog management
router.post("/tests", restrictTo(["ADMIN"]), createDiagnosticTest);
router.patch("/tests/:testId", restrictTo(["ADMIN"]), updateDiagnosticTest);

// Create & view diagnostic orders
router.post(
  "/orders",
  restrictTo(["DOCTOR", "ADMIN", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  createDiagnosticOrder
);

router.get("/orders", getDiagnosticOrders);
router.get("/orders/:orderId", getDiagnosticOrderById);

// Lab workflow progression (ORDERED -> SAMPLE_COLLECTED -> IN_LAB -> PENDING_APPROVAL)
router.patch(
  "/orders/:orderId/status",
  restrictTo(["ADMIN", "STAFF"], ["LAB", "OPERATIONS"]),
  updateDiagnosticOrderStatus
);

// Authorized doctor / pathologist review (APPROVE -> PUBLISHED or REJECT -> IN_LAB)
router.patch(
  "/orders/:orderId/review",
  restrictTo(["DOCTOR"]),
  reviewDiagnosticReport
);

// Cancel order before lab processing begins
router.patch(
  "/orders/:orderId/cancel",
  restrictTo(["ADMIN", "DOCTOR", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  cancelDiagnosticOrder
);

export default router;
