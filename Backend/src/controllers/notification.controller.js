import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// GET /api/v1/notifications (Current User's Notifications + Unread Count)
export const getMyNotifications = asyncHandler(async (req, res) => {
  const { onlyUnread } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const where = {
    userId: req.user.id,
    ...(String(onlyUnread).toLowerCase() === "true" ? { isRead: false } : {}),
  };

  const [records, totalDocs, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({
      where: { userId: req.user.id, isRead: false },
    }),
  ]);

  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records,
        unreadCount,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Notifications fetched successfully."
    )
  );
});

// PATCH /api/v1/notifications/:notificationId/read (Single Read)
export const markNotificationAsRead = asyncHandler(async (req, res) => {
  const { notificationId } = req.params;

  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
    select: { id: true, userId: true, isRead: true },
  });

  if (!existing) {
    throw new ApiError(404, "Notification not found.");
  }

  // Strict ownership check (IDOR protection)
  if (existing.userId !== req.user.id) {
    throw new ApiError(
      403,
      "Access denied. You can only modify your own notifications."
    );
  }

  if (existing.isRead) {
    return res
      .status(200)
      .json(new ApiResponse(200, existing, "Notification is already marked as read."));
  }

  const updated = await prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
  });

  return res
    .status(200)
    .json(new ApiResponse(200, updated, "Notification marked as read."));
});

// PATCH /api/v1/notifications/read-all (Bulk Read)
export const markAllNotificationsAsRead = asyncHandler(async (req, res) => {
  const result = await prisma.notification.updateMany({
    where: { userId: req.user.id, isRead: false },
    data: { isRead: true },
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { markedCount: result.count },
        `${result.count} notification(s) marked as read.`
      )
    );
});
