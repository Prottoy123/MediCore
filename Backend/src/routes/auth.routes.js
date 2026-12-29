import { Router } from "express";
import {
  registerPatient,
  loginUser,
  refreshAccessToken,
  logoutUser,
  changePassword,
  getCurrentUser,
  updateMyProfile,
} from "../controllers/auth.controller.js";
import { verifyJWT } from "../middlewares/userAuth.middleware.js";
import { createRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();

// Brute-force protection for public auth routes (no Redis needed)
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 25,
  message: "Too many authentication attempts. Please try again after 15 minutes.",
});

// Public routes
router.post("/register", authLimiter, registerPatient);
router.post("/login", authLimiter, loginUser);
router.post("/refresh-token", authLimiter, refreshAccessToken);

// Protected routes (any authenticated ACTIVE user)
router.post("/logout", verifyJWT, logoutUser);
router.patch("/change-password", verifyJWT, changePassword);
router.get("/me", verifyJWT, getCurrentUser);
router.patch("/profile", verifyJWT, updateMyProfile);

export default router;
