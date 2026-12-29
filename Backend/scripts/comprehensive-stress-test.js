import "dotenv/config";
import http from "http";
import crypto from "crypto";
import express from "express";

// Disable express-rate-limit inside the load server so we measure pure Express + Prisma + PostgreSQL limits
process.env.DISABLE_RATE_LIMIT = "true";

import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import { initSocket } from "../src/config/socket.config.js";
import { createRateLimiter } from "../src/middlewares/rateLimiter.middleware.js";
import { generateTokens } from "../src/utils/token.js";

const STRESS_DATE_STR = "2027-09-10";
const STRESS_DATE_UTC = new Date(`${STRESS_DATE_STR}T00:00:00.000Z`);

const timedRequest = async (url, options = {}) => {
  const startedAt = performance.now();
  try {
    const res = await fetch(url, options);
    const durationMs = performance.now() - startedAt;
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, durationMs, body, networkError: null };
  } catch (error) {
    return {
      status: 0,
      durationMs: performance.now() - startedAt,
      body: null,
      networkError: error.message,
    };
  }
};

const summarizeLatencies = (results) => {
  const sorted = results.map((r) => r.durationMs).sort((a, b) => a - b);
  const count = sorted.length || 1;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pick = (p) =>
    sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ||
    0;

  return {
    minMs: Number((sorted[0] || 0).toFixed(1)),
    avgMs: Number((sum / count).toFixed(1)),
    p50Ms: Number(pick(50).toFixed(1)),
    p95Ms: Number(pick(95).toFixed(1)),
    p99Ms: Number(pick(99).toFixed(1)),
    maxMs: Number((sorted[sorted.length - 1] || 0).toFixed(1)),
  };
};

const tallyStatuses = (results) => {
  const map = {};
  for (const r of results) {
    const key = r.networkError ? `NET_ERR:${r.networkError}` : String(r.status);
    map[key] = (map[key] || 0) + 1;
  }
  return map;
};

async function runComprehensiveStressTest() {
  const server = http.createServer(app);
  const io = initSocket(server);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const BASE_URL = `http://127.0.0.1:${port}`;

  console.log("\n================================================================");
  console.log("  MEDICORE COMPREHENSIVE MULTI-VECTOR STRESS & WEAK-POINT SUITE");
  console.log(`  Ephemeral Server: ${BASE_URL}`);
  console.log("================================================================\n");

  const tempUserIds = [];
  const tempPatientIds = [];
  const tempSlotIds = [];
  const tempInvoiceIds = [];
  const tempAppointmentIds = [];

  try {
    const [branches, doctors, adminUser, financeUser, frontDeskUser] =
      await Promise.all([
        prisma.branch.findMany({ where: { isActive: true }, take: 3 }),
        prisma.doctorProfile.findMany({
          where: { isVerified: true },
          take: 3,
        }),
        prisma.user.findUnique({ where: { email: "admin@medicore.com" } }),
        prisma.user.findUnique({
          where: { email: "finance.uttara@medicore.com" },
        }),
        prisma.user.findUnique({
          where: { email: "frontdesk.uttara@medicore.com" },
        }),
      ]);

    const adminToken = generateTokens(adminUser).accessToken;
    const financeToken = generateTokens(financeUser).accessToken;
    const frontDeskToken = generateTokens(frontDeskUser).accessToken;

    // ------------------------------------------------------------
    // SETUP: 10 shared slots + 60 virtual contenders (6x contention)
    // ------------------------------------------------------------
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const doctor = doctors[i % doctors.length];
      const branch = branches[i % branches.length];
      const h = String(9 + Math.floor(i / 4)).padStart(2, "0");
      const m = String((i % 4) * 15).padStart(2, "0");
      const endM = String(((i % 4) + 1) * 15).padStart(2, "0");
      const endH = endM === "60" ? String(Number(h) + 1).padStart(2, "0") : h;
      const finalEndM = endM === "60" ? "00" : endM;

      const slot = await prisma.appointmentSlot.create({
        data: {
          doctorId: doctor.id,
          branchId: branch.id,
          slotDate: STRESS_DATE_UTC,
          startTime: `${h}:${m}`,
          endTime: `${endH}:${finalEndM}`,
          serialNumber: 100 + i,
          status: "AVAILABLE",
        },
      });
      slots.push(slot);
      tempSlotIds.push(slot.id);
    }

    const totalContenders = 60;
    const patients = [];
    for (let offset = 0; offset < totalContenders; offset += 15) {
      const created = await Promise.all(
        Array.from({ length: Math.min(15, totalContenders - offset) }).map(
          async (_, idx) => {
            const globalIdx = offset + idx + 1;
            const suffix = crypto.randomBytes(3).toString("hex");
            const uniquePhoneTail = `${String(globalIdx).padStart(2, "0")}${String(Date.now()).slice(-4)}${String(idx).padStart(2, "0")}`;
            return prisma.user.create({
              data: {
                fullName: `Stress Contender ${globalIdx}`,
                email: `str.contender.${globalIdx}.${suffix}@medicore.test`,
                phone: `+88013${uniquePhoneTail}`,
                passwordHash: "$2a$10$stressdummy0000000000000000000000000000000000",
                role: "PATIENT",
                status: "ACTIVE",
                patientProfile: {
                  create: {
                    patientCode: `MC-STW-${globalIdx}-${suffix.toUpperCase()}`,
                  },
                },
              },
              include: { patientProfile: true },
            });
          }
        )
      );

      for (const u of created) {
        tempUserIds.push(u.id);
        tempPatientIds.push(u.patientProfile.id);
        patients.push({
          userId: u.id,
          patientId: u.patientProfile.id,
          patientCode: u.patientProfile.patientCode,
          token: generateTokens(u).accessToken,
        });
      }
    }

    // ------------------------------------------------------------
    // WAVE 1: 60 PARALLEL BOOKINGS OVER 10 SLOTS (ROW LOCK TEST)
    // ------------------------------------------------------------
    console.log("[WAVE 1] Firing 60 concurrent slot bookings across 10 shared slots...");
    const w1Start = performance.now();
    const w1Res = await Promise.all(
      patients.map((pt, idx) =>
        timedRequest(`${BASE_URL}/api/v1/appointments/book`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${pt.token}`,
          },
          body: JSON.stringify({
            slotId: slots[idx % slots.length].id,
            chiefComplaint: `Stress Wave 1 #${idx + 1}`,
          }),
        })
      )
    );
    const w1Sec = (performance.now() - w1Start) / 1000;
    const dbBookedCount = await prisma.appointment.count({
      where: { slotId: { in: tempSlotIds }, status: "BOOKED" },
    });
    const winningApts = w1Res
      .filter((r) => r.status === 201)
      .map((r) => r.body?.data?.appointment?.id)
      .filter(Boolean);
    tempAppointmentIds.push(...winningApts);

    console.log("  Statuses     :", tallyStatuses(w1Res));
    console.log("  Throughput   :", `${(w1Res.length / w1Sec).toFixed(1)} req/s (${w1Sec.toFixed(2)}s)`);
    console.log("  Latency (ms) :", summarizeLatencies(w1Res));
    console.log(`  DB Booked    : ${dbBookedCount} / expected ${slots.length}\n`);

    // ------------------------------------------------------------
    // WAVE 2: 12 CONCURRENT PAYMENTS ON SAME BDT 2000 INVOICE
    // ------------------------------------------------------------
    const payInvRes = await timedRequest(`${BASE_URL}/api/v1/billing/invoices`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
      },
      body: JSON.stringify({
        patientId: patients[0].patientId,
        branchId: financeUser.branchId,
        items: [
          {
            itemType: "OTHER",
            description: "Wave 2 Concurrency Stress Bill",
            quantity: 1,
            unitPrice: 2000,
          },
        ],
      }),
    });
    const payInvoiceId = payInvRes.body.data.id;
    tempInvoiceIds.push(payInvoiceId);

    console.log("[WAVE 2] Firing 12 simultaneous BDT 1,000 payments on single BDT 2,000 invoice...");
    const w2Start = performance.now();
    const w2Res = await Promise.all(
      Array.from({ length: 12 }).map(() =>
        timedRequest(`${BASE_URL}/api/v1/billing/invoices/${payInvoiceId}/pay`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${frontDeskToken}`,
          },
          body: JSON.stringify({ amount: 1000, channel: "CASH" }),
        })
      )
    );
    const w2Sec = (performance.now() - w2Start) / 1000;
    const payInvAfter = await prisma.invoice.findUnique({
      where: { id: payInvoiceId },
    });
    console.log("  Statuses     :", tallyStatuses(w2Res));
    console.log("  Throughput   :", `${(w2Res.length / w2Sec).toFixed(1)} req/s`);
    console.log("  Latency (ms) :", summarizeLatencies(w2Res));
    console.log(
      `  Ledger Final : paid=${payInvAfter.paidAmount}, due=${payInvAfter.dueAmount}, status=${payInvAfter.status}\n`
    );

    // ------------------------------------------------------------
    // WAVE 3: 8 CONCURRENT PAYMENTS WITH SAME IDEMPOTENCY KEY
    // ------------------------------------------------------------
    const idemInvRes = await timedRequest(`${BASE_URL}/api/v1/billing/invoices`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
      },
      body: JSON.stringify({
        patientId: patients[1].patientId,
        branchId: financeUser.branchId,
        items: [
          {
            itemType: "OTHER",
            description: "Wave 3 Idempotency Storm",
            quantity: 1,
            unitPrice: 1000,
          },
        ],
      }),
    });
    const idemInvoiceId = idemInvRes.body.data.id;
    tempInvoiceIds.push(idemInvoiceId);

    const stormIdemKey = `stress-idem-${Date.now()}`;
    console.log("[WAVE 3] Firing 8 simultaneous payments sharing identical idempotencyKey...");
    const w3Res = await Promise.all(
      Array.from({ length: 8 }).map(() =>
        timedRequest(`${BASE_URL}/api/v1/billing/invoices/${idemInvoiceId}/pay`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${frontDeskToken}`,
          },
          body: JSON.stringify({
            amount: 500,
            channel: "MFS_COUNTER",
            idempotencyKey: stormIdemKey,
          }),
        })
      )
    );
    const idemInvAfter = await prisma.invoice.findUnique({
      where: { id: idemInvoiceId },
    });
    console.log("  Statuses     :", tallyStatuses(w3Res));
    console.log("  Latency (ms) :", summarizeLatencies(w3Res));
    console.log(
      `  Ledger Final : paid=${idemInvAfter.paidAmount}, expected=500 (clean replay verification)\n`
    );

    // ------------------------------------------------------------
    // WAVE 4: 10 CONCURRENT REFUNDS + 15 OPTIMISTIC LOCK UPDATES
    // ------------------------------------------------------------
    const refInvRes = await timedRequest(`${BASE_URL}/api/v1/billing/invoices`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
      },
      body: JSON.stringify({
        patientId: patients[2].patientId,
        branchId: financeUser.branchId,
        items: [
          {
            itemType: "OTHER",
            description: "Wave 4 Refund Storm",
            quantity: 1,
            unitPrice: 1500,
          },
        ],
      }),
    });
    const refInvoiceId = refInvRes.body.data.id;
    tempInvoiceIds.push(refInvoiceId);

    await timedRequest(`${BASE_URL}/api/v1/billing/invoices/${refInvoiceId}/pay`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${financeToken}`,
      },
      body: JSON.stringify({ amount: 1500, channel: "CARD_POS" }),
    });

    console.log("[WAVE 4A] Firing 10 simultaneous BDT 500 refunds on BDT 1,500 invoice...");
    const w4aRes = await Promise.all(
      Array.from({ length: 10 }).map(() =>
        timedRequest(`${BASE_URL}/api/v1/billing/invoices/${refInvoiceId}/refund`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${financeToken}`,
          },
          body: JSON.stringify({
            amount: 500,
            channel: "CASH",
            reason: "Concurrent stress refund",
          }),
        })
      )
    );
    const refInvAfter = await prisma.invoice.findUnique({
      where: { id: refInvoiceId },
    });
    console.log("  Refund Statuses:", tallyStatuses(w4aRes));
    console.log(
      `  Refund Ledger  : refunded=${refInvAfter.refundedAmount}, status=${refInvAfter.status}\n`
    );

    const uttaraWinningRes = w1Res.find(
      (r) =>
        r.status === 201 &&
        r.body?.data?.appointment?.branchId === frontDeskUser.branchId
    );
    const targetAptId = uttaraWinningRes?.body?.data?.appointment?.id || winningApts[0];
    const targetToken = uttaraWinningRes ? frontDeskToken : adminToken;
    console.log("[WAVE 4B] Firing 15 simultaneous CHECKED_IN status updates with version=1...");
    const w4bRes = await Promise.all(
      Array.from({ length: 15 }).map(() =>
        timedRequest(`${BASE_URL}/api/v1/appointments/${targetAptId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${targetToken}`,
          },
          body: JSON.stringify({ status: "CHECKED_IN", version: 1 }),
        })
      )
    );
    console.log("  OCC Statuses   :", tallyStatuses(w4bRes), "(strictly 1 x 200, 14 x 409)\n");

    // ------------------------------------------------------------
    // WAVE 5: 120 CONCURRENT MIXED READ / SEARCH / ANALYTICS STORM
    // ------------------------------------------------------------
    console.log("[WAVE 5] Firing 120 concurrent reads (Doctors, Slots, Queue, Patient Search, Analytics, Billing)...");
    const w5Start = performance.now();
    const w5Res = await Promise.all(
      Array.from({ length: 120 }).map((_, i) => {
        const doc = doctors[i % doctors.length];
        const br = branches[i % branches.length];
        const pt = patients[i % patients.length];
        const mod = i % 6;

        if (mod === 0) {
          return timedRequest(`${BASE_URL}/api/v1/appointments/doctors`);
        }
        if (mod === 1) {
          return timedRequest(
            `${BASE_URL}/api/v1/appointments/slots?doctorId=${doc.id}&date=${STRESS_DATE_STR}`
          );
        }
        if (mod === 2) {
          return timedRequest(
            `${BASE_URL}/api/v1/appointments/queue?branchId=${br.id}&doctorId=${doc.id}&date=${STRESS_DATE_STR}`,
            { headers: { Authorization: `Bearer ${pt.token}` } }
          );
        }
        if (mod === 3) {
          return timedRequest(
            `${BASE_URL}/api/v1/appointments/patients/search?q=Rafiq`,
            { headers: { Authorization: `Bearer ${frontDeskToken}` } }
          );
        }
        if (mod === 4) {
          return timedRequest(`${BASE_URL}/api/v1/admin/analytics`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
        }
        return timedRequest(`${BASE_URL}/api/v1/billing/summary`, {
          headers: { Authorization: `Bearer ${financeToken}` },
        });
      })
    );
    const w5Sec = (performance.now() - w5Start) / 1000;
    console.log("  Statuses     :", tallyStatuses(w5Res));
    console.log("  Throughput   :", `${(w5Res.length / w5Sec).toFixed(1)} req/s (${w5Sec.toFixed(2)}s)`);
    console.log("  Latency (ms) :", summarizeLatencies(w5Res));

    // ------------------------------------------------------------
    // WAVE 7: EXTREME CONNECTION POOL & TRANSACTION SATURATION PROBE
    //   Reuses existing 60 patients firing 60 bookings on 15 new slots
    //   PLUS 100 heavy analytics/billing summary reads AT THE EXACT SAME TIME (160 concurrent requests)
    // ------------------------------------------------------------
    const wave7Slots = [];
    for (let i = 0; i < 15; i++) {
      const doctor = doctors[i % doctors.length];
      const branch = branches[i % branches.length];
      const h = String(14 + Math.floor(i / 4)).padStart(2, "0");
      const m = String((i % 4) * 15).padStart(2, "0");
      const endM = String(((i % 4) + 1) * 15).padStart(2, "0");
      const endH = endM === "60" ? String(Number(h) + 1).padStart(2, "0") : h;
      const finalEndM = endM === "60" ? "00" : endM;
      const slot = await prisma.appointmentSlot.create({
        data: {
          doctorId: doctor.id,
          branchId: branch.id,
          slotDate: new Date("2027-09-12T00:00:00.000Z"),
          startTime: `${h}:${m}`,
          endTime: `${endH}:${finalEndM}`,
          serialNumber: 200 + i,
          status: "AVAILABLE",
        },
      });
      wave7Slots.push(slot);
      tempSlotIds.push(slot.id);
    }

    console.log("\n[WAVE 7] Extreme Pool Saturation: 60 bookings + 100 analytics/summary reads simultaneously (160 concurrent)...");
    const w7Start = performance.now();
    const w7BookingPromises = patients.map((pt, idx) =>
      timedRequest(`${BASE_URL}/api/v1/appointments/book`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${pt.token}`,
        },
        body: JSON.stringify({ slotId: wave7Slots[idx % wave7Slots.length].id }),
      })
    );
    const w7ReadPromises = Array.from({ length: 100 }).map((_, idx) =>
      idx % 2 === 0
        ? timedRequest(`${BASE_URL}/api/v1/admin/analytics`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          })
        : timedRequest(`${BASE_URL}/api/v1/billing/summary`, {
            headers: { Authorization: `Bearer ${financeToken}` },
          })
    );
    const w7Res = await Promise.all([...w7BookingPromises, ...w7ReadPromises]);
    const w7Sec = (performance.now() - w7Start) / 1000;
    const w7BookOnly = w7Res.slice(0, patients.length);
    const w7ReadOnly = w7Res.slice(patients.length);
    const w7WinningApts = w7BookOnly
      .filter((r) => r.status === 201)
      .map((r) => r.body?.data?.appointment?.id)
      .filter(Boolean);
    tempAppointmentIds.push(...w7WinningApts);

    console.log("  Booking Statuses :", tallyStatuses(w7BookOnly));
    console.log("  Read Statuses    :", tallyStatuses(w7ReadOnly));
    console.log("  Throughput       :", `${(w7Res.length / w7Sec).toFixed(1)} req/s (${w7Sec.toFixed(2)}s)`);
    console.log("  Latency (ms)     :", summarizeLatencies(w7Res));

    // ------------------------------------------------------------
    // WAVE 6: ISOLATED RATE LIMITER THRESHOLD CHECK
    // ------------------------------------------------------------
    const rlApp = express();
    const prevDisable = process.env.DISABLE_RATE_LIMIT;
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.DISABLE_RATE_LIMIT = "false";
    process.env.NODE_ENV = "production";
    rlApp.use(
      "/rl-probe",
      createRateLimiter({ windowMs: 60000, max: 25, message: "RL exceeded" }),
      (_req, res) => res.json({ ok: true })
    );
    const rlServer = http.createServer(rlApp);
    await new Promise((r) => rlServer.listen(0, "127.0.0.1", r));
    const rlPort = rlServer.address().port;
    const rlResults = await Promise.all(
      Array.from({ length: 30 }).map(() =>
        timedRequest(`http://127.0.0.1:${rlPort}/rl-probe`)
      )
    );
    rlServer.close();
    process.env.DISABLE_RATE_LIMIT = prevDisable;
    process.env.NODE_ENV = prevNodeEnv;
    console.log("\n[WAVE 6] Rate-Limiter Probe (max=25, 30 concurrent):", tallyStatuses(rlResults));

    // Overall summary
    const allWaveResponses = [
      ...w1Res,
      ...w2Res,
      ...w3Res,
      ...w4aRes,
      ...w4bRes,
      ...w5Res,
      ...w7Res,
    ];
    const fiveHundreds = allWaveResponses.filter(
      (r) => r.status >= 500 || r.networkError
    );
    console.log("\n================================================================");
    console.log(`  Total Requests Executed : ${allWaveResponses.length + rlResults.length}`);
    console.log(`  5xx / Network Failures  : ${fiveHundreds.length}`);
    console.log("================================================================\n");
  } finally {
    console.log("[CLEANUP] Cleaning temporary stress-test database records...");
    const linkedInvoices = await prisma.invoice.findMany({
      where: {
        OR: [
          { id: { in: tempInvoiceIds } },
          { patientId: { in: tempPatientIds } },
          { appointmentId: { in: tempAppointmentIds } },
        ],
      },
      select: { id: true },
    });
    const allInvIds = Array.from(
      new Set([...tempInvoiceIds, ...linkedInvoices.map((i) => i.id)])
    );

    if (allInvIds.length > 0) {
      await prisma.paymentTransaction.deleteMany({
        where: { invoiceId: { in: allInvIds } },
      });
      await prisma.invoiceItem.deleteMany({
        where: { invoiceId: { in: allInvIds } },
      });
      await prisma.invoice.deleteMany({
        where: { id: { in: allInvIds } },
      });
    }

    await prisma.appointment.deleteMany({
      where: {
        OR: [
          { slotId: { in: tempSlotIds } },
          { patientId: { in: tempPatientIds } },
        ],
      },
    });
    await prisma.appointmentSlot.deleteMany({
      where: { id: { in: tempSlotIds } },
    });
    await prisma.notification.deleteMany({
      where: { userId: { in: tempUserIds } },
    });
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: tempUserIds } },
          { entityId: { in: [...allInvIds, ...tempAppointmentIds] } },
        ],
      },
    });
    await prisma.patientProfile.deleteMany({
      where: { id: { in: tempPatientIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: tempUserIds } },
    });

    await io.close();
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    console.log("[CLEANUP] Server closed and DB cleaned.\n");
  }
}

runComprehensiveStressTest().catch((err) => {
  console.error("[STRESS TEST CRASHED]", err);
  process.exit(1);
});
