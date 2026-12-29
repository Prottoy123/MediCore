import crypto from "crypto";
import bcrypt from "bcryptjs";
import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createAuditLog, getClientIp } from "../service/audit.service.js";
import { sendOnboardingEmail } from "../service/email.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_STAFF_DEPARTMENTS = ["FRONT_DESK", "LAB", "FINANCE", "OPERATIONS"];
const VALID_USER_ROLES = ["ADMIN", "DOCTOR", "STAFF", "PATIENT"];
const VALID_USER_STATUSES = ["ACTIVE", "PENDING", "SUSPENDED"];

// Generate a high-entropy one-time temporary password (e.g., Mc@a9f31c8e)
const generateTemporaryPassword = () => {
  const randomPart = crypto.randomBytes(4).toString("hex");
  return `Mc@${randomPart}`;
};

// Parse pagination safely so negative or huge limits never crash the DB
const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

// Parse optional startDate / endDate range safely
const parseDateRange = (startDate, endDate) => {
  const range = {};

  if (startDate) {
    const start = new Date(startDate);
    if (Number.isNaN(start.getTime())) {
      throw new ApiError(400, "Invalid startDate format.");
    }
    range.gte = start;
  }

  if (endDate) {
    const end = new Date(endDate);
    if (Number.isNaN(end.getTime())) {
      throw new ApiError(400, "Invalid endDate format.");
    }
    // Include the full end day if a date-only string like "2026-12-29" is passed
    if (String(endDate).length <= 10) {
      end.setUTCHours(23, 59, 59, 999);
    }
    range.lte = end;
  }

  if (range.gte && range.lte && range.gte > range.lte) {
    throw new ApiError(400, "startDate cannot be later than endDate.");
  }

  return Object.keys(range).length > 0 ? range : null;
};

export const createBranch = asyncHandler(async (req, res) => {
  // Only HQ Admin (branchId === null) can open a new branch
  if (req.user.branchId) {
    throw new ApiError(403, "Only HQ Admins can create new branches.");
  }

  const { code, name, address, city, phone } = req.body;

  if (!code || !name || !address || !city || !phone) {
    throw new ApiError(
      400,
      "Branch code, name, address, city, and phone are required."
    );
  }

  const normalizedCode = String(code).trim().toUpperCase();
  const normalizedName = String(name).trim();
  const normalizedCity = String(city).trim();
  const normalizedAddress = String(address).trim();
  const normalizedPhone = String(phone).trim();

  if (normalizedCode.length < 3) {
    throw new ApiError(400, "Branch code must be at least 3 characters.");
  }

  const existingBranch = await prisma.branch.findUnique({
    where: { code: normalizedCode },
    select: { id: true },
  });

  if (existingBranch) {
    throw new ApiError(409, `Branch code "${normalizedCode}" already exists.`);
  }

  const branch = await prisma.$transaction(async (tx) => {
    const created = await tx.branch.create({
      data: {
        code: normalizedCode,
        name: normalizedName,
        address: normalizedAddress,
        city: normalizedCity,
        phone: normalizedPhone,
        isActive: true,
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: created.id,
      action: "CREATE_BRANCH",
      entityType: "Branch",
      entityId: created.id,
      afterData: { code: created.code, name: created.name, city: created.city },
      ipAddress: getClientIp(req),
    });

    return created;
  });

  return res
    .status(201)
    .json(new ApiResponse(201, branch, "Branch created successfully."));
});

export const getAllBranches = asyncHandler(async (req, res) => {
  const { city, isActive } = req.query;

  const where = {};

  // Branch-scoped admin can only view their assigned branch
  if (req.user.branchId) {
    where.id = req.user.branchId;
  }

  if (city) {
    where.city = { contains: String(city).trim(), mode: "insensitive" };
  }

  if (isActive !== undefined) {
    where.isActive = String(isActive).toLowerCase() === "true";
  }

  const branches = await prisma.branch.findMany({
    where,
    orderBy: { createdAt: "asc" },
    include: {
      _count: {
        select: {
          users: true,
          appointments: true,
          diagnosticOrders: true,
          invoices: true,
        },
      },
    },
  });

  return res
    .status(200)
    .json(new ApiResponse(200, branches, "Branches fetched successfully."));
});

export const updateBranch = asyncHandler(async (req, res) => {
  const { branchId } = req.params;
  const { name, address, city, phone, isActive } = req.body;

  if (req.user.branchId && req.user.branchId !== branchId) {
    throw new ApiError(403, "You can only update your assigned branch.");
  }

  const existingBranch = await prisma.branch.findUnique({
    where: { id: branchId },
  });

  if (!existingBranch) {
    throw new ApiError(404, "Branch not found.");
  }

  // Allowlisted update object (overwrite-safe)
  const updateData = {};

  if (name !== undefined) {
    const cleanName = String(name).trim();
    if (cleanName.length < 2) {
      throw new ApiError(400, "Branch name must be at least 2 characters.");
    }
    updateData.name = cleanName;
  }

  if (address !== undefined) {
    updateData.address = String(address).trim();
  }

  if (city !== undefined) {
    updateData.city = String(city).trim();
  }

  if (phone !== undefined) {
    updateData.phone = String(phone).trim();
  }

  if (isActive !== undefined) {
    if (typeof isActive !== "boolean") {
      throw new ApiError(400, "isActive must be a boolean value.");
    }
    updateData.isActive = isActive;
  }

  if (Object.keys(updateData).length === 0) {
    throw new ApiError(400, "No valid fields provided to update.");
  }

  const updatedBranch = await prisma.$transaction(async (tx) => {
    const updated = await tx.branch.update({
      where: { id: branchId },
      data: updateData,
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: updated.id,
      action: "UPDATE_BRANCH",
      entityType: "Branch",
      entityId: updated.id,
      beforeData: {
        name: existingBranch.name,
        isActive: existingBranch.isActive,
      },
      afterData: updateData,
      ipAddress: getClientIp(req),
    });

    return updated;
  });

  return res
    .status(200)
    .json(new ApiResponse(200, updatedBranch, "Branch updated successfully."));
});

export const createStaff = asyncHandler(async (req, res) => {
  const { fullName, email, phone, role, staffDepartment, branchId } = req.body;

  if (!fullName || !email || !phone) {
    throw new ApiError(400, "Full name, email, and phone are required.");
  }

  const targetRole = role ? String(role).toUpperCase() : "STAFF";

  if (!["STAFF", "ADMIN"].includes(targetRole)) {
    throw new ApiError(
      400,
      "This endpoint only provisions STAFF or ADMIN accounts."
    );
  }

  // Branch-scoped admin cannot create HQ Admins or staff in another branch
  if (req.user.branchId) {
    if (targetRole === "ADMIN" && !branchId) {
      throw new ApiError(403, "Only HQ Admins can create HQ Admin accounts.");
    }
    if (branchId && branchId !== req.user.branchId) {
      throw new ApiError(
        403,
        "You can only provision staff for your own branch."
      );
    }
  }

  const normalizedName = String(fullName).trim();
  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedPhone = String(phone).trim();

  if (normalizedName.length < 2) {
    throw new ApiError(400, "Full name must be at least 2 characters.");
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw new ApiError(400, "Please provide a valid email address.");
  }

  if (normalizedPhone.length < 10) {
    throw new ApiError(400, "Please provide a valid phone number.");
  }

  // Validate department and branch rules for STAFF
  let normalizedDepartment = null;
  let assignedBranchId = branchId || req.user.branchId || null;

  if (targetRole === "STAFF") {
    if (!staffDepartment) {
      throw new ApiError(400, "staffDepartment is required for STAFF accounts.");
    }

    normalizedDepartment = String(staffDepartment).toUpperCase();
    if (!VALID_STAFF_DEPARTMENTS.includes(normalizedDepartment)) {
      throw new ApiError(
        400,
        `staffDepartment must be one of: ${VALID_STAFF_DEPARTMENTS.join(", ")}.`
      );
    }

    if (!assignedBranchId) {
      throw new ApiError(400, "branchId is required for STAFF accounts.");
    }
  }

  // Verify assigned branch exists and is active
  let assignedBranchName = null;
  if (assignedBranchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: assignedBranchId },
      select: { id: true, name: true, isActive: true },
    });

    if (!branch) {
      throw new ApiError(404, "Selected branch does not exist.");
    }
    if (!branch.isActive) {
      throw new ApiError(400, "Cannot assign staff to an inactive branch.");
    }
    assignedBranchName = branch.name;
  }

  // Prevent duplicate email or phone
  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [{ email: normalizedEmail }, { phone: normalizedPhone }],
    },
    select: { email: true, phone: true },
  });

  if (existingUser) {
    const field =
      existingUser.email === normalizedEmail ? "email" : "phone number";
    throw new ApiError(409, `A user with this ${field} already exists.`);
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 10);

  const createdUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
        passwordHash,
        role: targetRole,
        staffDepartment: normalizedDepartment,
        branchId: assignedBranchId,
        status: "ACTIVE",
        mustChangePassword: true, // Forces password reset on first login
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        staffDepartment: true,
        branchId: true,
        status: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    // Never log the temporary password inside AuditLog
    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: assignedBranchId,
      action: "PROVISION_INTERNAL_USER",
      entityType: "User",
      entityId: user.id,
      afterData: {
        email: user.email,
        role: user.role,
        staffDepartment: user.staffDepartment,
        branchId: user.branchId,
      },
      ipAddress: getClientIp(req),
    });

    return user;
  });

  const emailNotification = await sendOnboardingEmail({
    fullName: createdUser.fullName,
    email: createdUser.email,
    role: createdUser.role,
    staffDepartment: createdUser.staffDepartment,
    branchName: assignedBranchName,
    temporaryPassword,
    requestOrigin: req.get("origin"),
  });

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        user: createdUser,
        temporaryPassword, // One-time display fallback for Admin
        emailNotification,
      },
      emailNotification.sent
        ? `${targetRole} account created and onboarding credentials emailed to ${createdUser.email}.`
        : `${targetRole} account created, but email delivery failed (${emailNotification.error}). Share the temporary password manually.`
    )
  );
});

export const createDoctor = asyncHandler(async (req, res) => {
  const {
    fullName,
    email,
    phone,
    bmdcRegistration,
    specialization,
    qualifications,
    consultationFee,
    slotDurationMin,
    canApproveReports,
  } = req.body;

  if (
    !fullName ||
    !email ||
    !phone ||
    !bmdcRegistration ||
    !specialization ||
    consultationFee === undefined
  ) {
    throw new ApiError(
      400,
      "fullName, email, phone, bmdcRegistration, specialization, and consultationFee are required."
    );
  }

  const normalizedName = String(fullName).trim();
  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedPhone = String(phone).trim();
  const normalizedBmdc = String(bmdcRegistration).trim().toUpperCase();
  const normalizedSpecialization = String(specialization).trim();

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw new ApiError(400, "Please provide a valid email address.");
  }

  if (normalizedPhone.length < 10) {
    throw new ApiError(400, "Please provide a valid phone number.");
  }

  const parsedFee = Number(consultationFee);
  if (
    consultationFee === null ||
    consultationFee === "" ||
    typeof consultationFee === "boolean" ||
    !Number.isFinite(parsedFee) ||
    parsedFee < 0 ||
    parsedFee > 99999999.99
  ) {
    throw new ApiError(
      400,
      "consultationFee must be a finite number between 0 and 99,999,999.99."
    );
  }

  const parsedSlotDuration =
    slotDurationMin !== undefined ? parseInt(slotDurationMin, 10) : 15;
  if (
    Number.isNaN(parsedSlotDuration) ||
    parsedSlotDuration < 5 ||
    parsedSlotDuration > 120
  ) {
    throw new ApiError(
      400,
      "slotDurationMin must be between 5 and 120 minutes."
    );
  }

  let cleanQualifications = [];
  if (qualifications !== undefined) {
    if (!Array.isArray(qualifications)) {
      throw new ApiError(400, "qualifications must be an array of strings.");
    }
    cleanQualifications = qualifications
      .map((item) => String(item).trim())
      .filter(Boolean);
  }

  // Check duplicate email, phone, or BM&DC registration
  const [existingUser, existingBmdc] = await Promise.all([
    prisma.user.findFirst({
      where: {
        OR: [{ email: normalizedEmail }, { phone: normalizedPhone }],
      },
      select: { email: true, phone: true },
    }),
    prisma.doctorProfile.findUnique({
      where: { bmdcRegistration: normalizedBmdc },
      select: { id: true },
    }),
  ]);

  if (existingUser) {
    const field =
      existingUser.email === normalizedEmail ? "email" : "phone number";
    throw new ApiError(409, `A user with this ${field} already exists.`);
  }

  if (existingBmdc) {
    throw new ApiError(
      409,
      `BM&DC registration "${normalizedBmdc}" is already registered.`
    );
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 10);

  const doctorUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
        passwordHash,
        role: "DOCTOR",
        status: "ACTIVE",
        mustChangePassword: true,
        doctorProfile: {
          create: {
            bmdcRegistration: normalizedBmdc,
            specialization: normalizedSpecialization,
            qualifications: cleanQualifications,
            consultationFee: parsedFee,
            slotDurationMin: parsedSlotDuration,
            canApproveReports: Boolean(canApproveReports),
            isVerified: true,
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        mustChangePassword: true,
        createdAt: true,
        doctorProfile: {
          select: {
            id: true,
            bmdcRegistration: true,
            specialization: true,
            qualifications: true,
            consultationFee: true,
            slotDurationMin: true,
            canApproveReports: true,
            isVerified: true,
          },
        },
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: req.user.branchId,
      action: "ONBOARD_DOCTOR",
      entityType: "DoctorProfile",
      entityId: user.doctorProfile.id,
      afterData: {
        userId: user.id,
        fullName: user.fullName,
        bmdcRegistration: normalizedBmdc,
        specialization: normalizedSpecialization,
        canApproveReports: Boolean(canApproveReports),
      },
      ipAddress: getClientIp(req),
    });

    return user;
  });

  const emailNotification = await sendOnboardingEmail({
    fullName: doctorUser.fullName,
    email: doctorUser.email,
    role: "DOCTOR",
    specialization: doctorUser.doctorProfile?.specialization,
    bmdcRegistration: doctorUser.doctorProfile?.bmdcRegistration,
    temporaryPassword,
    requestOrigin: req.get("origin"),
  });

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        doctor: doctorUser,
        temporaryPassword,
        emailNotification,
      },
      emailNotification.sent
        ? `Doctor onboarded and onboarding credentials emailed to ${doctorUser.email}.`
        : `Doctor onboarded, but email delivery failed (${emailNotification.error}). Share the temporary password manually.`
    )
  );
});

export const getUsers = asyncHandler(async (req, res) => {
  const { role, staffDepartment, branchId, status, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const where = {};

  if (role) {
    const normalizedRole = String(role).toUpperCase();
    if (!VALID_USER_ROLES.includes(normalizedRole)) {
      throw new ApiError(400, "Invalid role filter.");
    }
    where.role = normalizedRole;
  }

  if (staffDepartment) {
    const normalizedDept = String(staffDepartment).toUpperCase();
    if (!VALID_STAFF_DEPARTMENTS.includes(normalizedDept)) {
      throw new ApiError(400, "Invalid staffDepartment filter.");
    }
    where.staffDepartment = normalizedDept;
  }

  if (status) {
    const normalizedStatus = String(status).toUpperCase();
    if (!VALID_USER_STATUSES.includes(normalizedStatus)) {
      throw new ApiError(400, "Invalid status filter.");
    }
    where.status = normalizedStatus;
  }

  // Enforce branch scope for branch-level admins
  if (req.user.branchId) {
    where.branchId = req.user.branchId;
  } else if (branchId) {
    where.branchId = String(branchId);
  }

  if (search && String(search).trim().length > 0) {
    const keyword = String(search).trim();
    where.OR = [
      { fullName: { contains: keyword, mode: "insensitive" } },
      { email: { contains: keyword, mode: "insensitive" } },
      { phone: { contains: keyword, mode: "insensitive" } },
    ];
  }

  const [users, totalDocs] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        staffDepartment: true,
        status: true,
        mustChangePassword: true,
        branchId: true,
        createdAt: true,
        branch: {
          select: { id: true, code: true, name: true },
        },
        doctorProfile: {
          select: {
            id: true,
            bmdcRegistration: true,
            specialization: true,
            canApproveReports: true,
            isVerified: true,
          },
        },
        patientProfile: {
          select: {
            id: true,
            patientCode: true,
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records: users,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Users fetched successfully."
    )
  );
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { status, reason } = req.body;

  if (!status) {
    throw new ApiError(400, "status is required.");
  }

  const normalizedStatus = String(status).toUpperCase();
  if (!VALID_USER_STATUSES.includes(normalizedStatus)) {
    throw new ApiError(
      400,
      `status must be one of: ${VALID_USER_STATUSES.join(", ")}.`
    );
  }

  // God-mode protection: Admin cannot suspend or lock themselves out
  if (userId === req.user.id) {
    throw new ApiError(400, "You cannot change your own account status.");
  }

  // Require an audit reason when suspending an account
  if (
    normalizedStatus === "SUSPENDED" &&
    (!reason || String(reason).trim().length < 3)
  ) {
    throw new ApiError(
      400,
      "A clear reason (min 3 characters) is required when suspending a user."
    );
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      branchId: true,
      status: true,
    },
  });

  if (!targetUser) {
    throw new ApiError(404, "User not found.");
  }

  // Branch-scoped admin cannot alter HQ admins or users from other branches
  if (req.user.branchId) {
    if (targetUser.role === "ADMIN" && !targetUser.branchId) {
      throw new ApiError(403, "Branch admins cannot modify HQ Admin accounts.");
    }
    if (targetUser.branchId && targetUser.branchId !== req.user.branchId) {
      throw new ApiError(
        403,
        "You cannot modify users belonging to another branch."
      );
    }
  }

  // Idempotency check: skip unnecessary DB writes if status is unchanged
  if (targetUser.status === normalizedStatus) {
    return res
      .status(200)
      .json(
        new ApiResponse(
          200,
          targetUser,
          `User is already in ${normalizedStatus} status.`
        )
      );
  }

  const updatedUser = await prisma.$transaction(async (tx) => {
    const updatePayload = { status: normalizedStatus };

    // Immediately kill active refresh session when suspending a user
    if (normalizedStatus === "SUSPENDED") {
      updatePayload.refreshTokenHash = null;
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: updatePayload,
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        staffDepartment: true,
        branchId: true,
        status: true,
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: targetUser.branchId || req.user.branchId,
      action: "UPDATE_USER_STATUS",
      entityType: "User",
      entityId: targetUser.id,
      beforeData: { status: targetUser.status },
      afterData: { status: normalizedStatus },
      reason: reason ? String(reason).trim() : null,
      ipAddress: getClientIp(req),
    });

    return updated;
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedUser,
        `User status updated to ${normalizedStatus} successfully.`
      )
    );
});

export const getBranchAnalytics = asyncHandler(async (req, res) => {
  const { branchId, startDate, endDate } = req.query;

  // Enforce branch scope if logged-in admin belongs to a single branch
  const effectiveBranchId = req.user.branchId || (branchId ? String(branchId) : null);
  const dateRange = parseDateRange(startDate, endDate);

  const branchFilter = effectiveBranchId ? { branchId: effectiveBranchId } : {};
  const appointmentWhere = {
    ...branchFilter,
    ...(dateRange ? { appointmentDate: dateRange } : {}),
  };
  const diagnosticWhere = {
    ...branchFilter,
    ...(dateRange ? { createdAt: dateRange } : {}),
  };
  const invoiceWhere = {
    ...branchFilter,
    status: { not: "VOID" },
    ...(dateRange ? { createdAt: dateRange } : {}),
  };

  // Run all heavy aggregation queries in parallel
  const [
    branches,
    appointmentGroups,
    diagnosticGroups,
    invoiceSummary,
    invoiceStatusGroups,
    branchAppointments,
    branchDiagnostics,
    branchRevenue,
    activeDoctors,
    activeStaff,
    totalPatients,
  ] = await Promise.all([
    prisma.branch.findMany({
      where: effectiveBranchId ? { id: effectiveBranchId } : {},
      select: { id: true, code: true, name: true, city: true, isActive: true },
      orderBy: { name: "asc" },
    }),
    prisma.appointment.groupBy({
      by: ["status"],
      where: appointmentWhere,
      _count: { id: true },
    }),
    prisma.diagnosticOrder.groupBy({
      by: ["status"],
      where: diagnosticWhere,
      _count: { id: true },
    }),
    prisma.invoice.aggregate({
      where: invoiceWhere,
      _count: { id: true },
      _sum: {
        netAmount: true,
        paidAmount: true,
        refundedAmount: true,
        dueAmount: true,
        discountAmount: true,
      },
    }),
    prisma.invoice.groupBy({
      by: ["status"],
      where: invoiceWhere,
      _count: { id: true },
    }),
    prisma.appointment.groupBy({
      by: ["branchId"],
      where: appointmentWhere,
      _count: { id: true },
    }),
    prisma.diagnosticOrder.groupBy({
      by: ["branchId"],
      where: diagnosticWhere,
      _count: { id: true },
    }),
    prisma.invoice.groupBy({
      by: ["branchId"],
      where: invoiceWhere,
      _sum: {
        netAmount: true,
        paidAmount: true,
        refundedAmount: true,
        dueAmount: true,
      },
    }),
    prisma.user.count({ where: { role: "DOCTOR", status: "ACTIVE" } }),
    prisma.user.count({
      where: { role: "STAFF", status: "ACTIVE", ...branchFilter },
    }),
    prisma.patientProfile.count(),
  ]);

  // Format appointment status map and rates
  const appointmentsByStatus = {};
  let totalAppointments = 0;
  for (const row of appointmentGroups) {
    appointmentsByStatus[row.status] = row._count.id;
    totalAppointments += row._count.id;
  }

  const completedCount = appointmentsByStatus.COMPLETED || 0;
  const noShowCount = appointmentsByStatus.NO_SHOW || 0;

  // Format diagnostic status map
  const diagnosticsByStatus = {};
  let totalDiagnosticOrders = 0;
  for (const row of diagnosticGroups) {
    diagnosticsByStatus[row.status] = row._count.id;
    totalDiagnosticOrders += row._count.id;
  }

  // Format invoice status map
  const invoicesByStatus = {};
  for (const row of invoiceStatusGroups) {
    invoicesByStatus[row.status] = row._count.id;
  }

  // Build clean per-branch comparison table
  const aptMap = new Map(branchAppointments.map((r) => [r.branchId, r._count.id]));
  const diagMap = new Map(branchDiagnostics.map((r) => [r.branchId, r._count.id]));
  const revMap = new Map(branchRevenue.map((r) => [r.branchId, r._sum]));

  const branchBreakdown = branches.map((branch) => {
    const rev = revMap.get(branch.id);
    const paid = Number(rev?.paidAmount || 0);
    const refunded = Number(rev?.refundedAmount || 0);

    return {
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      city: branch.city,
      isActive: branch.isActive,
      appointmentsCount: aptMap.get(branch.id) || 0,
      diagnosticOrdersCount: diagMap.get(branch.id) || 0,
      billedAmount: Number(rev?.netAmount || 0),
      netCollected: Number((paid - refunded).toFixed(2)),
      dueAmount: Number(rev?.dueAmount || 0),
    };
  });

  const totalPaid = Number(invoiceSummary._sum.paidAmount || 0);
  const totalRefunded = Number(invoiceSummary._sum.refundedAmount || 0);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        scope: {
          branchId: effectiveBranchId || "ALL_BRANCHES",
          startDate: startDate || null,
          endDate: endDate || null,
        },
        overview: {
          totalBranches: branches.length,
          activeDoctors,
          activeStaff,
          totalPatients,
        },
        appointments: {
          total: totalAppointments,
          byStatus: appointmentsByStatus,
          completionRate:
            totalAppointments > 0
              ? Number(((completedCount / totalAppointments) * 100).toFixed(1))
              : 0,
          noShowRate:
            totalAppointments > 0
              ? Number(((noShowCount / totalAppointments) * 100).toFixed(1))
              : 0,
        },
        diagnostics: {
          total: totalDiagnosticOrders,
          byStatus: diagnosticsByStatus,
          pendingApprovalCount: diagnosticsByStatus.PENDING_APPROVAL || 0,
          publishedCount: diagnosticsByStatus.PUBLISHED || 0,
        },
        finance: {
          invoiceCount: invoiceSummary._count.id,
          byStatus: invoicesByStatus,
          totalBilled: Number(invoiceSummary._sum.netAmount || 0),
          totalDiscount: Number(invoiceSummary._sum.discountAmount || 0),
          totalPaid,
          totalRefunded,
          netCollected: Number((totalPaid - totalRefunded).toFixed(2)),
          totalDue: Number(invoiceSummary._sum.dueAmount || 0),
        },
        branchBreakdown,
      },
      "Operations and finance analytics fetched successfully."
    )
  );
});

export const getAuditLogs = asyncHandler(async (req, res) => {
  const {
    branchId,
    actorId,
    actorRole,
    action,
    entityType,
    entityId,
    startDate,
    endDate,
  } = req.query;

  const { page, limit, skip } = parsePagination(req.query);
  const dateRange = parseDateRange(startDate, endDate);

  const where = {};

  // Branch-scoped admin only inspects their own branch's logs
  if (req.user.branchId) {
    where.branchId = req.user.branchId;
  } else if (branchId) {
    where.branchId = String(branchId);
  }

  if (actorId) where.actorId = String(actorId);

  if (actorRole) {
    const normalizedRole = String(actorRole).toUpperCase();
    if (!VALID_USER_ROLES.includes(normalizedRole)) {
      throw new ApiError(400, "Invalid actorRole filter.");
    }
    where.actorRole = normalizedRole;
  }

  if (action) {
    where.action = { contains: String(action).trim(), mode: "insensitive" };
  }

  if (entityType) {
    where.entityType = { equals: String(entityType).trim(), mode: "insensitive" };
  }

  if (entityId) {
    where.entityId = String(entityId).trim();
  }

  if (dateRange) {
    where.createdAt = dateRange;
  }

  const [logs, totalDocs] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            staffDepartment: true,
          },
        },
        branch: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records: logs,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Audit logs fetched successfully."
    )
  );
});
