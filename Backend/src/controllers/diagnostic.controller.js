import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createAuditLog, getClientIp } from "../service/audit.service.js";
import {
  DIAGNOSTIC_TRANSITIONS,
  generateDiagnosticCode,
  emitUserEvent,
  validateResultData,
  sanitizeOrderForViewer,
} from "../service/diagnostic.service.js";

const VALID_DIAGNOSTIC_STATUSES = [
  "ORDERED",
  "SAMPLE_COLLECTED",
  "IN_LAB",
  "PENDING_APPROVAL",
  "PUBLISHED",
  "CANCELLED",
];

// Parse safe pagination parameters
const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

// Common detailed include shape for lab orders & printable digital reports
const ORDER_DETAILS_INCLUDE = {
  test: {
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      sampleType: true,
      price: true,
      turnaroundHours: true,
      referenceRanges: true,
    },
  },
  branch: {
    select: { id: true, code: true, name: true, city: true, address: true, phone: true },
  },
  patient: {
    select: {
      id: true,
      patientCode: true,
      dateOfBirth: true,
      gender: true,
      bloodGroup: true,
      user: { select: { id: true, fullName: true, phone: true } },
    },
  },
  orderedBy: {
    select: { id: true, fullName: true, role: true },
  },
  processedBy: {
    select: { id: true, fullName: true, role: true },
  },
  approvedBy: {
    select: {
      id: true,
      fullName: true,
      doctorProfile: {
        select: {
          bmdcRegistration: true,
          specialization: true,
          qualifications: true,
        },
      },
    },
  },
  invoiceItem: {
    select: {
      id: true,
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          netAmount: true,
          dueAmount: true,
          status: true,
        },
      },
    },
  },
};

// GET /api/v1/diagnostics/tests (Public / Internal Test Catalog)
export const getDiagnosticTests = asyncHandler(async (req, res) => {
  const { category, search, includeInactive } = req.query;

  const where = {};

  // Only show active tests by default
  if (String(includeInactive).toLowerCase() !== "true") {
    where.isActive = true;
  }

  if (category) {
    where.category = {
      contains: String(category).trim(),
      mode: "insensitive",
    };
  }

  if (search && String(search).trim().length > 0) {
    const keyword = String(search).trim();
    where.OR = [
      { code: { contains: keyword, mode: "insensitive" } },
      { name: { contains: keyword, mode: "insensitive" } },
      { category: { contains: keyword, mode: "insensitive" } },
    ];
  }

  const tests = await prisma.diagnosticTest.findMany({
    where,
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return res
    .status(200)
    .json(new ApiResponse(200, tests, "Diagnostic tests fetched successfully."));
});

// POST /api/v1/diagnostics/tests (ADMIN Only - Add Master Test)
export const createDiagnosticTest = asyncHandler(async (req, res) => {
  const {
    code,
    name,
    category,
    sampleType,
    price,
    turnaroundHours,
    referenceRanges,
  } = req.body;

  if (!code || !name || !category || !sampleType || price === undefined) {
    throw new ApiError(
      400,
      "code, name, category, sampleType, and price are required."
    );
  }

  const normalizedCode = String(code).trim().toUpperCase();
  const parsedPrice = Number(price);

  if (
    price === null ||
    price === "" ||
    typeof price === "boolean" ||
    !Number.isFinite(parsedPrice) ||
    parsedPrice < 0 ||
    parsedPrice > 99999999.99
  ) {
    throw new ApiError(
      400,
      "price must be a finite number between 0 and 99,999,999.99."
    );
  }

  const parsedTurnaround =
    turnaroundHours !== undefined ? parseInt(turnaroundHours, 10) : 24;
  if (Number.isNaN(parsedTurnaround) || parsedTurnaround < 1) {
    throw new ApiError(400, "turnaroundHours must be at least 1 hour.");
  }

  const existing = await prisma.diagnosticTest.findUnique({
    where: { code: normalizedCode },
    select: { id: true },
  });

  if (existing) {
    throw new ApiError(409, `Diagnostic test code "${normalizedCode}" already exists.`);
  }

  const createdTest = await prisma.$transaction(async (tx) => {
    const test = await tx.diagnosticTest.create({
      data: {
        code: normalizedCode,
        name: String(name).trim(),
        category: String(category).trim(),
        sampleType: String(sampleType).trim(),
        price: parsedPrice,
        turnaroundHours: parsedTurnaround,
        referenceRanges: referenceRanges || null,
        isActive: true,
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: req.user.branchId,
      action: "CREATE_DIAGNOSTIC_TEST",
      entityType: "DiagnosticTest",
      entityId: test.id,
      afterData: { code: test.code, name: test.name, price: Number(test.price) },
      ipAddress: getClientIp(req),
    });

    return test;
  });

  return res
    .status(201)
    .json(new ApiResponse(201, createdTest, "Diagnostic test added to catalog."));
});

// PATCH /api/v1/diagnostics/tests/:testId (ADMIN Only - Update Test)
export const updateDiagnosticTest = asyncHandler(async (req, res) => {
  const { testId } = req.params;
  const {
    name,
    category,
    sampleType,
    price,
    turnaroundHours,
    referenceRanges,
    isActive,
  } = req.body;

  const existing = await prisma.diagnosticTest.findUnique({
    where: { id: testId },
  });

  if (!existing) {
    throw new ApiError(404, "Diagnostic test not found.");
  }

  const updateData = {};

  if (name !== undefined) updateData.name = String(name).trim();
  if (category !== undefined) updateData.category = String(category).trim();
  if (sampleType !== undefined) updateData.sampleType = String(sampleType).trim();

  if (price !== undefined) {
    const parsedPrice = Number(price);
    if (
      price === null ||
      price === "" ||
      typeof price === "boolean" ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0 ||
      parsedPrice > 99999999.99
    ) {
      throw new ApiError(
        400,
        "price must be a finite number between 0 and 99,999,999.99."
      );
    }
    updateData.price = parsedPrice;
  }

  if (turnaroundHours !== undefined) {
    const parsedHours = parseInt(turnaroundHours, 10);
    if (Number.isNaN(parsedHours) || parsedHours < 1) {
      throw new ApiError(400, "turnaroundHours must be at least 1 hour.");
    }
    updateData.turnaroundHours = parsedHours;
  }

  if (referenceRanges !== undefined) {
    updateData.referenceRanges = referenceRanges;
  }

  if (isActive !== undefined) {
    if (typeof isActive !== "boolean") {
      throw new ApiError(400, "isActive must be a boolean.");
    }
    updateData.isActive = isActive;
  }

  if (Object.keys(updateData).length === 0) {
    throw new ApiError(400, "No valid fields provided to update.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.diagnosticTest.update({
      where: { id: testId },
      data: updateData,
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: req.user.branchId,
      action: "UPDATE_DIAGNOSTIC_TEST",
      entityType: "DiagnosticTest",
      entityId: testId,
      beforeData: { price: Number(existing.price), isActive: existing.isActive },
      afterData: updateData,
      ipAddress: getClientIp(req),
    });

    return result;
  });

  return res
    .status(200)
    .json(new ApiResponse(200, updated, "Diagnostic test updated successfully."));
});

// POST /api/v1/diagnostics/orders (Create Lab Order + Counter Invoice)
export const createDiagnosticOrder = asyncHandler(async (req, res) => {
  const { patientId, patientCode, testId, branchId, appointmentId, labNotes } =
    req.body;

  if ((!patientId && !patientCode) || !testId) {
    throw new ApiError(
      400,
      "patientId (or patientCode) and testId are required."
    );
  }

  // Staff and branch-scoped admins are locked to their own branch
  if (req.user.branchId && branchId && req.user.branchId !== String(branchId)) {
    throw new ApiError(
      403,
      "You can only create diagnostic orders for your assigned branch."
    );
  }

  const effectiveBranchId = req.user.branchId || branchId;

  if (!effectiveBranchId) {
    throw new ApiError(400, "branchId is required.");
  }

  const [patient, test, branch] = await Promise.all([
    prisma.patientProfile.findFirst({
      where: patientId
        ? { id: String(patientId) }
        : { patientCode: String(patientCode).trim().toUpperCase() },
      select: { id: true, userId: true, patientCode: true },
    }),
    prisma.diagnosticTest.findUnique({
      where: { id: String(testId) },
    }),
    prisma.branch.findUnique({
      where: { id: String(effectiveBranchId) },
      select: { id: true, code: true, name: true, isActive: true },
    }),
  ]);

  if (!patient) throw new ApiError(404, "Patient profile not found.");
  if (!test || !test.isActive) {
    throw new ApiError(404, "Active diagnostic test not found.");
  }
  if (!branch || !branch.isActive) {
    throw new ApiError(404, "Active branch not found.");
  }

  // Verify optional appointment linkage matches patient & branch
  if (appointmentId) {
    const appointment = await prisma.appointment.findUnique({
      where: { id: String(appointmentId) },
      select: { id: true, patientId: true, branchId: true },
    });

    if (!appointment) {
      throw new ApiError(404, "Linked appointment not found.");
    }
    if (appointment.patientId !== patient.id) {
      throw new ApiError(
        400,
        "Linked appointment does not belong to the selected patient."
      );
    }
    if (appointment.branchId !== branch.id) {
      throw new ApiError(
        400,
        "Linked appointment belongs to a different branch."
      );
    }
  }

  const orderCode = generateDiagnosticCode("LAB");
  const invoiceNumber = generateDiagnosticCode("INV");
  const testPrice = Number(test.price);

  const createdResult = await prisma.$transaction(async (tx) => {
    const order = await tx.diagnosticOrder.create({
      data: {
        orderCode,
        patientId: patient.id,
        branchId: branch.id,
        testId: test.id,
        appointmentId: appointmentId ? String(appointmentId) : null,
        orderedById: req.user.id,
        status: "ORDERED",
        labNotes: labNotes ? String(labNotes).trim() : null,
      },
      include: ORDER_DETAILS_INCLUDE,
    });

    // Generate UNPAID counter invoice linked via unique diagnosticOrderId (prevents double billing)
    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        branchId: branch.id,
        patientId: patient.id,
        appointmentId: appointmentId ? String(appointmentId) : null,
        subtotal: testPrice,
        discountAmount: 0,
        netAmount: testPrice,
        paidAmount: 0,
        refundedAmount: 0,
        dueAmount: testPrice,
        status: testPrice === 0 ? "PAID" : "UNPAID",
        createdById: req.user.id,
        items: {
          create: {
            itemType: "DIAGNOSTIC_TEST",
            description: `${test.name} (${test.code})`,
            quantity: 1,
            unitPrice: testPrice,
            totalPrice: testPrice,
            diagnosticOrderId: order.id,
          },
        },
      },
      select: {
        id: true,
        invoiceNumber: true,
        netAmount: true,
        dueAmount: true,
        status: true,
      },
    });

    const notification = await tx.notification.create({
      data: {
        userId: patient.userId,
        title: "Diagnostic Test Ordered",
        message: `${test.name} (${orderCode}) has been ordered at ${branch.name}. Please proceed to sample collection.`,
        type: "SYSTEM",
        metadata: { orderId: order.id, orderCode, testName: test.name },
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: branch.id,
      action: "CREATE_DIAGNOSTIC_ORDER",
      entityType: "DiagnosticOrder",
      entityId: order.id,
      afterData: {
        orderCode,
        testCode: test.code,
        patientCode: patient.patientCode,
        invoiceNumber,
      },
      ipAddress: getClientIp(req),
    });

    return { order, invoice, notification };
  });

  emitUserEvent(patient.userId, "notification", createdResult.notification);

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        order: createdResult.order,
        invoice: createdResult.invoice,
      },
      "Diagnostic order and counter invoice created successfully."
    )
  );
});

// GET /api/v1/diagnostics/orders (Role-Scoped Orders & Reports List)
export const getDiagnosticOrders = asyncHandler(async (req, res) => {
  const { status, branchId, patientId, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const where = {};

  if (status) {
    const normalizedStatus = String(status).trim().toUpperCase();
    if (!VALID_DIAGNOSTIC_STATUSES.includes(normalizedStatus)) {
      throw new ApiError(400, "Invalid diagnostic status filter.");
    }
    where.status = normalizedStatus;
  }

  // Strict role & branch scoping
  if (req.user.role === "PATIENT") {
    const patProfile = await prisma.patientProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true },
    });
    if (!patProfile) throw new ApiError(404, "Patient profile not found.");
    where.patientId = patProfile.id;
  } else if (req.user.role === "STAFF") {
    where.branchId = req.user.branchId;
    if (patientId) where.patientId = String(patientId);
  } else if (req.user.role === "DOCTOR") {
    const docProfile = await prisma.doctorProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true, canApproveReports: true },
    });
    if (!docProfile) throw new ApiError(404, "Doctor profile not found.");

    if (branchId) where.branchId = String(branchId);
    if (patientId) where.patientId = String(patientId);

    // Non-approving doctors only view orders they placed or for their patients
    if (!docProfile.canApproveReports) {
      where.OR = [
        { orderedById: req.user.id },
        { patient: { appointments: { some: { doctorId: docProfile.id } } } },
      ];
    }
  } else {
    // ADMIN (HQ sees all or filtered branch; branch admin sees only own branch)
    if (req.user.branchId) {
      where.branchId = req.user.branchId;
    } else if (branchId) {
      where.branchId = String(branchId);
    }
    if (patientId) where.patientId = String(patientId);
  }

  if (search && String(search).trim().length > 0) {
    const keyword = String(search).trim();
    const searchFilter = [
      { orderCode: { contains: keyword, mode: "insensitive" } },
      { sampleCode: { contains: keyword, mode: "insensitive" } },
      { patient: { patientCode: { contains: keyword, mode: "insensitive" } } },
      {
        patient: {
          user: { fullName: { contains: keyword, mode: "insensitive" } },
        },
      },
      { test: { name: { contains: keyword, mode: "insensitive" } } },
    ];

    if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchFilter }];
      delete where.OR;
    } else {
      where.OR = searchFilter;
    }
  }

  const [orders, totalDocs] = await Promise.all([
    prisma.diagnosticOrder.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: ORDER_DETAILS_INCLUDE,
    }),
    prisma.diagnosticOrder.count({ where }),
  ]);

  // Strip unpublished draft results for PATIENT role
  const safeOrders = orders.map((order) =>
    sanitizeOrderForViewer(order, req.user.role)
  );
  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records: safeOrders,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Diagnostic orders fetched successfully."
    )
  );
});

// GET /api/v1/diagnostics/orders/:orderId (Single Order / Printable Report)

export const getDiagnosticOrderById = asyncHandler(async (req, res) => {
  const { orderId } = req.params;

  const order = await prisma.diagnosticOrder.findUnique({
    where: { id: orderId },
    include: ORDER_DETAILS_INCLUDE,
  });

  if (!order) {
    throw new ApiError(404, "Diagnostic order not found.");
  }

  // Strict IDOR & Branch Isolation checks
  if (req.user.role === "PATIENT") {
    if (order.patient.user.id !== req.user.id) {
      throw new ApiError(
        403,
        "Access denied. You can only view your own diagnostic reports."
      );
    }
  } else if (req.user.role === "STAFF") {
    if (order.branchId !== req.user.branchId) {
      throw new ApiError(
        403,
        "Access denied. This diagnostic order belongs to another branch."
      );
    }
  } else if (req.user.role === "DOCTOR") {
    const docProfile = await prisma.doctorProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true, canApproveReports: true },
    });

    if (!docProfile) throw new ApiError(404, "Doctor profile not found.");

    if (!docProfile.canApproveReports && order.orderedById !== req.user.id) {
      const hasConsultation = await prisma.appointment.findFirst({
        where: { doctorId: docProfile.id, patientId: order.patientId },
        select: { id: true },
      });

      if (!hasConsultation) {
        throw new ApiError(
          403,
          "Access denied. You do not have clinical authorization for this patient's report."
        );
      }
    }
  } else if (req.user.role === "ADMIN" && req.user.branchId) {
    if (order.branchId !== req.user.branchId) {
      throw new ApiError(
        403,
        "Access denied. This diagnostic order belongs to another branch."
      );
    }
  }

  const safeOrder = sanitizeOrderForViewer(order, req.user.role);

  return res
    .status(200)
    .json(
      new ApiResponse(200, safeOrder, "Diagnostic order details fetched successfully.")
    );
});

// PATCH /api/v1/diagnostics/orders/:orderId/status
//    (Lab Sample Pipeline + Optimistic Concurrency Control)
export const updateDiagnosticOrderStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { status, version, resultData, labNotes } = req.body;

  if (!status) {
    throw new ApiError(400, "Target status is required.");
  }

  const nextStatus = String(status).trim().toUpperCase();

  // Hard security rule: nobody can bypass doctor approval via this endpoint
  if (nextStatus === "PUBLISHED") {
    throw new ApiError(
      403,
      "Lab staff cannot publish reports directly. Authorized doctor approval via /review is required."
    );
  }

  if (version === undefined || version === null) {
    throw new ApiError(
      400,
      "Current record version is required for concurrency protection."
    );
  }

  const parsedVersion = parseInt(version, 10);
  if (Number.isNaN(parsedVersion) || parsedVersion < 1) {
    throw new ApiError(400, "version must be a positive integer.");
  }

  const existing = await prisma.diagnosticOrder.findUnique({
    where: { id: orderId },
    include: {
      branch: { select: { code: true } },
      test: { select: { name: true } },
      patient: { select: { userId: true } },
    },
  });

  if (!existing) {
    throw new ApiError(404, "Diagnostic order not found.");
  }

  // Enforce branch scope for STAFF and branch-level ADMIN
  if (req.user.branchId && req.user.branchId !== existing.branchId) {
    throw new ApiError(
      403,
      "You cannot process diagnostic orders belonging to another branch."
    );
  }

  // Enforce strict state machine transitions (prevents skipping sample collection or lab work)
  const allowedNext = DIAGNOSTIC_TRANSITIONS[existing.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new ApiError(
      400,
      `Invalid diagnostic status transition from ${existing.status} to ${nextStatus}.`
    );
  }

  const updateData = {
    status: nextStatus,
    version: { increment: 1 },
  };

  if (labNotes !== undefined) {
    updateData.labNotes = String(labNotes).trim();
  }

  // Stage-specific business rules
  if (nextStatus === "SAMPLE_COLLECTED") {
    updateData.sampleCode =
      existing.sampleCode || generateDiagnosticCode("SMP");
    updateData.sampleCollectedAt = new Date();
  }

  if (nextStatus === "IN_LAB") {
    updateData.processedById = req.user.id;
  }

  if (nextStatus === "PENDING_APPROVAL") {
    // Must submit valid structured test measurements before sending to doctor for approval
    const validatedResults = validateResultData(
      resultData !== undefined ? resultData : existing.resultData
    );
    updateData.resultData = validatedResults;
    updateData.processedById = req.user.id;
    updateData.completedAt = new Date();
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    // Optimistic Concurrency Control: rejects stale concurrent edits with 409 Conflict
    const result = await tx.diagnosticOrder.updateMany({
      where: {
        id: orderId,
        version: parsedVersion,
      },
      data: updateData,
    });

    if (result.count === 0) {
      throw new ApiError(
        409,
        "This diagnostic order was modified by another employee. Please refresh and try again."
      );
    }

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: existing.branchId,
      action: `DIAGNOSTIC_${nextStatus}`,
      entityType: "DiagnosticOrder",
      entityId: existing.id,
      beforeData: { status: existing.status, version: existing.version },
      afterData: {
        status: nextStatus,
        sampleCode: updateData.sampleCode || existing.sampleCode,
        version: parsedVersion + 1,
      },
      ipAddress: getClientIp(req),
    });

    return tx.diagnosticOrder.findUnique({
      where: { id: orderId },
      include: ORDER_DETAILS_INCLUDE,
    });
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedOrder,
        `Diagnostic order moved to ${nextStatus} successfully.`
      )
    );
});

// PATCH /api/v1/diagnostics/orders/:orderId/review
//    (Authorized Doctor / Pathologist Report Approval or Rejection)
export const reviewDiagnosticReport = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { decision, clinicalRemarks, version } = req.body;

  if (!decision) {
    throw new ApiError(400, 'decision ("APPROVE" or "REJECT") is required.');
  }

  const normalizedDecision = String(decision).trim().toUpperCase();
  if (!["APPROVE", "REJECT"].includes(normalizedDecision)) {
    throw new ApiError(400, 'decision must be either "APPROVE" or "REJECT".');
  }

  if (version === undefined || version === null) {
    throw new ApiError(
      400,
      "Current record version is required for concurrency protection."
    );
  }

  const parsedVersion = parseInt(version, 10);
  if (Number.isNaN(parsedVersion) || parsedVersion < 1) {
    throw new ApiError(400, "version must be a positive integer.");
  }

  const cleanRemarks = clinicalRemarks ? String(clinicalRemarks).trim() : "";
  if (normalizedDecision === "REJECT" && cleanRemarks.length < 5) {
    throw new ApiError(
      400,
      "clinicalRemarks (min 5 characters) is required when rejecting a report back to the lab."
    );
  }

  // Verify the logged-in doctor is explicitly authorized to approve reports
  const doctorProfile = await prisma.doctorProfile.findUnique({
    where: { userId: req.user.id },
    select: { id: true, canApproveReports: true, isVerified: true },
  });

  if (!doctorProfile || !doctorProfile.isVerified || !doctorProfile.canApproveReports) {
    throw new ApiError(
      403,
      "Only authorized pathologists or doctors with report-approval privileges can review reports."
    );
  }

  const existing = await prisma.diagnosticOrder.findUnique({
    where: { id: orderId },
    include: {
      test: { select: { name: true } },
      branch: { select: { name: true } },
      patient: { select: { userId: true } },
    },
  });

  if (!existing) {
    throw new ApiError(404, "Diagnostic order not found.");
  }

  if (existing.status !== "PENDING_APPROVAL") {
    throw new ApiError(
      400,
      `Only orders in PENDING_APPROVAL status can be reviewed (current status: ${existing.status}).`
    );
  }

  if (normalizedDecision === "APPROVE" && !existing.resultData) {
    throw new ApiError(
      400,
      "Cannot publish a report without lab measurement results."
    );
  }

  const isApproved = normalizedDecision === "APPROVE";
  const nextStatus = isApproved ? "PUBLISHED" : "IN_LAB";

  const reviewResult = await prisma.$transaction(async (tx) => {
    const updateData = isApproved
      ? {
          status: "PUBLISHED",
          approvedById: req.user.id,
          publishedAt: new Date(),
          clinicalRemarks: cleanRemarks || "Verified and approved.",
          version: { increment: 1 },
        }
      : {
          status: "IN_LAB",
          completedAt: null,
          clinicalRemarks: cleanRemarks,
          version: { increment: 1 },
        };

    // Optimistic Concurrency Control: prevents two pathologists reviewing simultaneously
    const updated = await tx.diagnosticOrder.updateMany({
      where: {
        id: orderId,
        version: parsedVersion,
      },
      data: updateData,
    });

    if (updated.count === 0) {
      throw new ApiError(
        409,
        "This report was already reviewed or modified by another user. Please refresh."
      );
    }

    let notification = null;

    if (isApproved) {
      // Automatically notify patient the instant their report is published
      notification = await tx.notification.create({
        data: {
          userId: existing.patient.userId,
          title: "Lab Report Ready",
          message: `Your ${existing.test.name} report (${existing.orderCode}) from ${existing.branch.name} is approved and ready to view.`,
          type: "REPORT_READY",
          metadata: {
            orderId: existing.id,
            orderCode: existing.orderCode,
            testName: existing.test.name,
          },
        },
      });
    } else if (existing.processedById) {
      // Notify lab technologist why the report was returned for re-check
      notification = await tx.notification.create({
        data: {
          userId: existing.processedById,
          title: "Lab Report Returned for Re-check",
          message: `Order ${existing.orderCode} (${existing.test.name}) was returned by reviewing doctor. Remarks: ${cleanRemarks}`,
          type: "SYSTEM",
          metadata: { orderId: existing.id, orderCode: existing.orderCode },
        },
      });
    }

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: existing.branchId,
      action: isApproved
        ? "APPROVE_AND_PUBLISH_REPORT"
        : "REJECT_REPORT_TO_LAB",
      entityType: "DiagnosticOrder",
      entityId: existing.id,
      beforeData: { status: existing.status, version: existing.version },
      afterData: { status: nextStatus, version: parsedVersion + 1 },
      reason: cleanRemarks || null,
      ipAddress: getClientIp(req),
    });

    const refreshed = await tx.diagnosticOrder.findUnique({
      where: { id: orderId },
      include: ORDER_DETAILS_INCLUDE,
    });

    return { order: refreshed, notification };
  });

  // Push real-time alerts via Socket.io
  if (isApproved) {
    emitUserEvent(existing.patient.userId, "report_published", {
      orderId: existing.id,
      orderCode: existing.orderCode,
      testName: existing.test.name,
    });
    if (reviewResult.notification) {
      emitUserEvent(
        existing.patient.userId,
        "notification",
        reviewResult.notification
      );
    }
  } else if (reviewResult.notification && existing.processedById) {
    emitUserEvent(
      existing.processedById,
      "notification",
      reviewResult.notification
    );
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        reviewResult.order,
        isApproved
          ? "Diagnostic report approved, published, and patient notified."
          : "Diagnostic report returned to lab for re-verification."
      )
    );
});

// PATCH /api/v1/diagnostics/orders/:orderId/cancel
//    (Cancel Before Lab Processing + Auto-Void Unpaid Invoice)
export const cancelDiagnosticOrder = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { reason, version } = req.body;

  const cleanReason = reason ? String(reason).trim() : "";
  if (cleanReason.length < 3) {
    throw new ApiError(
      400,
      "A clear cancellation reason (min 3 characters) is required."
    );
  }

  const existing = await prisma.diagnosticOrder.findUnique({
    where: { id: orderId },
    include: {
      patient: { select: { userId: true } },
      test: { select: { name: true } },
      invoiceItem: {
        include: {
          invoice: {
            include: { items: true },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new ApiError(404, "Diagnostic order not found.");
  }

  if (req.user.branchId && req.user.branchId !== existing.branchId) {
    throw new ApiError(
      403,
      "You cannot cancel diagnostic orders from another branch."
    );
  }

  if (!["ORDERED", "SAMPLE_COLLECTED"].includes(existing.status)) {
    throw new ApiError(
      400,
      `Cannot cancel an order once it is in ${existing.status} stage.`
    );
  }

  const expectedVersion =
    version !== undefined ? parseInt(version, 10) : existing.version;
  if (Number.isNaN(expectedVersion) || expectedVersion < 1) {
    throw new ApiError(400, "Invalid version number.");
  }

  const cancelResult = await prisma.$transaction(async (tx) => {
    const updated = await tx.diagnosticOrder.updateMany({
      where: { id: orderId, version: expectedVersion },
      data: {
        status: "CANCELLED",
        labNotes: `Cancelled: ${cleanReason}`,
        version: { increment: 1 },
      },
    });

    if (updated.count === 0) {
      throw new ApiError(
        409,
        "This diagnostic order was modified by another user. Please refresh."
      );
    }

    // Automatically void single-item unpaid invoice; leave paid invoices for Finance refund workflow
    const linkedInvoice = existing.invoiceItem?.invoice;
    if (
      linkedInvoice &&
      linkedInvoice.status === "UNPAID" &&
      Number(linkedInvoice.paidAmount) === 0 &&
      linkedInvoice.items.length === 1
    ) {
      await tx.invoice.update({
        where: { id: linkedInvoice.id },
        data: { status: "VOID", dueAmount: 0, version: { increment: 1 } },
      });
    }

    const notification = await tx.notification.create({
      data: {
        userId: existing.patient.userId,
        title: "Diagnostic Order Cancelled",
        message: `Your ${existing.test.name} order (${existing.orderCode}) was cancelled. Reason: ${cleanReason}`,
        type: "SYSTEM",
        metadata: { orderId: existing.id, orderCode: existing.orderCode },
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: existing.branchId,
      action: "CANCEL_DIAGNOSTIC_ORDER",
      entityType: "DiagnosticOrder",
      entityId: existing.id,
      beforeData: { status: existing.status, version: existing.version },
      afterData: { status: "CANCELLED", version: expectedVersion + 1 },
      reason: cleanReason,
      ipAddress: getClientIp(req),
    });

    const refreshed = await tx.diagnosticOrder.findUnique({
      where: { id: orderId },
      include: ORDER_DETAILS_INCLUDE,
    });

    return { order: refreshed, notification };
  });

  emitUserEvent(existing.patient.userId, "notification", cancelResult.notification);

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        cancelResult.order,
        "Diagnostic order cancelled successfully."
      )
    );
});
