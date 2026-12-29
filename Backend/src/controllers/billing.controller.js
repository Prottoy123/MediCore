import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createAuditLog, getClientIp } from "../service/audit.service.js";
import {
  VALID_INVOICE_STATUSES,
  VALID_ITEM_TYPES,
  MAX_MONEY_AMOUNT,
  roundMoney,
  parsePositiveAmount,
  parseNonNegativeAmount,
  generateBillingCode,
  validatePaymentChannel,
  computeInvoiceBalance,
  emitBillingNotification,
} from "../service/billing.service.js";

// Parse safe pagination parameters
const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

// Common include shape for invoices and ledger details
const INVOICE_DETAILS_INCLUDE = {
  branch: {
    select: { id: true, code: true, name: true, city: true, phone: true },
  },
  patient: {
    select: {
      id: true,
      patientCode: true,
      user: { select: { id: true, fullName: true, phone: true } },
    },
  },
  appointment: {
    select: {
      id: true,
      appointmentCode: true,
      appointmentDate: true,
      serialNumber: true,
    },
  },
  createdBy: {
    select: { id: true, fullName: true, role: true, staffDepartment: true },
  },
  items: {
    orderBy: { id: "asc" },
    include: {
      diagnosticOrder: {
        select: { id: true, orderCode: true, status: true },
      },
    },
  },
  transactions: {
    orderBy: { createdAt: "desc" },
    include: {
      recordedBy: {
        select: { id: true, fullName: true, role: true, staffDepartment: true },
      },
    },
  },
};

// POST /api/v1/billing/invoices (Create Counter Invoice)
export const createInvoice = asyncHandler(async (req, res) => {
  const {
    patientId,
    patientCode,
    branchId,
    appointmentId,
    items,
    discountAmount = 0,
    discountReason,
  } = req.body;

  if ((!patientId && !patientCode) || !Array.isArray(items) || items.length === 0) {
    throw new ApiError(
      400,
      "patientId (or patientCode) and a non-empty items array are required."
    );
  }

  // Staff and branch-scoped admins are locked to their assigned branch
  if (req.user.branchId && branchId && req.user.branchId !== String(branchId)) {
    throw new ApiError(
      403,
      "You can only create invoices for your assigned branch."
    );
  }

  const effectiveBranchId = req.user.branchId || branchId;

  if (!effectiveBranchId) {
    throw new ApiError(400, "branchId is required.");
  }

  const [patient, branch] = await Promise.all([
    prisma.patientProfile.findFirst({
      where: patientId
        ? { id: String(patientId) }
        : { patientCode: String(patientCode).trim().toUpperCase() },
      select: { id: true, userId: true, patientCode: true },
    }),
    prisma.branch.findUnique({
      where: { id: String(effectiveBranchId) },
      select: { id: true, name: true, isActive: true },
    }),
  ]);

  if (!patient) throw new ApiError(404, "Patient profile not found.");
  if (!branch || !branch.isActive) {
    throw new ApiError(404, "Active branch not found.");
  }

  if (appointmentId) {
    const apt = await prisma.appointment.findUnique({
      where: { id: String(appointmentId) },
      select: { id: true, patientId: true, branchId: true },
    });
    if (!apt) throw new ApiError(404, "Linked appointment not found.");
    if (apt.patientId !== patient.id || apt.branchId !== branch.id) {
      throw new ApiError(
        400,
        "Linked appointment does not match the patient or branch."
      );
    }
  }

  // Validate line items and prevent duplicate diagnosticOrderId billing
  const seenDiagnosticOrderIds = new Set();
  const normalizedItems = [];
  let subtotal = 0;

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    const itemType = raw?.itemType
      ? String(raw.itemType).trim().toUpperCase()
      : "OTHER";

    if (!VALID_ITEM_TYPES.includes(itemType)) {
      throw new ApiError(
        400,
        `Invalid itemType at index ${i}. Allowed: ${VALID_ITEM_TYPES.join(", ")}.`
      );
    }

    const description = raw?.description ? String(raw.description).trim() : "";
    if (description.length < 2) {
      throw new ApiError(400, `Item description is required at index ${i}.`);
    }

    const quantity = raw?.quantity !== undefined ? parseInt(raw.quantity, 10) : 1;
    if (Number.isNaN(quantity) || quantity < 1 || quantity > 100) {
      throw new ApiError(400, `Item quantity at index ${i} must be between 1 and 100.`);
    }

    const unitPrice = parseNonNegativeAmount(raw?.unitPrice, `items[${i}].unitPrice`);
    const totalPrice = roundMoney(unitPrice * quantity);

    let diagnosticOrderId = null;
    if (raw?.diagnosticOrderId) {
      diagnosticOrderId = String(raw.diagnosticOrderId).trim();
      if (seenDiagnosticOrderIds.has(diagnosticOrderId)) {
        throw new ApiError(
          400,
          `Duplicate diagnosticOrderId "${diagnosticOrderId}" in invoice items.`
        );
      }
      seenDiagnosticOrderIds.add(diagnosticOrderId);
    }

    subtotal = roundMoney(subtotal + totalPrice);
    if (subtotal > MAX_MONEY_AMOUNT) {
      throw new ApiError(
        400,
        `Invoice subtotal cannot exceed ${MAX_MONEY_AMOUNT.toLocaleString("en-US")}.`
      );
    }
    normalizedItems.push({
      itemType,
      description,
      quantity,
      unitPrice,
      totalPrice,
      diagnosticOrderId,
    });
  }

  // Verify any linked diagnostic orders exist, belong to this patient/branch, and are not already billed
  if (seenDiagnosticOrderIds.size > 0) {
    const orderIds = Array.from(seenDiagnosticOrderIds);
    const orders = await prisma.diagnosticOrder.findMany({
      where: { id: { in: orderIds } },
      include: { invoiceItem: { select: { id: true } } },
    });

    if (orders.length !== orderIds.length) {
      throw new ApiError(404, "One or more linked diagnostic orders were not found.");
    }

    for (const order of orders) {
      if (order.patientId !== patient.id || order.branchId !== branch.id) {
        throw new ApiError(
          400,
          `Diagnostic order ${order.orderCode} does not match the selected patient or branch.`
        );
      }
      if (order.invoiceItem) {
        throw new ApiError(
          409,
          `Diagnostic order ${order.orderCode} has already been billed.`
        );
      }
    }
  }

  // Validate discount
  const parsedDiscount = parseNonNegativeAmount(discountAmount, "discountAmount");
  if (parsedDiscount > subtotal) {
    throw new ApiError(400, "Discount amount cannot exceed invoice subtotal.");
  }

  const cleanDiscountReason = discountReason
    ? String(discountReason).trim()
    : null;
  if (parsedDiscount > 0 && (!cleanDiscountReason || cleanDiscountReason.length < 3)) {
    throw new ApiError(
      400,
      "A clear discountReason (min 3 characters) is required when applying a discount."
    );
  }

  const netAmount = roundMoney(subtotal - parsedDiscount);
  const { dueAmount, status } = computeInvoiceBalance({
    netAmount,
    paidAmount: 0,
    refundedAmount: 0,
  });

  const invoiceNumber = generateBillingCode("INV");

  const createdInvoice = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        branchId: branch.id,
        patientId: patient.id,
        appointmentId: appointmentId ? String(appointmentId) : null,
        subtotal,
        discountAmount: parsedDiscount,
        discountReason: parsedDiscount > 0 ? cleanDiscountReason : null,
        netAmount,
        paidAmount: 0,
        refundedAmount: 0,
        dueAmount,
        status,
        createdById: req.user.id,
        items: {
          create: normalizedItems,
        },
      },
      include: INVOICE_DETAILS_INCLUDE,
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: branch.id,
      action: "CREATE_INVOICE",
      entityType: "Invoice",
      entityId: invoice.id,
      afterData: {
        invoiceNumber,
        subtotal,
        discountAmount: parsedDiscount,
        netAmount,
        status,
      },
      reason: cleanDiscountReason,
      ipAddress: getClientIp(req),
    });

    return invoice;
  });

  return res
    .status(201)
    .json(new ApiResponse(201, createdInvoice, "Invoice created successfully."));
});

// GET /api/v1/billing/invoices (Role & Branch-Scoped List)
export const getInvoices = asyncHandler(async (req, res) => {
  const { status, branchId, patientId, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const where = {};

  if (status) {
    const normalizedStatus = String(status).trim().toUpperCase();
    if (!VALID_INVOICE_STATUSES.includes(normalizedStatus)) {
      throw new ApiError(400, "Invalid invoice status filter.");
    }
    where.status = normalizedStatus;
  }

  // Strict scoping by role and branch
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
  } else {
    // ADMIN
    if (req.user.branchId) {
      where.branchId = req.user.branchId;
    } else if (branchId) {
      where.branchId = String(branchId);
    }
    if (patientId) where.patientId = String(patientId);
  }

  if (search && String(search).trim().length > 0) {
    const keyword = String(search).trim();
    where.OR = [
      { invoiceNumber: { contains: keyword, mode: "insensitive" } },
      { patient: { patientCode: { contains: keyword, mode: "insensitive" } } },
      {
        patient: {
          user: { fullName: { contains: keyword, mode: "insensitive" } },
        },
      },
    ];
  }

  const [invoices, totalDocs] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: INVOICE_DETAILS_INCLUDE,
    }),
    prisma.invoice.count({ where }),
  ]);

  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records: invoices,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Invoices fetched successfully."
    )
  );
});

// GET /api/v1/billing/invoices/:invoiceId (Single Invoice + Ledger)
export const getInvoiceById = asyncHandler(async (req, res) => {
  const { invoiceId } = req.params;

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: INVOICE_DETAILS_INCLUDE,
  });

  if (!invoice) {
    throw new ApiError(404, "Invoice not found.");
  }

  // IDOR & Branch Isolation checks
  if (req.user.role === "PATIENT" && invoice.patient.user.id !== req.user.id) {
    throw new ApiError(403, "Access denied. You can only view your own invoices.");
  }

  if (req.user.branchId && invoice.branchId !== req.user.branchId) {
    throw new ApiError(
      403,
      "Access denied. This invoice belongs to another branch."
    );
  }

  return res
    .status(200)
    .json(new ApiResponse(200, invoice, "Invoice details fetched successfully."));
});

// PATCH /api/v1/billing/invoices/:invoiceId/discount
//    (Row-Locked + Optimistic Concurrency Discount Application)
export const applyInvoiceDiscount = asyncHandler(async (req, res) => {
  const { invoiceId } = req.params;
  const { discountAmount, reason, version } = req.body;

  if (discountAmount === undefined) {
    throw new ApiError(400, "discountAmount is required.");
  }

  const parsedDiscount = parseNonNegativeAmount(discountAmount, "discountAmount");
  const cleanReason = reason ? String(reason).trim() : "";

  if (parsedDiscount > 0 && cleanReason.length < 3) {
    throw new ApiError(
      400,
      "A clear reason (min 3 characters) is required when applying a discount."
    );
  }

  if (version === undefined || version === null) {
    throw new ApiError(
      400,
      "Current invoice version is required for concurrency protection."
    );
  }

  const parsedVersion = parseInt(version, 10);
  if (Number.isNaN(parsedVersion) || parsedVersion < 1) {
    throw new ApiError(400, "version must be a positive integer.");
  }

  const updatedInvoice = await prisma.$transaction(
    async (tx) => {
      // Lock the exact invoice row so no simultaneous payment/refund races with discount math
      const lockedRows = await tx.$queryRaw`
        SELECT id, "branchId", subtotal, "discountAmount", "netAmount", "paidAmount", "refundedAmount", status, version
        FROM "Invoice"
        WHERE id = ${invoiceId}
        FOR UPDATE
      `;

      if (!lockedRows || lockedRows.length === 0) {
        throw new ApiError(404, "Invoice not found.");
      }

      const inv = lockedRows[0];

      if (req.user.branchId && inv.branchId !== req.user.branchId) {
        throw new ApiError(
          403,
          "You cannot apply discounts to invoices from another branch."
        );
      }

      if (Number(inv.version) !== parsedVersion) {
        throw new ApiError(
          409,
          "This invoice was modified by another employee. Please refresh and try again."
        );
      }

      if (["PAID", "VOID", "REFUNDED"].includes(inv.status)) {
        throw new ApiError(
          400,
          `Cannot apply a discount to a ${inv.status} invoice.`
        );
      }

      const subtotal = roundMoney(inv.subtotal);
      const paidAmount = roundMoney(inv.paidAmount);
      const refundedAmount = roundMoney(inv.refundedAmount);
      const netCollected = roundMoney(paidAmount - refundedAmount);

      if (parsedDiscount > subtotal) {
        throw new ApiError(400, "Discount amount cannot exceed invoice subtotal.");
      }

      const newNetAmount = roundMoney(subtotal - parsedDiscount);
      if (newNetAmount < netCollected) {
        throw new ApiError(
          400,
          `Discount reduces net payable (${newNetAmount}) below already collected amount (${netCollected}). Process a refund instead.`
        );
      }

      const { dueAmount, status } = computeInvoiceBalance({
        netAmount: newNetAmount,
        paidAmount,
        refundedAmount,
      });

      const updated = await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          discountAmount: parsedDiscount,
          discountReason: parsedDiscount > 0 ? cleanReason : null,
          netAmount: newNetAmount,
          dueAmount,
          status,
          version: { increment: 1 },
        },
        include: INVOICE_DETAILS_INCLUDE,
      });

      await createAuditLog(tx, {
        actorId: req.user.id,
        actorRole: req.user.role,
        branchId: inv.branchId,
        action: "APPLY_INVOICE_DISCOUNT",
        entityType: "Invoice",
        entityId: invoiceId,
        beforeData: {
          discountAmount: roundMoney(inv.discountAmount),
          netAmount: roundMoney(inv.netAmount),
          status: inv.status,
          version: Number(inv.version),
        },
        afterData: {
          discountAmount: parsedDiscount,
          netAmount: newNetAmount,
          dueAmount,
          status,
          version: parsedVersion + 1,
        },
        reason: cleanReason || "Discount cleared",
        ipAddress: getClientIp(req),
      });

      return updated;
    },
    { maxWait: 10000, timeout: 15000 }
  );

  return res
    .status(200)
    .json(
      new ApiResponse(200, updatedInvoice, "Invoice discount updated successfully.")
    );
});

// POST /api/v1/billing/invoices/:invoiceId/pay
//    (Atomic Full / Partial Counter Payment — Overpayment Safe)

export const recordPayment = asyncHandler(async (req, res) => {
  const { invoiceId } = req.params;
  const { amount, channel, note, version, idempotencyKey } = req.body;

  const paymentAmount = parsePositiveAmount(amount, "amount");
  const validChannel = validatePaymentChannel(channel);
  const cleanNote = note ? String(note).trim() : null;
  const cleanIdempotencyKey = idempotencyKey
    ? String(idempotencyKey).trim()
    : null;

  let parsedVersion = null;
  if (version !== undefined && version !== null) {
    parsedVersion = parseInt(version, 10);
    if (Number.isNaN(parsedVersion) || parsedVersion < 1) {
      throw new ApiError(400, "version must be a positive integer.");
    }
  }

  // Optional idempotency guard: prevent accidental double-click duplicate charges
  if (cleanIdempotencyKey) {
    const existingTxn = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey: cleanIdempotencyKey },
      include: {
        invoice: { include: INVOICE_DETAILS_INCLUDE },
      },
    });

    if (existingTxn) {
      if (existingTxn.invoiceId !== invoiceId) {
        throw new ApiError(
          409,
          "This idempotencyKey was already used on a different invoice."
        );
      }

      return res.status(200).json(
        new ApiResponse(
          200,
          {
            transaction: existingTxn,
            invoice: existingTxn.invoice,
            idempotentReplay: true,
          },
          "Payment already recorded for this idempotency key."
        )
      );
    }
  }

  const paymentResult = await prisma.$transaction(
    async (tx) => {
      // Lock the invoice row in PostgreSQL to eliminate concurrent double-payment races
      const lockedRows = await tx.$queryRaw`
        SELECT id, "invoiceNumber", "branchId", "patientId", "netAmount", "paidAmount", "refundedAmount", "dueAmount", status, version
        FROM "Invoice"
        WHERE id = ${invoiceId}
        FOR UPDATE
      `;

      if (!lockedRows || lockedRows.length === 0) {
        throw new ApiError(404, "Invoice not found.");
      }

      const inv = lockedRows[0];

      if (req.user.branchId && inv.branchId !== req.user.branchId) {
        throw new ApiError(
          403,
          "You cannot record payments for invoices belonging to another branch."
        );
      }

      // Serialized in-lock idempotency check prevents P2002 failures during concurrent double-clicks
      if (cleanIdempotencyKey) {
        const lockedExistingTxn = await tx.paymentTransaction.findUnique({
          where: { idempotencyKey: cleanIdempotencyKey },
          include: {
            invoice: { include: INVOICE_DETAILS_INCLUDE },
          },
        });

        if (lockedExistingTxn) {
          if (lockedExistingTxn.invoiceId !== invoiceId) {
            throw new ApiError(
              409,
              "This idempotencyKey was already used on a different invoice."
            );
          }

          return {
            transaction: lockedExistingTxn,
            invoice: lockedExistingTxn.invoice,
            notification: null,
            idempotentReplay: true,
          };
        }
      }

      if (parsedVersion !== null && Number(inv.version) !== parsedVersion) {
        throw new ApiError(
          409,
          "This invoice was updated by another cashier. Please refresh before collecting payment."
        );
      }

      if (["PAID", "VOID", "REFUNDED"].includes(inv.status)) {
        throw new ApiError(
          400,
          `Cannot collect payment on an invoice with status ${inv.status}.`
        );
      }

      const currentDue = roundMoney(inv.dueAmount);
      if (paymentAmount > currentDue) {
        throw new ApiError(
          400,
          `Overpayment blocked. Payment amount (${paymentAmount}) exceeds outstanding due balance (${currentDue}).`
        );
      }

      const newPaidAmount = roundMoney(Number(inv.paidAmount) + paymentAmount);
      const { dueAmount: newDueAmount, status: newStatus } =
        computeInvoiceBalance({
          netAmount: inv.netAmount,
          paidAmount: newPaidAmount,
          refundedAmount: inv.refundedAmount,
        });

      const transactionCode = generateBillingCode("TXN");

      const transaction = await tx.paymentTransaction.create({
        data: {
          transactionCode,
          invoiceId: inv.id,
          branchId: inv.branchId,
          type: "PAYMENT",
          channel: validChannel,
          amount: paymentAmount,
          status: "COMPLETED",
          note: cleanNote,
          recordedById: req.user.id,
          idempotencyKey: cleanIdempotencyKey,
        },
      });

      const updatedInvoice = await tx.invoice.update({
        where: { id: inv.id },
        data: {
          paidAmount: newPaidAmount,
          dueAmount: newDueAmount,
          status: newStatus,
          version: { increment: 1 },
        },
        include: INVOICE_DETAILS_INCLUDE,
      });

      const notification = await tx.notification.create({
        data: {
          userId: updatedInvoice.patient.user.id,
          title: "Payment Receipt Recorded",
          message: `Payment of BDT ${paymentAmount} (${validChannel}) received for invoice ${inv.invoiceNumber}. Remaining due: BDT ${newDueAmount}.`,
          type: "BILLING",
          metadata: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            transactionCode,
            amount: paymentAmount,
            dueAmount: newDueAmount,
          },
        },
      });

      await createAuditLog(tx, {
        actorId: req.user.id,
        actorRole: req.user.role,
        branchId: inv.branchId,
        action: "RECORD_COUNTER_PAYMENT",
        entityType: "Invoice",
        entityId: inv.id,
        beforeData: {
          paidAmount: roundMoney(inv.paidAmount),
          dueAmount: currentDue,
          status: inv.status,
        },
        afterData: {
          transactionCode,
          channel: validChannel,
          amount: paymentAmount,
          paidAmount: newPaidAmount,
          dueAmount: newDueAmount,
          status: newStatus,
        },
        reason: cleanNote,
        ipAddress: getClientIp(req),
      });

      return {
        transaction,
        invoice: updatedInvoice,
        notification,
        idempotentReplay: false,
      };
    },
    { maxWait: 10000, timeout: 15000 }
  );

  if (paymentResult.idempotentReplay) {
    return res.status(200).json(
      new ApiResponse(
        200,
        {
          transaction: paymentResult.transaction,
          invoice: paymentResult.invoice,
          idempotentReplay: true,
        },
        "Payment already recorded for this idempotency key."
      )
    );
  }

  emitBillingNotification(
    paymentResult.invoice.patient.user.id,
    paymentResult.notification
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        transaction: paymentResult.transaction,
        invoice: paymentResult.invoice,
      },
      "Payment recorded successfully."
    )
  );
});

//POST /api/v1/billing/invoices/:invoiceId/refund
//    (Atomic Refund — Finance/Operations/Admin Only, Over-Refund Safe)

export const processRefund = asyncHandler(async (req, res) => {
  const { invoiceId } = req.params;
  const { amount, channel, reason, note, version } = req.body;

  const refundAmount = parsePositiveAmount(amount, "amount");
  const validChannel = validatePaymentChannel(channel);
  const refundReason = String(reason || note || "").trim();

  if (refundReason.length < 5) {
    throw new ApiError(
      400,
      "A clear refund reason (min 5 characters) is required for financial accountability."
    );
  }

  let parsedVersion = null;
  if (version !== undefined && version !== null) {
    parsedVersion = parseInt(version, 10);
    if (Number.isNaN(parsedVersion) || parsedVersion < 1) {
      throw new ApiError(400, "version must be a positive integer.");
    }
  }

  const refundResult = await prisma.$transaction(
    async (tx) => {
      // Lock the exact invoice row so concurrent refunds cannot exceed collected balance
      const lockedRows = await tx.$queryRaw`
        SELECT id, "invoiceNumber", "branchId", "patientId", "netAmount", "paidAmount", "refundedAmount", "dueAmount", status, version
        FROM "Invoice"
        WHERE id = ${invoiceId}
        FOR UPDATE
      `;

      if (!lockedRows || lockedRows.length === 0) {
        throw new ApiError(404, "Invoice not found.");
      }

      const inv = lockedRows[0];

      if (req.user.branchId && inv.branchId !== req.user.branchId) {
        throw new ApiError(
          403,
          "You cannot process refunds for invoices belonging to another branch."
        );
      }

      if (parsedVersion !== null && Number(inv.version) !== parsedVersion) {
        throw new ApiError(
          409,
          "This invoice was modified by another employee. Please refresh before processing a refund."
        );
      }

      if (inv.status === "VOID") {
        throw new ApiError(400, "Cannot process a refund on a VOID invoice.");
      }

      const paidAmount = roundMoney(inv.paidAmount);
      const alreadyRefunded = roundMoney(inv.refundedAmount);
      const maxRefundable = roundMoney(paidAmount - alreadyRefunded);

      if (maxRefundable <= 0) {
        throw new ApiError(
          400,
          "No refundable balance remains on this invoice."
        );
      }

      if (refundAmount > maxRefundable) {
        throw new ApiError(
          400,
          `Excess refund blocked. Requested refund (${refundAmount}) exceeds refundable balance (${maxRefundable}).`
        );
      }

      const newRefundedAmount = roundMoney(alreadyRefunded + refundAmount);
      const { dueAmount: newDueAmount, status: newStatus } =
        computeInvoiceBalance({
          netAmount: inv.netAmount,
          paidAmount,
          refundedAmount: newRefundedAmount,
        });

      const transactionCode = generateBillingCode("RFD");

      const transaction = await tx.paymentTransaction.create({
        data: {
          transactionCode,
          invoiceId: inv.id,
          branchId: inv.branchId,
          type: "REFUND",
          channel: validChannel,
          amount: refundAmount,
          status: "COMPLETED",
          note: refundReason,
          recordedById: req.user.id,
        },
      });

      const updatedInvoice = await tx.invoice.update({
        where: { id: inv.id },
        data: {
          refundedAmount: newRefundedAmount,
          dueAmount: newDueAmount,
          status: newStatus,
          version: { increment: 1 },
        },
        include: INVOICE_DETAILS_INCLUDE,
      });

      const notification = await tx.notification.create({
        data: {
          userId: updatedInvoice.patient.user.id,
          title: "Refund Processed",
          message: `A refund of BDT ${refundAmount} (${validChannel}) has been processed for invoice ${inv.invoiceNumber}. Reason: ${refundReason}`,
          type: "BILLING",
          metadata: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            transactionCode,
            amount: refundAmount,
          },
        },
      });

      await createAuditLog(tx, {
        actorId: req.user.id,
        actorRole: req.user.role,
        branchId: inv.branchId,
        action: "PROCESS_REFUND",
        entityType: "Invoice",
        entityId: inv.id,
        beforeData: {
          refundedAmount: alreadyRefunded,
          dueAmount: roundMoney(inv.dueAmount),
          status: inv.status,
        },
        afterData: {
          transactionCode,
          channel: validChannel,
          refundAmount,
          refundedAmount: newRefundedAmount,
          dueAmount: newDueAmount,
          status: newStatus,
        },
        reason: refundReason,
        ipAddress: getClientIp(req),
      });

      return { transaction, invoice: updatedInvoice, notification };
    },
    { maxWait: 10000, timeout: 15000 }
  );

  emitBillingNotification(
    refundResult.invoice.patient.user.id,
    refundResult.notification
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        transaction: refundResult.transaction,
        invoice: refundResult.invoice,
      },
      "Refund processed successfully."
    )
  );
});

// GET /api/v1/billing/summary (Branch Financial & Channel Report)
export const getBillingSummary = asyncHandler(async (req, res) => {
  const { branchId, startDate, endDate } = req.query;

  const effectiveBranchId =
    req.user.branchId || (branchId ? String(branchId) : null);

  const dateFilter = {};
  if (startDate) {
    const start = new Date(startDate);
    if (Number.isNaN(start.getTime())) {
      throw new ApiError(400, "Invalid startDate format.");
    }
    dateFilter.gte = start;
  }
  if (endDate) {
    const end = new Date(endDate);
    if (Number.isNaN(end.getTime())) {
      throw new ApiError(400, "Invalid endDate format.");
    }
    if (String(endDate).length <= 10) {
      end.setUTCHours(23, 59, 59, 999);
    }
    dateFilter.lte = end;
  }

  const hasDateFilter = Object.keys(dateFilter).length > 0;
  const branchWhere = effectiveBranchId ? { branchId: effectiveBranchId } : {};

  const invoiceWhere = {
    ...branchWhere,
    status: { not: "VOID" },
    ...(hasDateFilter ? { createdAt: dateFilter } : {}),
  };

  const txnWhere = {
    ...branchWhere,
    status: "COMPLETED",
    ...(hasDateFilter ? { createdAt: dateFilter } : {}),
  };

  const [invoiceAgg, invoiceStatusGroups, channelGroups] = await Promise.all([
    prisma.invoice.aggregate({
      where: invoiceWhere,
      _count: { id: true },
      _sum: {
        subtotal: true,
        discountAmount: true,
        netAmount: true,
        paidAmount: true,
        refundedAmount: true,
        dueAmount: true,
      },
    }),
    prisma.invoice.groupBy({
      by: ["status"],
      where: invoiceWhere,
      _count: { id: true },
    }),
    prisma.paymentTransaction.groupBy({
      by: ["channel", "type"],
      where: txnWhere,
      _count: { id: true },
      _sum: { amount: true },
    }),
  ]);

  const byStatus = {};
  for (const row of invoiceStatusGroups) {
    byStatus[row.status] = row._count.id;
  }

  // Group cash-in vs refunds by counter channel (CASH, CARD_POS, MFS_COUNTER)
  const channelBreakdown = {};
  for (const row of channelGroups) {
    if (!channelBreakdown[row.channel]) {
      channelBreakdown[row.channel] = {
        payments: 0,
        refunds: 0,
        net: 0,
        transactionCount: 0,
      };
    }

    const sum = roundMoney(row._sum.amount || 0);
    channelBreakdown[row.channel].transactionCount += row._count.id;

    if (row.type === "PAYMENT") {
      channelBreakdown[row.channel].payments = roundMoney(
        channelBreakdown[row.channel].payments + sum
      );
    } else {
      channelBreakdown[row.channel].refunds = roundMoney(
        channelBreakdown[row.channel].refunds + sum
      );
    }

    channelBreakdown[row.channel].net = roundMoney(
      channelBreakdown[row.channel].payments -
        channelBreakdown[row.channel].refunds
    );
  }

  const totalPaid = roundMoney(invoiceAgg._sum.paidAmount || 0);
  const totalRefunded = roundMoney(invoiceAgg._sum.refundedAmount || 0);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        scope: {
          branchId: effectiveBranchId || "ALL_BRANCHES",
          startDate: startDate || null,
          endDate: endDate || null,
        },
        totals: {
          invoiceCount: invoiceAgg._count.id,
          subtotal: roundMoney(invoiceAgg._sum.subtotal || 0),
          totalDiscount: roundMoney(invoiceAgg._sum.discountAmount || 0),
          netBilled: roundMoney(invoiceAgg._sum.netAmount || 0),
          totalPaid,
          totalRefunded,
          netCollected: roundMoney(totalPaid - totalRefunded),
          outstandingDue: roundMoney(invoiceAgg._sum.dueAmount || 0),
        },
        invoicesByStatus: byStatus,
        channelBreakdown,
      },
      "Financial summary fetched successfully."
    )
  );
});
