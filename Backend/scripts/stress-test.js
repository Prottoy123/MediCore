import "dotenv/config";
import crypto from "crypto";
import prisma from "../src/config/prisma.config.js";
import { generateTokens } from "../src/utils/token.js";

const BASE_URL = process.env.STRESS_BASE_URL || "http://localhost:5000";
const STRESS_DATE_STR = "2027-07-01";
const STRESS_DATE_UTC = new Date(`${STRESS_DATE_STR}T00:00:00.000Z`);
const SLOTS_PER_DOCTOR = 5; // 3 doctors x 5 slots = 15 contested slots
const CONTENDERS_PER_SLOT = 3; // 15 x 3 = 45 parallel booking requests

// Timed fetch wrapper using native Node 18+ fetch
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

// Calculate latency percentiles (Min, Avg, P50, P95, Max)
const summarizeLatencies = (results) => {
  const sorted = results.map((r) => r.durationMs).sort((a, b) => a - b);
  const count = sorted.length || 1;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pickPercentile = (p) =>
    sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ||
    0;

  return {
    minMs: Number((sorted[0] || 0).toFixed(1)),
    avgMs: Number((sum / count).toFixed(1)),
    p50Ms: Number(pickPercentile(50).toFixed(1)),
    p95Ms: Number(pickPercentile(95).toFixed(1)),
    maxMs: Number((sorted[sorted.length - 1] || 0).toFixed(1)),
  };
};

async function runStressTest() {
  console.log("\n==========================================================");
  console.log("  MEDICORE MULTI-DOCTOR & MULTI-PATIENT STRESS TEST");
  console.log(`  Target Server: ${BASE_URL}`);
  console.log("==========================================================\n");

  // 0. Health check so we fail fast if backend server is not running
  const health = await timedRequest(`${BASE_URL}/health`);
  if (health.status !== 200) {
    console.error(
      `[ERROR] Server is not reachable at ${BASE_URL}/health. Start the server first (with DISABLE_RATE_LIMIT=true).`
    );
    process.exit(1);
  }

  const tempUserIds = [];
  const tempPatientIds = [];
  const tempSlotIds = [];

  try {
    // 1. Load seeded branches, doctors, and admin token
    const [branches, doctors, adminUser] = await Promise.all([
      prisma.branch.findMany({ where: { isActive: true }, take: 3 }),
      prisma.doctorProfile.findMany({
        where: { isVerified: true },
        include: { user: { select: { fullName: true } } },
        take: 3,
      }),
      prisma.user.findUnique({ where: { email: "admin@medicore.com" } }),
    ]);

    if (branches.length < 3 || doctors.length < 3 || !adminUser) {
      throw new Error(
        "Database must be seeded with at least 3 branches, 3 doctors, and admin@medicore.com."
      );
    }

    const adminToken = generateTokens(adminUser).accessToken;

    // 2. Provision 15 contested slots (3 doctors across 3 branches x 5 slots each)
    console.log(
      `[SETUP] Creating ${doctors.length * SLOTS_PER_DOCTOR} slots across ${doctors.length} doctors & ${branches.length} branches...`
    );

    const createdSlots = [];
    for (let d = 0; d < doctors.length; d++) {
      const doctor = doctors[d];
      const branch = branches[d];

      for (let s = 1; s <= SLOTS_PER_DOCTOR; s++) {
        const startMin = 10 * 60 + (s - 1) * 15;
        const endMin = startMin + 15;
        const fmt = (m) =>
          `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(
            m % 60
          ).padStart(2, "0")}`;

        const slot = await prisma.appointmentSlot.create({
          data: {
            doctorId: doctor.id,
            branchId: branch.id,
            slotDate: STRESS_DATE_UTC,
            startTime: fmt(startMin),
            endTime: fmt(endMin),
            serialNumber: s,
            status: "AVAILABLE",
          },
        });
        createdSlots.push(slot);
        tempSlotIds.push(slot.id);
      }
    }

    // 3. Provision 45 virtual patients (in small batches of 15 to avoid setup spikes)
    const totalPatients = createdSlots.length * CONTENDERS_PER_SLOT;
    console.log(`[SETUP] Provisioning ${totalPatients} virtual patients...`);

    const virtualPatients = [];
    for (let offset = 0; offset < totalPatients; offset += 15) {
      const batch = [];
      for (let i = offset; i < Math.min(offset + 15, totalPatients); i++) {
        const suffix = crypto.randomBytes(3).toString("hex");
        batch.push(
          prisma.user.create({
            data: {
              fullName: `Stress Patient ${i + 1}`,
              email: `stress.pt.${i + 1}.${suffix}@medicore.test`,
              phone: `+88018${String(10000000 + i * 137).slice(0, 8)}`,
              passwordHash: "$2a$10$stressdummyhash0000000000000000000000000000000",
              role: "PATIENT",
              status: "ACTIVE",
              patientProfile: {
                create: {
                  patientCode: `MC-STR-${i + 1}-${suffix.toUpperCase()}`,
                },
              },
            },
            include: { patientProfile: true },
          })
        );
      }

      const createdBatch = await Promise.all(batch);
      for (const u of createdBatch) {
        tempUserIds.push(u.id);
        tempPatientIds.push(u.patientProfile.id);
        virtualPatients.push({
          userId: u.id,
          patientId: u.patientProfile.id,
          token: generateTokens(u).accessToken,
        });
      }
    }

    // ============================================================
    // WAVE 1: PARALLEL MULTI-DOCTOR BOOKING CONTENTION STORM
    // ============================================================
    console.log(
      `\n[WAVE 1] Firing ${totalPatients} concurrent bookings across ${createdSlots.length} shared slots (${CONTENDERS_PER_SLOT} patients per slot)...`
    );

    const wave1Start = performance.now();
    const bookingPromises = virtualPatients.map((vp, idx) => {
      const targetSlot = createdSlots[idx % createdSlots.length];
      return timedRequest(`${BASE_URL}/api/v1/appointments/book`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${vp.token}`,
        },
        body: JSON.stringify({
          slotId: targetSlot.id,
          chiefComplaint: `Stress load checkup #${idx + 1}`,
        }),
      });
    });

    const wave1Results = await Promise.all(bookingPromises);
    const wave1ElapsedSec = (performance.now() - wave1Start) / 1000;

    const w1Counts = {};
    for (const r of wave1Results) {
      const key = r.networkError ? "NETWORK_ERR" : String(r.status);
      w1Counts[key] = (w1Counts[key] || 0) + 1;
    }
    const w1Latency = summarizeLatencies(wave1Results);

    // Direct PostgreSQL Double-Booking Integrity Verification
    const activeAppointmentsPerSlot = await prisma.appointment.groupBy({
      by: ["slotId"],
      where: { slotId: { in: tempSlotIds }, status: "BOOKED" },
      _count: { id: true },
    });

    const doubleBookedSlots = activeAppointmentsPerSlot.filter(
      (row) => row._count.id > 1
    );
    const totalBookedInDb = activeAppointmentsPerSlot.reduce(
      (sum, row) => sum + row._count.id,
      0
    );

    // ============================================================
    // WAVE 2: MIXED OPERATIONAL & LIVE QUEUE READ STORM (60 REQS)
    // ============================================================
    console.log(
      "[WAVE 2] Firing 60 concurrent mixed reads (Doctors, Slots, Live Queues, Admin Analytics)..."
    );

    const wave2Start = performance.now();
    const mixedPromises = [];

    for (let i = 0; i < 60; i++) {
      const doc = doctors[i % doctors.length];
      const br = branches[i % branches.length];
      const vp = virtualPatients[i % virtualPatients.length];

      if (i % 4 === 0) {
        mixedPromises.push(
          timedRequest(`${BASE_URL}/api/v1/appointments/doctors`)
        );
      } else if (i % 4 === 1) {
        mixedPromises.push(
          timedRequest(
            `${BASE_URL}/api/v1/appointments/slots?doctorId=${doc.id}&date=${STRESS_DATE_STR}`
          )
        );
      } else if (i % 4 === 2) {
        mixedPromises.push(
          timedRequest(
            `${BASE_URL}/api/v1/appointments/queue?branchId=${br.id}&doctorId=${doc.id}&date=${STRESS_DATE_STR}`,
            { headers: { Authorization: `Bearer ${vp.token}` } }
          )
        );
      } else {
        mixedPromises.push(
          timedRequest(`${BASE_URL}/api/v1/admin/analytics`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          })
        );
      }
    }

    const wave2Results = await Promise.all(mixedPromises);
    const wave2ElapsedSec = (performance.now() - wave2Start) / 1000;

    const w2Counts = {};
    for (const r of wave2Results) {
      const key = r.networkError ? "NETWORK_ERR" : String(r.status);
      w2Counts[key] = (w2Counts[key] || 0) + 1;
    }
    const w2Latency = summarizeLatencies(wave2Results);

    // ============================================================
    // FINAL REPORT OUTPUT
    // ============================================================
    const rateLimitedCount = (w1Counts["429"] || 0) + (w2Counts["429"] || 0);
    const serverErrorsCount = [...wave1Results, ...wave2Results].filter(
      (r) => r.status >= 500 || r.networkError
    ).length;

    console.log("\n------------------ STRESS TEST SUMMARY -------------------");
    console.log("Wave 1 (45 Parallel Contested Bookings across 15 Slots):");
    console.log("  Status Codes  :", w1Counts);
    console.log("  Elapsed       :", `${wave1ElapsedSec.toFixed(2)}s (${(wave1Results.length / wave1ElapsedSec).toFixed(1)} req/s)`);
    console.log("  Latency (ms)  :", w1Latency);
    console.log("  DB Verification:");
    console.log(`    - Expected Booked Slots : ${createdSlots.length}`);
    console.log(`    - Actual Booked in DB   : ${totalBookedInDb}`);
    console.log(`    - Double-Booked Slots   : ${doubleBookedSlots.length}`);

    console.log("\nWave 2 (60 Concurrent Mixed Clinical & Analytics Reads):");
    console.log("  Status Codes  :", w2Counts);
    console.log("  Elapsed       :", `${wave2ElapsedSec.toFixed(2)}s (${(wave2Results.length / wave2ElapsedSec).toFixed(1)} req/s)`);
    console.log("  Latency (ms)  :", w2Latency);

    if (rateLimitedCount > 0) {
      console.log(
        `\n[WARN] ${rateLimitedCount} requests hit 429 Rate Limit. Restart server with DISABLE_RATE_LIMIT=true for full DB stress testing.`
      );
    }

    const passed =
      doubleBookedSlots.length === 0 &&
      totalBookedInDb === createdSlots.length &&
      serverErrorsCount === 0 &&
      rateLimitedCount === 0;

    console.log("\n==========================================================");
    console.log(
      passed
        ? "  VERDICT: PASS (0 Double Bookings, 0 Server 5xx Errors)"
        : "  VERDICT: CHECK WARNINGS / ERRORS ABOVE"
    );
    console.log("==========================================================\n");
  } finally {
    // 4. Clean up all temporary stress-test records so demo DB stays spotless
    console.log("[CLEANUP] Removing temporary stress-test records...");

    const stressInvoices = await prisma.invoice.findMany({
      where: { patientId: { in: tempPatientIds } },
      select: { id: true },
    });
    const invoiceIds = stressInvoices.map((i) => i.id);

    if (invoiceIds.length > 0) {
      await prisma.paymentTransaction.deleteMany({
        where: { invoiceId: { in: invoiceIds } },
      });
      await prisma.invoiceItem.deleteMany({
        where: { invoiceId: { in: invoiceIds } },
      });
      await prisma.invoice.deleteMany({
        where: { id: { in: invoiceIds } },
      });
    }

    await prisma.appointment.deleteMany({
      where: { slotId: { in: tempSlotIds } },
    });
    await prisma.appointmentSlot.deleteMany({
      where: { id: { in: tempSlotIds } },
    });
    await prisma.notification.deleteMany({
      where: { userId: { in: tempUserIds } },
    });
    await prisma.auditLog.deleteMany({
      where: { actorId: { in: tempUserIds } },
    });
    await prisma.patientProfile.deleteMany({
      where: { id: { in: tempPatientIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: tempUserIds } },
    });

    await prisma.$disconnect();
    console.log("[CLEANUP] Done.\n");
  }
}

runStressTest().catch((err) => {
  console.error("[STRESS TEST FAILED]", err);
  process.exit(1);
});
