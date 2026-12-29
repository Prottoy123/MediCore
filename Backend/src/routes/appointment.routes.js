import { Router } from "express";
import {
  getPublicBranches,
  getDoctorsDirectory,
  searchPatients,
  createDoctorSchedule,
  generateSlotsForDate,
  getSlotsByDoctorAndDate,
  bookAppointment,
  cancelAppointment,
  getLiveQueue,
  updateAppointmentStatus,
  triggerEmergencyCascade,
  getMyAppointments,
  getPatientClinicalSummary,
} from "../controllers/appointment.controller.js";
import { verifyJWT } from "../middlewares/userAuth.middleware.js";
import { restrictTo } from "../middlewares/role.middleware.js";
import { createRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();

// Prevent automated slot-booking spam (in-memory, no Redis required)
const bookingLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  message: "Too many booking requests. Please wait a moment and try again.",
});

// Public discovery routes (patients can browse before signing in)
router.get("/branches", getPublicBranches);
router.get("/doctors", getDoctorsDirectory);
router.get("/slots", getSlotsByDoctorAndDate);

// All routes below require an authenticated ACTIVE user
router.use(verifyJWT);

// Schedule & slot generation (static paths placed BEFORE /:appointmentId)
router.post(
  "/schedules",
  restrictTo(["ADMIN", "STAFF"], ["OPERATIONS"]),
  createDoctorSchedule
);
router.post(
  "/slots/generate",
  restrictTo(["ADMIN", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  generateSlotsForDate
);

// Concurrency-safe booking
router.post(
  "/book",
  bookingLimiter,
  restrictTo(["PATIENT", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  bookAppointment
);

// Live queue, personal bookings, emergency cascade & cross-branch patient summary
router.get(
  "/queue",
  restrictTo(
    ["ADMIN", "DOCTOR", "PATIENT", "STAFF"],
    ["FRONT_DESK", "OPERATIONS"]
  ),
  getLiveQueue
);
router.get(
  "/my",
  restrictTo(
    ["ADMIN", "DOCTOR", "PATIENT", "STAFF"],
    ["FRONT_DESK", "OPERATIONS"]
  ),
  getMyAppointments
);

router.post(
  "/emergency-cascade",
  restrictTo(["DOCTOR", "ADMIN", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  triggerEmergencyCascade
);

router.get(
  "/patients/search",
  restrictTo(["ADMIN", "DOCTOR", "STAFF"]),
  searchPatients
);

router.get(
  "/patients/:identifier/clinical-summary",
  restrictTo(["DOCTOR", "ADMIN", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  getPatientClinicalSummary
);

// Parameterized appointment mutations (always placed last)
router.patch(
  "/:appointmentId/cancel",
  restrictTo(["PATIENT", "ADMIN", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  cancelAppointment
);

router.patch(
  "/:appointmentId/status",
  restrictTo(["DOCTOR", "ADMIN", "STAFF"], ["FRONT_DESK", "OPERATIONS"]),
  updateAppointmentStatus
);

export default router;
