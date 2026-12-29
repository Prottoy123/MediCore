import { Router } from "express";
import {
  createBranch,
  getAllBranches,
  updateBranch,
  createStaff,
  createDoctor,
  getUsers,
  updateUserStatus,
  getBranchAnalytics,
  getAuditLogs,
} from "../controllers/admin.controller.js";
import { verifyJWT } from "../middlewares/userAuth.middleware.js";
import { restrictTo } from "../middlewares/role.middleware.js";

const router = Router();

// Every route in this module requires an authenticated ACTIVE ADMIN
router.use(verifyJWT, restrictTo(["ADMIN"]));

// Branch management
router.post("/branches", createBranch);
router.get("/branches", getAllBranches);
router.patch("/branches/:branchId", updateBranch);

// Internal provisioning (Staff & Doctors)
router.post("/staff", createStaff);
router.post("/doctors", createDoctor);

// User directory & status kill-switch
router.get("/users", getUsers);
router.patch("/users/:userId/status", updateUserStatus);

// Management analytics & immutable audit trail
router.get("/analytics", getBranchAnalytics);
router.get("/audit-logs", getAuditLogs);

export default router;
