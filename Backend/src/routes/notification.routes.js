import { Router } from "express";
import {
  getMyNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from "../controllers/notification.controller.js";
import { verifyJWT } from "../middlewares/userAuth.middleware.js";

const router = Router();

// Every notification route requires authentication and is strictly scoped to req.user.id
router.use(verifyJWT);

router.get("/", getMyNotifications);
router.patch("/read-all", markAllNotificationsAsRead); // Placed BEFORE /:notificationId/read
router.patch("/:notificationId/read", markNotificationAsRead);

export default router;
