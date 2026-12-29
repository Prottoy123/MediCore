import crypto from "crypto";
import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { getIO } from "../config/socket.config.js";

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

// ============================================================
// DATE, TIME & CODE HELPERS
// ============================================================

// Return today's calendar midnight in UTC using Asia/Dhaka local date (UTC+6)
export const getTodayUtc = () => {
  const dhakaNow = new Date(Date.now() + 6 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(
      dhakaNow.getUTCFullYear(),
      dhakaNow.getUTCMonth(),
      dhakaNow.getUTCDate()
    )
  );
};

// Parse "YYYY-MM-DD" or ISO string safely into UTC midnight Date
export const parseDateOnly = (dateInput, fieldName = "date") => {
  if (!dateInput) {
    throw new ApiError(400, `${fieldName} is required.`);
  }

  const str = String(dateInput).trim();
  const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (dateOnlyMatch) {
    const year = parseInt(dateOnlyMatch[1], 10);
    const month = parseInt(dateOnlyMatch[2], 10);
    const day = parseInt(dateOnlyMatch[3], 10);
    const parsed = new Date(Date.UTC(year, month - 1, day));

    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new ApiError(400, `Invalid calendar date for ${fieldName}.`);
    }
    return parsed;
  }

  const fallback = new Date(str);
  if (Number.isNaN(fallback.getTime())) {
    throw new ApiError(400, `Invalid ${fieldName} format. Use YYYY-MM-DD.`);
  }

  return new Date(
    Date.UTC(
      fallback.getUTCFullYear(),
      fallback.getUTCMonth(),
      fallback.getUTCDate()
    )
  );
};

// Format Date object back to "YYYY-MM-DD"
export const formatDateOnly = (dateObj) => {
  const d = new Date(dateObj);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Convert "HH:MM" into total minutes from midnight
export const timeToMinutes = (timeStr, fieldName = "time") => {
  if (!timeStr || !TIME_24H_REGEX.test(String(timeStr).trim())) {
    throw new ApiError(
      400,
      `Invalid ${fieldName} format. Expected 24-hour HH:MM (e.g., 17:00).`
    );
  }
  const [hours, minutes] = String(timeStr).trim().split(":").map(Number);
  return hours * 60 + minutes;
};

// Convert total minutes back to "HH:MM"
export const minutesToTime = (totalMinutes) => {
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
  const minutes = String(totalMinutes % 60).padStart(2, "0");
  return `${hours}:${minutes}`;
};

// Collision-safe code generator (never relies on count() under concurrency)
export const generateUniqueCode = (prefix, dateObj = new Date()) => {
  const datePart = formatDateOnly(dateObj).replace(/-/g, "");
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${datePart}-${randomPart}`;
};

// ============================================================
// SOCKET.IO SAFE EMITTER & ROOM NAMING
// ============================================================

export const getQueueRoomName = (branchId, doctorId, dateObj) => {
  return `queue:${branchId}:${doctorId}:${formatDateOnly(dateObj)}`;
};

export const safeEmitToRoom = (roomName, eventName, payload) => {
  try {
    const io = getIO();
    if (io) {
      io.to(roomName).emit(eventName, payload);
    }
  } catch (error) {
    // Never fail an HTTP transaction if Socket.io is unavailable (e.g., during Jest tests)
  }
};

// ============================================================
// LIVE QUEUE CALCULATION ENGINE
// ============================================================

export const buildLiveQueueSnapshot = async ({
  branchId,
  doctorId,
  dateObj,
  viewerRole,
  viewerPatientProfileId = null,
}) => {
  const [doctor, appointments] = await Promise.all([
    prisma.doctorProfile.findUnique({
      where: { id: doctorId },
      select: {
        id: true,
        specialization: true,
        slotDurationMin: true,
        user: { select: { fullName: true } },
      },
    }),
    prisma.appointment.findMany({
      where: {
        branchId,
        doctorId,
        appointmentDate: dateObj,
        status: { notIn: ["CANCELLED", "RESCHEDULED"] },
      },
      orderBy: { serialNumber: "asc" },
      include: {
        slot: { select: { startTime: true, endTime: true } },
        patient: {
          select: {
            id: true,
            patientCode: true,
            bloodGroup: true,
            user: { select: { fullName: true, phone: true } },
          },
        },
      },
    }),
  ]);

  if (!doctor) {
    throw new ApiError(404, "Doctor not found.");
  }

  const slotDurationMin = doctor.slotDurationMin || 15;

  // Determine which serial is currently inside the doctor's chamber
  const inConsultation = appointments.find(
    (apt) => apt.status === "IN_CONSULTATION"
  );
  const completedList = appointments.filter(
    (apt) => apt.status === "COMPLETED"
  );
  const lastCompleted =
    completedList.length > 0 ? completedList[completedList.length - 1] : null;

  const currentServingSerial = inConsultation
    ? inConsultation.serialNumber
    : lastCompleted
      ? lastCompleted.serialNumber
      : 0;

  const checkedInCount = appointments.filter(
    (apt) => apt.status === "CHECKED_IN"
  ).length;
  const waitingCount = appointments.filter((apt) =>
    ["BOOKED", "CHECKED_IN"].includes(apt.status)
  ).length;

  const activeDelayMinutes = appointments.reduce(
    (maxDelay, apt) =>
      ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"].includes(apt.status)
        ? Math.max(maxDelay, apt.delayMinutes || 0)
        : maxDelay,
    0
  );

  // Patient privacy: hide other patients' personal details
  const isPatientViewer = viewerRole === "PATIENT";
  let myQueueStatus = null;

  const queueItems = appointments.map((apt) => {
    const isMe =
      isPatientViewer &&
      viewerPatientProfileId &&
      apt.patientId === viewerPatientProfileId;

    if (isMe) {
      const patientsAhead = appointments.filter(
        (other) =>
          other.serialNumber < apt.serialNumber &&
          ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"].includes(other.status)
      ).length;

      const estimatedWaitMinutes = ["BOOKED", "CHECKED_IN"].includes(apt.status)
        ? patientsAhead * slotDurationMin + (apt.delayMinutes || 0)
        : 0;

      myQueueStatus = {
        appointmentId: apt.id,
        appointmentCode: apt.appointmentCode,
        serialNumber: apt.serialNumber,
        status: apt.status,
        delayMinutes: apt.delayMinutes,
        patientsAhead,
        estimatedWaitMinutes,
      };
    }

    if (isPatientViewer) {
      return {
        serialNumber: apt.serialNumber,
        startTime: apt.slot.startTime,
        endTime: apt.slot.endTime,
        status: apt.status,
        delayMinutes: apt.delayMinutes,
        isMe,
      };
    }

    // Operational view for DOCTOR, STAFF, and ADMIN
    return {
      appointmentId: apt.id,
      appointmentCode: apt.appointmentCode,
      serialNumber: apt.serialNumber,
      startTime: apt.slot.startTime,
      endTime: apt.slot.endTime,
      status: apt.status,
      delayMinutes: apt.delayMinutes,
      version: apt.version,
      chiefComplaint: apt.chiefComplaint,
      checkedInAt: apt.checkedInAt,
      startedAt: apt.startedAt,
      completedAt: apt.completedAt,
      patient: {
        id: apt.patient.id,
        patientCode: apt.patient.patientCode,
        fullName: apt.patient.user.fullName,
        phone: apt.patient.user.phone,
        bloodGroup: apt.patient.bloodGroup,
      },
    };
  });

  return {
    branchId,
    doctorId: doctor.id,
    doctorName: doctor.user.fullName,
    specialization: doctor.specialization,
    date: formatDateOnly(dateObj),
    slotDurationMin,
    currentServingSerial,
    delayMinutes: activeDelayMinutes,
    counts: {
      totalActive: appointments.length,
      waiting: waitingCount,
      checkedIn: checkedInCount,
      inConsultation: inConsultation ? 1 : 0,
      completed: completedList.length,
    },
    ...(isPatientViewer ? { myQueueStatus } : {}),
    queue: queueItems,
  };
};

// Broadcast lightweight public queue update via Socket.io
export const broadcastQueueUpdate = async (branchId, doctorId, dateObj) => {
  try {
    const io = getIO();
    if (!io) return;

    const snapshot = await buildLiveQueueSnapshot({
      branchId,
      doctorId,
      dateObj,
      viewerRole: "PATIENT", // Anonymized payload so no PII leaks over room broadcast
    });

    const roomName = getQueueRoomName(branchId, doctorId, dateObj);
    io.to(roomName).emit("queue_updated", snapshot);
  } catch (error) {
    // Ignore socket errors so HTTP response is never disrupted
  }
};

// ============================================================
// ALLOWED STATUS TRANSITIONS (STRICT STATE MACHINE)
// ============================================================

export const APPOINTMENT_TRANSITIONS = {
  BOOKED: ["CHECKED_IN", "NO_SHOW"],
  CHECKED_IN: ["IN_CONSULTATION", "NO_SHOW"],
  IN_CONSULTATION: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
  RESCHEDULED: [],
};
