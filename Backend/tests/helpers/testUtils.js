import "dotenv/config";
import crypto from "crypto";
import prisma from "../../src/config/prisma.config.js";
import { generateTokens } from "../../src/utils/token.js";

// Fetch an existing seeded user by email and mint a valid Bearer token directly
export const getSeededAuth = async (email) => {
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      patientProfile: true,
      doctorProfile: true,
    },
  });

  if (!user) {
    throw new Error(
      `Seeded user "${email}" not found. Run "npx prisma db seed" first.`
    );
  }

  const { accessToken } = generateTokens(user);
  return { user, token: accessToken };
};

// Create an isolated temporary patient with valid JWT for repeatable tests
export const createTempPatient = async (label = "test") => {
  const suffix = crypto.randomBytes(4).toString("hex");
  const phoneDigits = String(
    Math.floor(10000000 + Math.random() * 89999999)
  );

  const user = await prisma.user.create({
    data: {
      fullName: `Test Patient ${label} ${suffix}`,
      email: `test.${label}.${suffix}@medicore.test`,
      phone: `+88019${phoneDigits}`,
      passwordHash: "$2a$10$dummyhashforautomatedtestingonly000000000000000000",
      role: "PATIENT",
      status: "ACTIVE",
      patientProfile: {
        create: {
          patientCode: `MC-TST-${suffix.toUpperCase()}`,
          bloodGroup: "O+",
        },
      },
    },
    include: { patientProfile: true },
  });

  const { accessToken } = generateTokens(user);
  return {
    user,
    patientProfile: user.patientProfile,
    token: accessToken,
  };
};

// Delete temporary test records in strict reverse foreign-key order
export const cleanupTestEntities = async ({
  userIds = [],
  patientProfileIds = [],
  doctorProfileIds = [],
  scheduleIds = [],
  slotIds = [],
  appointmentIds = [],
  orderIds = [],
  invoiceIds = [],
  testIds = [],
  branchIds = [],
}) => {
  // Collect all invoices linked to test patients, appointments, or branches
  const extraInvoices = await prisma.invoice.findMany({
    where: {
      OR: [
        ...(invoiceIds.length ? [{ id: { in: invoiceIds } }] : []),
        ...(patientProfileIds.length
          ? [{ patientId: { in: patientProfileIds } }]
          : []),
        ...(appointmentIds.length
          ? [{ appointmentId: { in: appointmentIds } }]
          : []),
        ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
        ...(userIds.length ? [{ createdById: { in: userIds } }] : []),
      ],
    },
    select: { id: true },
  });

  const allInvoiceIds = Array.from(
    new Set([...invoiceIds, ...extraInvoices.map((i) => i.id)])
  );

  if (allInvoiceIds.length > 0 || userIds.length > 0) {
    await prisma.paymentTransaction.deleteMany({
      where: {
        OR: [
          ...(allInvoiceIds.length
            ? [{ invoiceId: { in: allInvoiceIds } }]
            : []),
          ...(userIds.length ? [{ recordedById: { in: userIds } }] : []),
        ],
      },
    });
    if (allInvoiceIds.length > 0) {
      await prisma.invoiceItem.deleteMany({
        where: { invoiceId: { in: allInvoiceIds } },
      });
      await prisma.invoice.deleteMany({
        where: { id: { in: allInvoiceIds } },
      });
    }
  }

  if (
    orderIds.length > 0 ||
    patientProfileIds.length > 0 ||
    testIds.length > 0 ||
    branchIds.length > 0 ||
    userIds.length > 0
  ) {
    await prisma.diagnosticOrder.deleteMany({
      where: {
        OR: [
          ...(orderIds.length ? [{ id: { in: orderIds } }] : []),
          ...(patientProfileIds.length
            ? [{ patientId: { in: patientProfileIds } }]
            : []),
          ...(testIds.length ? [{ testId: { in: testIds } }] : []),
          ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
          ...(userIds.length ? [{ orderedById: { in: userIds } }] : []),
        ],
      },
    });
  }

  if (
    appointmentIds.length > 0 ||
    slotIds.length > 0 ||
    patientProfileIds.length > 0 ||
    doctorProfileIds.length > 0 ||
    branchIds.length > 0
  ) {
    await prisma.appointment.deleteMany({
      where: {
        OR: [
          ...(appointmentIds.length ? [{ id: { in: appointmentIds } }] : []),
          ...(slotIds.length ? [{ slotId: { in: slotIds } }] : []),
          ...(patientProfileIds.length
            ? [{ patientId: { in: patientProfileIds } }]
            : []),
          ...(doctorProfileIds.length
            ? [{ doctorId: { in: doctorProfileIds } }]
            : []),
          ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
        ],
      },
    });
  }

  if (
    slotIds.length > 0 ||
    doctorProfileIds.length > 0 ||
    branchIds.length > 0
  ) {
    await prisma.appointmentSlot.deleteMany({
      where: {
        OR: [
          ...(slotIds.length ? [{ id: { in: slotIds } }] : []),
          ...(doctorProfileIds.length
            ? [{ doctorId: { in: doctorProfileIds } }]
            : []),
          ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
        ],
      },
    });
  }

  if (
    scheduleIds.length > 0 ||
    doctorProfileIds.length > 0 ||
    branchIds.length > 0
  ) {
    await prisma.doctorSchedule.deleteMany({
      where: {
        OR: [
          ...(scheduleIds.length ? [{ id: { in: scheduleIds } }] : []),
          ...(doctorProfileIds.length
            ? [{ doctorId: { in: doctorProfileIds } }]
            : []),
          ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
        ],
      },
    });
  }

  if (userIds.length > 0) {
    await prisma.notification.deleteMany({
      where: { userId: { in: userIds } },
    });
  }

  const allEntityIds = [
    ...userIds,
    ...doctorProfileIds,
    ...scheduleIds,
    ...slotIds,
    ...appointmentIds,
    ...orderIds,
    ...allInvoiceIds,
    ...testIds,
    ...branchIds,
  ];

  if (userIds.length > 0 || branchIds.length > 0 || allEntityIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          ...(userIds.length ? [{ actorId: { in: userIds } }] : []),
          ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
          ...(allEntityIds.length ? [{ entityId: { in: allEntityIds } }] : []),
        ],
      },
    });
  }

  if (testIds.length > 0) {
    await prisma.diagnosticTest.deleteMany({
      where: { id: { in: testIds } },
    });
  }

  if (patientProfileIds.length > 0) {
    await prisma.patientProfile.deleteMany({
      where: { id: { in: patientProfileIds } },
    });
  }

  if (doctorProfileIds.length > 0) {
    await prisma.doctorProfile.deleteMany({
      where: { id: { in: doctorProfileIds } },
    });
  }

  if (userIds.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: userIds } },
    });
  }

  if (branchIds.length > 0) {
    await prisma.branch.deleteMany({
      where: { id: { in: branchIds } },
    });
  }
};
