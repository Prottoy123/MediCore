import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createAuditLog, getClientIp } from "../service/audit.service.js";
import {
  getTodayUtc,
  parseDateOnly,
  formatDateOnly,
  timeToMinutes,
  minutesToTime,
  generateUniqueCode,
  getQueueRoomName,
  safeEmitToRoom,
  buildLiveQueueSnapshot,
  broadcastQueueUpdate,
  APPOINTMENT_TRANSITIONS,
} from "../service/appointment.service.js";

// Parse safe pagination parameters
const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};


export const getPublicBranches = asyncHandler(async (req, res) => {
  const branches = await prisma.branch.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
      city: true,
      phone: true,
    },
  });

  return res
    .status(200)
    .json(new ApiResponse(200, branches, "Active branches fetched successfully."));
});


export const getDoctorsDirectory = asyncHandler(async (req, res) => {
  const { branchId, specialization, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const where = {
    isVerified: true,
    user: { status: "ACTIVE" },
  };

  if (specialization) {
    where.specialization = {
      contains: String(specialization).trim(),
      mode: "insensitive",
    };
  }

  if (branchId) {
    where.schedules = {
      some: { branchId: String(branchId), isActive: true },
    };
  }

  if (search && String(search).trim().length > 0) {
    const keyword = String(search).trim();
    where.OR = [
      { specialization: { contains: keyword, mode: "insensitive" } },
      { user: { fullName: { contains: keyword, mode: "insensitive" } } },
    ];
  }

  const [doctors, totalDocs] = await Promise.all([
    prisma.doctorProfile.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        bmdcRegistration: true,
        specialization: true,
        qualifications: true,
        consultationFee: true,
        slotDurationMin: true,
        isVerified: true,

        // Data Minimization: expose only public trust fields (no email/phone)
        user: { select: { fullName: true } },
        schedules: {
          where: {
            isActive: true,
            ...(branchId ? { branchId: String(branchId) } : {}),
          },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            slotDurationMin: true,
            roomNumber: true,
            branch: {
              select: { id: true, code: true, name: true, city: true },
            },
          },
        },
      },
    }),
    prisma.doctorProfile.count({ where }),
  ]);

  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records: doctors,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Doctors directory fetched successfully."
    )
  );
});

export const createDoctorSchedule = asyncHandler(async (req, res) => {
  const {
    doctorId,
    branchId,
    dayOfWeek,
    startTime,
    endTime,
    slotDurationMin,
    roomNumber,
  } = req.body;

  if (
    !doctorId ||
    !branchId ||
    dayOfWeek === undefined ||
    !startTime ||
    !endTime
  ) {
    throw new ApiError(
      400,
      "doctorId, branchId, dayOfWeek, startTime, and endTime are required."
    );
  }

  // Branch scope enforcement
  if (req.user.branchId && req.user.branchId !== branchId) {
    throw new ApiError(403, "You can only manage schedules for your branch.");
  }

  const parsedDay = parseInt(dayOfWeek, 10);
  if (Number.isNaN(parsedDay) || parsedDay < 0 || parsedDay > 6) {
    throw new ApiError(400, "dayOfWeek must be an integer between 0 (Sun) and 6 (Sat).");
  }

  const startMin = timeToMinutes(startTime, "startTime");
  const endMin = timeToMinutes(endTime, "endTime");
  if (endMin <= startMin) {
    throw new ApiError(400, "endTime must be later than startTime.");
  }

  const [doctor, branch] = await Promise.all([
    prisma.doctorProfile.findUnique({
      where: { id: doctorId },
      select: { id: true, slotDurationMin: true },
    }),
    prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, isActive: true },
    }),
  ]);

  if (!doctor) throw new ApiError(404, "Doctor profile not found.");
  if (!branch || !branch.isActive) {
    throw new ApiError(404, "Active branch not found.");
  }

  const duration =
    slotDurationMin !== undefined
      ? parseInt(slotDurationMin, 10)
      : doctor.slotDurationMin;

  if (Number.isNaN(duration) || duration < 5 || duration > 120) {
    throw new ApiError(400, "slotDurationMin must be between 5 and 120.");
  }

  if (endMin - startMin < duration) {
    throw new ApiError(
      400,
      "Shift window is shorter than a single slot duration."
    );
  }

  // Prevent overlapping shifts for the same doctor on the same day across branches
  const sameDaySchedules = await prisma.doctorSchedule.findMany({
    where: { doctorId, dayOfWeek: parsedDay, isActive: true },
  });

  for (const existing of sameDaySchedules) {
    const existingStart = timeToMinutes(existing.startTime);
    const existingEnd = timeToMinutes(existing.endTime);
    if (startMin < existingEnd && endMin > existingStart) {
      throw new ApiError(
        409,
        `Schedule overlaps with an existing shift (${existing.startTime}-${existing.endTime}).`
      );
    }
  }

  const schedule = await prisma.$transaction(async (tx) => {
    const created = await tx.doctorSchedule.create({
      data: {
        doctorId,
        branchId,
        dayOfWeek: parsedDay,
        startTime: String(startTime).trim(),
        endTime: String(endTime).trim(),
        slotDurationMin: duration,
        roomNumber: roomNumber ? String(roomNumber).trim() : null,
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId,
      action: "CREATE_DOCTOR_SCHEDULE",
      entityType: "DoctorSchedule",
      entityId: created.id,
      afterData: created,
      ipAddress: getClientIp(req),
    });

    return created;
  });

  return res
    .status(201)
    .json(new ApiResponse(201, schedule, "Doctor schedule created successfully."));
});


export const generateSlotsForDate = asyncHandler(async (req, res) => {
  const { doctorId, branchId, slotDate, startTime, endTime, slotDurationMin } =
    req.body;

  if (!doctorId || !branchId || !slotDate) {
    throw new ApiError(400, "doctorId, branchId, and slotDate are required.");
  }

  if (req.user.branchId && req.user.branchId !== branchId) {
    throw new ApiError(403, "You can only generate slots for your own branch.");
  }

  const targetDate = parseDateOnly(slotDate, "slotDate");
  if (targetDate < getTodayUtc()) {
    throw new ApiError(400, "Cannot generate appointment slots for a past date.");
  }

  const [doctor, branch] = await Promise.all([
    prisma.doctorProfile.findUnique({
      where: { id: doctorId },
      select: { id: true, slotDurationMin: true },
    }),
    prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, isActive: true },
    }),
  ]);

  if (!doctor) throw new ApiError(404, "Doctor profile not found.");
  if (!branch || !branch.isActive) {
    throw new ApiError(404, "Active branch not found.");
  }

  // Use custom time overrides if supplied; otherwise pull from DoctorSchedule
  let shiftStartStr = startTime;
  let shiftEndStr = endTime;
  let duration =
    slotDurationMin !== undefined ? parseInt(slotDurationMin, 10) : null;

  if (!shiftStartStr || !shiftEndStr) {
    const dayOfWeek = targetDate.getUTCDay();
    const schedule = await prisma.doctorSchedule.findFirst({
      where: { doctorId, branchId, dayOfWeek, isActive: true },
    });

    if (!schedule) {
      throw new ApiError(
        404,
        "No active schedule found for this doctor on the selected day. Provide startTime and endTime to override."
      );
    }

    shiftStartStr = shiftStartStr || schedule.startTime;
    shiftEndStr = shiftEndStr || schedule.endTime;
    duration = duration || schedule.slotDurationMin;
  }

  duration = duration || doctor.slotDurationMin || 15;
  if (Number.isNaN(duration) || duration < 5 || duration > 120) {
    throw new ApiError(400, "slotDurationMin must be between 5 and 120.");
  }

  const startMin = timeToMinutes(shiftStartStr, "startTime");
  const endMin = timeToMinutes(shiftEndStr, "endTime");
  if (endMin <= startMin) {
    throw new ApiError(400, "endTime must be later than startTime.");
  }

  // Check existing slots on this date to keep generation idempotent and serial numbers continuous
  const existingSlots = await prisma.appointmentSlot.findMany({
    where: { doctorId, branchId, slotDate: targetDate },
    select: { startTime: true, serialNumber: true },
  });

  const existingStartTimes = new Set(existingSlots.map((s) => s.startTime));
  let nextSerial = existingSlots.reduce(
    (max, s) => Math.max(max, s.serialNumber),
    0
  );

  const slotsToCreate = [];
  for (let cur = startMin; cur + duration <= endMin; cur += duration) {
    const sTime = minutesToTime(cur);
    const eTime = minutesToTime(cur + duration);

    if (!existingStartTimes.has(sTime)) {
      nextSerial += 1;
      slotsToCreate.push({
        doctorId,
        branchId,
        slotDate: targetDate,
        startTime: sTime,
        endTime: eTime,
        serialNumber: nextSerial,
        status: "AVAILABLE",
      });
    }
  }

  if (slotsToCreate.length === 0) {
    return res
      .status(200)
      .json(
        new ApiResponse(
          200,
          { createdCount: 0, date: formatDateOnly(targetDate) },
          "All slots for this shift already exist."
        )
      );
  }

  await prisma.$transaction(async (tx) => {
    await tx.appointmentSlot.createMany({
      data: slotsToCreate,
      skipDuplicates: true,
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId,
      action: "GENERATE_SLOTS",
      entityType: "AppointmentSlot",
      entityId: `${doctorId}:${formatDateOnly(targetDate)}`,
      afterData: {
        doctorId,
        branchId,
        slotDate: formatDateOnly(targetDate),
        createdCount: slotsToCreate.length,
      },
      ipAddress: getClientIp(req),
    });
  });

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        createdCount: slotsToCreate.length,
        date: formatDateOnly(targetDate),
      },
      `${slotsToCreate.length} appointment slots generated successfully.`
    )
  );
});

export const getSlotsByDoctorAndDate = asyncHandler(async (req, res) => {
  const { doctorId, branchId, date, onlyAvailable } = req.query;

  if (!doctorId || !date) {
    throw new ApiError(400, "doctorId and date (YYYY-MM-DD) are required.");
  }

  const targetDate = parseDateOnly(date, "date");

  const where = {
    doctorId: String(doctorId),
    slotDate: targetDate,
  };

  if (branchId) {
    where.branchId = String(branchId);
  }

  if (String(onlyAvailable).toLowerCase() === "true") {
    where.status = "AVAILABLE";
  }

  const slots = await prisma.appointmentSlot.findMany({
    where,
    orderBy: [{ branchId: "asc" }, { serialNumber: "asc" }],
    include: {
      branch: { select: { id: true, code: true, name: true } },
    },
  });

  return res
    .status(200)
    .json(new ApiResponse(200, slots, "Appointment slots fetched successfully."));
});

export const bookAppointment = asyncHandler(async (req, res) => {
  const { slotId, chiefComplaint, patientId, patientCode } = req.body;

  if (!slotId) {
    throw new ApiError(400, "slotId is required.");
  }

  // Resolve target patient profile (PATIENT books self; STAFF books walk-in/phone)
  let targetPatient;

  if (req.user.role === "PATIENT") {
    targetPatient = await prisma.patientProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true, userId: true, patientCode: true },
    });
  } else {
    if (!patientId && !patientCode) {
      throw new ApiError(
        400,
        "Staff must provide patientId or patientCode to book an appointment."
      );
    }

    targetPatient = await prisma.patientProfile.findFirst({
      where: patientId
        ? { id: String(patientId) }
        : { patientCode: String(patientCode).trim().toUpperCase() },
      select: { id: true, userId: true, patientCode: true },
    });
  }

  if (!targetPatient) {
    throw new ApiError(404, "Patient profile not found.");
  }

  const todayUtc = getTodayUtc();

  // ACID Transaction with Row-Level Pessimistic Lock (SELECT ... FOR UPDATE)
  const bookingResult = await prisma.$transaction(
    async (tx) => {
      // Step 1: Lock the exact slot row in PostgreSQL so concurrent requests queue safely
      const lockedRows = await tx.$queryRaw`
        SELECT id, "doctorId", "branchId", "slotDate", "startTime", "endTime", "serialNumber", status
        FROM "AppointmentSlot"
        WHERE id = ${slotId}
        FOR UPDATE
      `;

      if (!lockedRows || lockedRows.length === 0) {
        throw new ApiError(404, "Appointment slot not found.");
      }

      const slot = lockedRows[0];

      // Step 2: Branch scope check for walk-in STAFF
      if (req.user.role === "STAFF" && req.user.branchId !== slot.branchId) {
        throw new ApiError(
          403,
          "You can only book appointments for your assigned branch."
        );
      }

      // Step 3: Prevent booking slots in the past
      const slotDateUtc = parseDateOnly(slot.slotDate, "slotDate");
      if (slotDateUtc < todayUtc) {
        throw new ApiError(400, "Cannot book an appointment slot in the past.");
      }

      // Step 4: Race-condition check (only first request sees AVAILABLE)
      if (slot.status !== "AVAILABLE") {
        throw new ApiError(
          409,
          "This slot has just been booked or is no longer available. Please choose another slot."
        );
      }

      // Step 5: Prevent same patient from holding 2 active bookings with same doctor on same day
      const existingActiveBooking = await tx.appointment.findFirst({
        where: {
          patientId: targetPatient.id,
          doctorId: slot.doctorId,
          branchId: slot.branchId,
          appointmentDate: slotDateUtc,
          status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
        },
        select: { id: true, appointmentCode: true },
      });

      if (existingActiveBooking) {
        throw new ApiError(
          409,
          `Patient already has an active appointment (${existingActiveBooking.appointmentCode}) with this doctor on this date.`
        );
      }

      // Fetch doctor details for fee & notification message
      const doctor = await tx.doctorProfile.findUnique({
        where: { id: slot.doctorId },
        select: {
          id: true,
          consultationFee: true,
          user: { select: { fullName: true } },
        },
      });

      if (!doctor) {
        throw new ApiError(404, "Doctor profile not found.");
      }

      // Step 6: Mark slot as BOOKED
      await tx.appointmentSlot.update({
        where: { id: slot.id },
        data: { status: "BOOKED" },
      });

      // Step 7: Create Appointment record
      const appointmentCode = generateUniqueCode("APT", slotDateUtc);
      const appointment = await tx.appointment.create({
        data: {
          appointmentCode,
          slotId: slot.id,
          patientId: targetPatient.id,
          doctorId: slot.doctorId,
          branchId: slot.branchId,
          appointmentDate: slotDateUtc,
          serialNumber: slot.serialNumber,
          status: "BOOKED",
          chiefComplaint: chiefComplaint ? String(chiefComplaint).trim() : null,
        },
        include: {
          slot: { select: { startTime: true, endTime: true } },
          branch: { select: { id: true, code: true, name: true } },
          doctor: {
            select: {
              id: true,
              specialization: true,
              consultationFee: true,
              user: { select: { fullName: true } },
            },
          },
        },
      });

      // Step 8: BD Counter Flow — auto-generate UNPAID consultation invoice (no upfront online payment required)
      const feeAmount = Number(doctor.consultationFee || 0);
      const invoiceNumber = generateUniqueCode("INV", slotDateUtc);

      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          branchId: slot.branchId,
          patientId: targetPatient.id,
          appointmentId: appointment.id,
          subtotal: feeAmount,
          discountAmount: 0,
          netAmount: feeAmount,
          paidAmount: 0,
          refundedAmount: 0,
          dueAmount: feeAmount,
          status: feeAmount === 0 ? "PAID" : "UNPAID",
          createdById: req.user.id,
          items: {
            create: {
              itemType: "CONSULTATION",
              description: `Consultation - ${doctor.user.fullName}`,
              quantity: 1,
              unitPrice: feeAmount,
              totalPrice: feeAmount,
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

      // Step 9: Persist in-app confirmation notification
      const notification = await tx.notification.create({
        data: {
          userId: targetPatient.userId,
          title: "Appointment Confirmed",
          message: `Booked with ${doctor.user.fullName} on ${formatDateOnly(
            slotDateUtc
          )} at ${slot.startTime} (Serial #${slot.serialNumber}). Pay consultation fee at the counter upon arrival.`,
          type: "APPOINTMENT",
          metadata: {
            appointmentId: appointment.id,
            appointmentCode: appointment.appointmentCode,
            serialNumber: slot.serialNumber,
          },
        },
      });

      // Step 10: Write Immutable Audit Log
      await createAuditLog(tx, {
        actorId: req.user.id,
        actorRole: req.user.role,
        branchId: slot.branchId,
        action: "BOOK_APPOINTMENT",
        entityType: "Appointment",
        entityId: appointment.id,
        afterData: {
          appointmentCode: appointment.appointmentCode,
          slotId: slot.id,
          serialNumber: slot.serialNumber,
          invoiceNumber: invoice.invoiceNumber,
        },
        ipAddress: getClientIp(req),
      });

      return { appointment, invoice, notification, slotDateUtc };
    },
    { maxWait: 10000, timeout: 15000 }
  );

  // Real-time Socket.io updates (non-blocking after DB commit)
  broadcastQueueUpdate(
    bookingResult.appointment.branchId,
    bookingResult.appointment.doctorId,
    bookingResult.slotDateUtc
  );
  safeEmitToRoom(
    `user:${targetPatient.userId}`,
    "notification",
    bookingResult.notification
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        appointment: bookingResult.appointment,
        invoice: bookingResult.invoice,
      },
      "Appointment booked successfully. Counter invoice generated."
    )
  );
});

export const cancelAppointment = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;
  const { reason, version } = req.body;

  const existing = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      slot: { select: { id: true, status: true } },
      patient: { select: { id: true, userId: true } },
      invoices: {
        include: { items: true },
      },
    },
  });

  if (!existing) {
    throw new ApiError(404, "Appointment not found.");
  }

  // Ownership & branch security checks (IDOR prevention)
  if (req.user.role === "PATIENT" && existing.patient.userId !== req.user.id) {
    throw new ApiError(403, "You can only cancel your own appointments.");
  }

  if (req.user.role === "STAFF" && req.user.branchId !== existing.branchId) {
    throw new ApiError(
      403,
      "You can only cancel appointments belonging to your branch."
    );
  }

  if (!["BOOKED", "CHECKED_IN"].includes(existing.status)) {
    throw new ApiError(
      400,
      `Cannot cancel an appointment that is currently ${existing.status}.`
    );
  }

  const expectedVersion =
    version !== undefined ? parseInt(version, 10) : existing.version;
  if (Number.isNaN(expectedVersion) || expectedVersion < 1) {
    throw new ApiError(400, "Invalid version number.");
  }

  const cancelReason = reason ? String(reason).trim() : "Cancelled by user";
  const todayUtc = getTodayUtc();

  const result = await prisma.$transaction(async (tx) => {
    // Optimistic concurrency update
    const updated = await tx.appointment.updateMany({
      where: { id: appointmentId, version: expectedVersion },
      data: {
        status: "CANCELLED",
        cancellationReason: cancelReason,
        version: { increment: 1 },
      },
    });

    if (updated.count === 0) {
      throw new ApiError(
        409,
        "This appointment was modified by another user. Please refresh and try again."
      );
    }

    // Reopen slot only if it is today/future and was not blocked/cancelled by doctor shift cancel
    if (
      existing.slot.status === "BOOKED" &&
      existing.appointmentDate >= todayUtc
    ) {
      await tx.appointmentSlot.update({
        where: { id: existing.slotId },
        data: { status: "AVAILABLE" },
      });
    }

    // Safely void purely unpaid consultation-only invoices; leave paid invoices for Finance refund workflow
    for (const inv of existing.invoices) {
      const hasOnlyConsultation = inv.items.every(
        (item) => item.itemType === "CONSULTATION"
      );
      if (
        inv.status === "UNPAID" &&
        Number(inv.paidAmount) === 0 &&
        hasOnlyConsultation
      ) {
        await tx.invoice.update({
          where: { id: inv.id },
          data: { status: "VOID", dueAmount: 0, version: { increment: 1 } },
        });
      }
    }

    const notification = await tx.notification.create({
      data: {
        userId: existing.patient.userId,
        title: "Appointment Cancelled",
        message: `Appointment ${existing.appointmentCode} (Serial #${existing.serialNumber}) has been cancelled. Reason: ${cancelReason}`,
        type: "APPOINTMENT",
        metadata: {
          appointmentId: existing.id,
          appointmentCode: existing.appointmentCode,
        },
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: existing.branchId,
      action: "CANCEL_APPOINTMENT",
      entityType: "Appointment",
      entityId: existing.id,
      beforeData: { status: existing.status, version: existing.version },
      afterData: { status: "CANCELLED", version: expectedVersion + 1 },
      reason: cancelReason,
      ipAddress: getClientIp(req),
    });

    const refreshed = await tx.appointment.findUnique({
      where: { id: appointmentId },
    });

    return { appointment: refreshed, notification };
  });

  broadcastQueueUpdate(
    existing.branchId,
    existing.doctorId,
    existing.appointmentDate
  );
  safeEmitToRoom(
    `user:${existing.patient.userId}`,
    "notification",
    result.notification
  );

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result.appointment,
        "Appointment cancelled and slot updated successfully."
      )
    );
});

export const getLiveQueue = asyncHandler(async (req, res) => {
  const { branchId, doctorId, date } = req.query;

  const effectiveBranchId =
    req.user.role === "STAFF" ? req.user.branchId : branchId;

  if (!effectiveBranchId) {
    throw new ApiError(400, "branchId is required.");
  }

  // If DOCTOR doesn't specify doctorId, automatically use their own DoctorProfile
  let effectiveDoctorId = doctorId ? String(doctorId) : null;
  if (!effectiveDoctorId && req.user.role === "DOCTOR") {
    const docProfile = await prisma.doctorProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true },
    });
    if (!docProfile) throw new ApiError(404, "Doctor profile not found.");
    effectiveDoctorId = docProfile.id;
  }

  if (!effectiveDoctorId) {
    throw new ApiError(400, "doctorId is required.");
  }

  const targetDate = date ? parseDateOnly(date, "date") : getTodayUtc();

  let viewerPatientProfileId = null;
  if (req.user.role === "PATIENT") {
    const patProfile = await prisma.patientProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true },
    });
    viewerPatientProfileId = patProfile?.id || null;
  }

  const snapshot = await buildLiveQueueSnapshot({
    branchId: String(effectiveBranchId),
    doctorId: effectiveDoctorId,
    dateObj: targetDate,
    viewerRole: req.user.role,
    viewerPatientProfileId,
  });

  return res
    .status(200)
    .json(new ApiResponse(200, snapshot, "Live queue fetched successfully."));
});

export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;
  const { status, version, doctorNotes } = req.body;

  if (!status) {
    throw new ApiError(400, "Target status is required.");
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

  const nextStatus = String(status).trim().toUpperCase();

  const existing = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      patient: { select: { id: true, userId: true } },
      doctor: { select: { id: true, userId: true } },
    },
  });

  if (!existing) {
    throw new ApiError(404, "Appointment not found.");
  }

  // Branch & doctor ownership checks
  if (req.user.role === "STAFF" && req.user.branchId !== existing.branchId) {
    throw new ApiError(
      403,
      "You cannot update appointments outside your branch."
    );
  }

  if (req.user.role === "DOCTOR" && existing.doctor.userId !== req.user.id) {
    throw new ApiError(
      403,
      "You can only update appointments assigned to you."
    );
  }

  // Enforce strict state machine transitions
  const allowedNext = APPOINTMENT_TRANSITIONS[existing.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new ApiError(
      400,
      `Invalid status transition from ${existing.status} to ${nextStatus}.`
    );
  }

  // Role-specific step permissions
  if (
    req.user.role === "STAFF" &&
    ["IN_CONSULTATION", "COMPLETED"].includes(nextStatus)
  ) {
    throw new ApiError(
      403,
      "Only the assigned doctor can start or complete a consultation."
    );
  }

  // Build timestamp + notes update payload
  const updateData = {
    status: nextStatus,
    version: { increment: 1 },
  };

  if (nextStatus === "CHECKED_IN") updateData.checkedInAt = new Date();
  if (nextStatus === "IN_CONSULTATION") updateData.startedAt = new Date();
  if (nextStatus === "COMPLETED") updateData.completedAt = new Date();

  if (
    doctorNotes !== undefined &&
    ["DOCTOR", "ADMIN"].includes(req.user.role)
  ) {
    updateData.doctorNotes = String(doctorNotes).trim();
  }

  const result = await prisma.$transaction(async (tx) => {
    // Optimistic Concurrency Control: fails with 409 if another staff/doctor already changed this row
    const updated = await tx.appointment.updateMany({
      where: {
        id: appointmentId,
        version: parsedVersion,
      },
      data: updateData,
    });

    if (updated.count === 0) {
      throw new ApiError(
        409,
        "This appointment was already updated by another user. Please refresh and try again."
      );
    }

    const statusMessageMap = {
      CHECKED_IN: `You are checked in for Serial #${existing.serialNumber}. Monitor your live queue position.`,
      IN_CONSULTATION: `It is your turn! Please proceed to the doctor's chamber (Serial #${existing.serialNumber}).`,
      COMPLETED: `Your consultation (${existing.appointmentCode}) is completed. Thank you for visiting Medicore.`,
      NO_SHOW: `Your appointment (${existing.appointmentCode}) was marked as No-Show. Please contact reception to reschedule.`,
    };

    const notification = await tx.notification.create({
      data: {
        userId: existing.patient.userId,
        title: `Queue Update: ${nextStatus.replace("_", " ")}`,
        message: statusMessageMap[nextStatus] || `Status updated to ${nextStatus}.`,
        type: "QUEUE_UPDATE",
        metadata: {
          appointmentId: existing.id,
          serialNumber: existing.serialNumber,
          status: nextStatus,
        },
      },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: existing.branchId,
      action: `APPOINTMENT_${nextStatus}`,
      entityType: "Appointment",
      entityId: existing.id,
      beforeData: { status: existing.status, version: existing.version },
      afterData: { status: nextStatus, version: parsedVersion + 1 },
      ipAddress: getClientIp(req),
    });

    const refreshed = await tx.appointment.findUnique({
      where: { id: appointmentId },
    });

    return { appointment: refreshed, notification };
  });

  // Push live queue update and patient notification
  broadcastQueueUpdate(
    existing.branchId,
    existing.doctorId,
    existing.appointmentDate
  );
  safeEmitToRoom(
    `user:${existing.patient.userId}`,
    "notification",
    result.notification
  );

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result.appointment,
        `Appointment status updated to ${nextStatus}.`
      )
    );
});

// POST /api/v1/appointments/emergency-cascade (Doctor Delay / Shift Cancel)
export const triggerEmergencyCascade = asyncHandler(async (req, res) => {
  const { branchId, doctorId, date, action, delayMinutes, reason } = req.body;

  if (!branchId || !date || !action || !reason) {
    throw new ApiError(
      400,
      "branchId, date, action (DELAY or CANCEL_SHIFT), and reason are required."
    );
  }

  const normalizedAction = String(action).trim().toUpperCase();
  if (!["DELAY", "CANCEL_SHIFT"].includes(normalizedAction)) {
    throw new ApiError(400, "action must be either DELAY or CANCEL_SHIFT.");
  }

  const cleanReason = String(reason).trim();
  if (cleanReason.length < 5) {
    throw new ApiError(
      400,
      "Please provide a clear reason (at least 5 characters) for the emergency update."
    );
  }

  let parsedDelay = 0;
  if (normalizedAction === "DELAY") {
    parsedDelay = parseInt(delayMinutes, 10);
    if (Number.isNaN(parsedDelay) || parsedDelay < 5 || parsedDelay > 360) {
      throw new ApiError(
        400,
        "delayMinutes must be between 5 and 360 for a DELAY action."
      );
    }
  }

  // Branch scope enforcement for staff
  if (req.user.role === "STAFF" && req.user.branchId !== branchId) {
    throw new ApiError(
      403,
      "You can only trigger schedule changes for your assigned branch."
    );
  }

  // Doctors can only trigger emergency cascade on their own schedule
  let effectiveDoctorId = doctorId;
  if (req.user.role === "DOCTOR") {
    const docProfile = await prisma.doctorProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true },
    });
    if (!docProfile) throw new ApiError(404, "Doctor profile not found.");
    effectiveDoctorId = docProfile.id;
  }

  if (!effectiveDoctorId) {
    throw new ApiError(400, "doctorId is required.");
  }

  const targetDate = parseDateOnly(date, "date");

  const doctor = await prisma.doctorProfile.findUnique({
    where: { id: effectiveDoctorId },
    select: { id: true, user: { select: { fullName: true } } },
  });

  if (!doctor) {
    throw new ApiError(404, "Doctor not found.");
  }

  const cascadeResult = await prisma.$transaction(async (tx) => {
    // Find every affected active appointment in this shift
    const affectedAppointments = await tx.appointment.findMany({
      where: {
        branchId,
        doctorId: effectiveDoctorId,
        appointmentDate: targetDate,
        status: { in: ["BOOKED", "CHECKED_IN"] },
      },
      include: {
        patient: { select: { userId: true } },
      },
    });

    const affectedIds = affectedAppointments.map((a) => a.id);

    if (normalizedAction === "DELAY") {
      if (affectedIds.length > 0) {
        await tx.appointment.updateMany({
          where: { id: { in: affectedIds } },
          data: {
            delayMinutes: { increment: parsedDelay },
            version: { increment: 1 },
          },
        });
      }
    } else {
      // CANCEL_SHIFT: mark active appointments RESCHEDULED and close all shift slots
      if (affectedIds.length > 0) {
        await tx.appointment.updateMany({
          where: { id: { in: affectedIds } },
          data: {
            status: "RESCHEDULED",
            cancellationReason: cleanReason,
            version: { increment: 1 },
          },
        });
      }

      await tx.appointmentSlot.updateMany({
        where: {
          branchId,
          doctorId: effectiveDoctorId,
          slotDate: targetDate,
          status: { in: ["AVAILABLE", "BOOKED"] },
        },
        data: { status: "CANCELLED" },
      });
    }

    // Bulk-notify every affected patient inside the same transaction
    const notificationsData = affectedAppointments.map((apt) => ({
      userId: apt.patient.userId,
      title:
        normalizedAction === "DELAY"
          ? `Schedule Delay Alert (+${parsedDelay} min)`
          : "Doctor Shift Cancelled",
      message:
        normalizedAction === "DELAY"
          ? `${doctor.user.fullName}'s session on ${formatDateOnly(
              targetDate
            )} is delayed by ${parsedDelay} minutes. Reason: ${cleanReason}`
          : `${doctor.user.fullName}'s session on ${formatDateOnly(
              targetDate
            )} has been cancelled (${cleanReason}). Reception will assist you with priority rescheduling.`,
      type: "SCHEDULE_CHANGE",
      metadata: {
        appointmentId: apt.id,
        action: normalizedAction,
        delayMinutes: parsedDelay,
        reason: cleanReason,
      },
    }));

    if (notificationsData.length > 0) {
      await tx.notification.createMany({ data: notificationsData });
    }

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId,
      action:
        normalizedAction === "DELAY"
          ? "EMERGENCY_SHIFT_DELAY"
          : "EMERGENCY_SHIFT_CANCEL",
      entityType: "DoctorSchedule",
      entityId: `${effectiveDoctorId}:${formatDateOnly(targetDate)}`,
      afterData: {
        action: normalizedAction,
        delayMinutes: parsedDelay,
        affectedAppointmentsCount: affectedAppointments.length,
      },
      reason: cleanReason,
      ipAddress: getClientIp(req),
    });

    return { affectedAppointments, notificationsData };
  });

  // Broadcast live alert to everyone watching this doctor's queue + each patient individually
  const roomName = getQueueRoomName(branchId, effectiveDoctorId, targetDate);
  safeEmitToRoom(roomName, "schedule_alert", {
    doctorName: doctor.user.fullName,
    date: formatDateOnly(targetDate),
    action: normalizedAction,
    delayMinutes: parsedDelay,
    reason: cleanReason,
  });

  for (const notif of cascadeResult.notificationsData) {
    safeEmitToRoom(`user:${notif.userId}`, "notification", notif);
  }

  broadcastQueueUpdate(branchId, effectiveDoctorId, targetDate);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        action: normalizedAction,
        date: formatDateOnly(targetDate),
        delayMinutes: parsedDelay,
        affectedPatientsNotified: cascadeResult.affectedAppointments.length,
      },
      `Emergency ${normalizedAction.toLowerCase()} applied and ${cascadeResult.affectedAppointments.length} patient(s) notified.`
    )
  );
});

// GET /api/v1/appointments/my (Patient Cross-Branch / Doctor Schedule)
export const getMyAppointments = asyncHandler(async (req, res) => {
  const { status, date } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const where = {};

  if (req.user.role === "PATIENT") {
    const patProfile = await prisma.patientProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true },
    });
    if (!patProfile) throw new ApiError(404, "Patient profile not found.");
    where.patientId = patProfile.id;
  } else if (req.user.role === "DOCTOR") {
    const docProfile = await prisma.doctorProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true },
    });
    if (!docProfile) throw new ApiError(404, "Doctor profile not found.");
    where.doctorId = docProfile.id;
  } else if (req.user.role === "STAFF") {
    where.branchId = req.user.branchId;
  }

  if (status) {
    const normalizedStatus = String(status).trim().toUpperCase();
    const VALID_APPOINTMENT_STATUSES = [
      "BOOKED",
      "CHECKED_IN",
      "IN_CONSULTATION",
      "COMPLETED",
      "CANCELLED",
      "NO_SHOW",
      "RESCHEDULED",
    ];
    if (!VALID_APPOINTMENT_STATUSES.includes(normalizedStatus)) {
      throw new ApiError(400, "Invalid appointment status filter.");
    }
    where.status = normalizedStatus;
  }

  if (date) {
    where.appointmentDate = parseDateOnly(date, "date");
  }

  const [appointments, totalDocs] = await Promise.all([
    prisma.appointment.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ appointmentDate: "desc" }, { serialNumber: "asc" }],
      include: {
        slot: { select: { startTime: true, endTime: true } },
        branch: { select: { id: true, code: true, name: true, city: true } },
        doctor: {
          select: {
            id: true,
            specialization: true,
            consultationFee: true,
            user: { select: { fullName: true } },
          },
        },
        patient: {
          select: {
            id: true,
            patientCode: true,
            user: { select: { fullName: true, phone: true } },
          },
        },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            netAmount: true,
            dueAmount: true,
            status: true,
          },
        },
      },
    }),
    prisma.appointment.count({ where }),
  ]);

  const totalPages = Math.ceil(totalDocs / limit) || 1;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        records: appointments,
        pagination: {
          totalDocs,
          totalPages,
          currentPage: page,
          limit,
          hasNextPage: page < totalPages,
        },
      },
      "Appointments fetched successfully."
    )
  );
});

export const getPatientClinicalSummary = asyncHandler(async (req, res) => {
  const { identifier } = req.params; // Accepts either PatientProfile UUID or MC-PT-XXXX code

  const patient = await prisma.patientProfile.findFirst({
    where: {
      OR: [
        { id: identifier },
        { patientCode: String(identifier).trim().toUpperCase() },
      ],
    },
    include: {
      user: { select: { id: true, fullName: true, email: true, phone: true } },
    },
  });

  if (!patient) {
    throw new ApiError(404, "Patient record not found.");
  }

  // Strict IDOR protection for doctors: must have a treatment relationship with the patient
  if (req.user.role === "DOCTOR") {
    const docProfile = await prisma.doctorProfile.findUnique({
      where: { userId: req.user.id },
      select: { id: true, canApproveReports: true },
    });

    if (!docProfile) throw new ApiError(404, "Doctor profile not found.");

    const hasRelationship = await prisma.appointment.findFirst({
      where: { doctorId: docProfile.id, patientId: patient.id },
      select: { id: true },
    });

    if (!hasRelationship && !docProfile.canApproveReports) {
      throw new ApiError(
        403,
        "Access denied. You do not have an active or past consultation with this patient."
      );
    }
  }

  const canViewClinicalNotes = ["DOCTOR", "ADMIN"].includes(req.user.role);

  const [pastAppointments, publishedReports] = await Promise.all([
    prisma.appointment.findMany({
      where: { patientId: patient.id },
      orderBy: { appointmentDate: "desc" },
      take: 25,
      select: {
        id: true,
        appointmentCode: true,
        appointmentDate: true,
        serialNumber: true,
        status: true,
        chiefComplaint: canViewClinicalNotes,
        doctorNotes: canViewClinicalNotes,
        branch: { select: { id: true, code: true, name: true, city: true } },
        doctor: {
          select: {
            specialization: true,
            user: { select: { fullName: true } },
          },
        },
      },
    }),
    prisma.diagnosticOrder.findMany({
      where: { patientId: patient.id, status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 25,
      select: {
        id: true,
        orderCode: true,
        sampleCode: true,
        publishedAt: true,
        resultData: canViewClinicalNotes,
        clinicalRemarks: canViewClinicalNotes,
        branch: { select: { id: true, code: true, name: true } },
        test: { select: { code: true, name: true, category: true } },
        approvedBy: { select: { fullName: true } },
      },
    }),
  ]);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        patient: {
          id: patient.id,
          patientCode: patient.patientCode,
          fullName: patient.user.fullName,
          phone: patient.user.phone,
          dateOfBirth: patient.dateOfBirth,
          gender: patient.gender,
          bloodGroup: patient.bloodGroup,
          allergies: patient.allergies,
          chronicConditions: patient.chronicConditions,
          emergencyContact: patient.emergencyContact,
        },
        crossBranchAppointments: pastAppointments,
        publishedReports,
      },
      "Unified cross-branch patient summary fetched successfully."
    )
  );
});

export const searchPatients = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();

  if (!q) {
    return res
      .status(200)
      .json(new ApiResponse(200, [], "Patient search completed."));
  }

  const patients = await prisma.patientProfile.findMany({
    where: {
      user: { status: "ACTIVE" },
      OR: [
        { patientCode: { contains: q, mode: "insensitive" } },
        { user: { fullName: { contains: q, mode: "insensitive" } } },
        { user: { phone: { contains: q, mode: "insensitive" } } },
      ],
    },
    take: 10,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      patientCode: true,
      gender: true,
      bloodGroup: true,
      user: {
        select: {
          id: true,
          fullName: true,
          phone: true,
        },
      },
    },
  });

  const records = patients.map((p) => ({
    id: p.id,
    patientCode: p.patientCode,
    fullName: p.user?.fullName || "",
    phone: p.user?.phone || "",
    gender: p.gender,
    bloodGroup: p.bloodGroup,
  }));

  return res
    .status(200)
    .json(new ApiResponse(200, records, "Patients matched successfully."));
});
