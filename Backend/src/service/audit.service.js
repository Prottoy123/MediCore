import prisma from "../config/prisma.config.js";

// Extract clean client IP address from request
export const getClientIp = (req) => {
  const forwarded = req?.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req?.ip || null;
};

// Write an immutable audit log entry (supports Prisma transaction client `tx`)
export const createAuditLog = async (
  dbClient,
  {
    actorId = null,
    actorRole = null,
    branchId = null,
    action,
    entityType,
    entityId,
    beforeData = null,
    afterData = null,
    reason = null,
    ipAddress = null,
  }
) => {
  const client = dbClient || prisma;

  return client.auditLog.create({
    data: {
      actorId,
      actorRole,
      branchId,
      action,
      entityType,
      entityId,
      beforeData,
      afterData,
      reason,
      ipAddress,
    },
  });
};
