import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import {
  cleanupTestEntities,
  createTempPatient,
  getSeededAuth,
} from "./helpers/testUtils.js";

describe("Security Boundary, Validation Edge Cases & Concurrency Probes", () => {
  const createdUserIds = [];
  const createdPatientProfileIds = [];
  const createdInvoiceIds = [];
  const createdOrderIds = [];

  let uttaraBranch;
  let cbcTest;
  let hqAdmin;
  let financeStaff;
  let frontDeskStaff;
  let labStaff;
  let drFarhana;
  let drMahmud;
  let tempPatient;

  beforeAll(async () => {
    uttaraBranch = await prisma.branch.findUnique({
      where: { code: "MC-DHK-UTT" },
    });
    cbcTest = await prisma.diagnosticTest.findUnique({
      where: { code: "CBC-01" },
    });
    hqAdmin = await getSeededAuth("admin@medicore.com");
    financeStaff = await getSeededAuth("finance.uttara@medicore.com");
    frontDeskStaff = await getSeededAuth("frontdesk.uttara@medicore.com");
    labStaff = await getSeededAuth("lab.uttara@medicore.com");
    drFarhana = await getSeededAuth("doctor.farhana@medicore.com");
    drMahmud = await getSeededAuth("doctor.mahmud@medicore.com");

    tempPatient = await createTempPatient("edge");
    createdUserIds.push(tempPatient.user.id);
    createdPatientProfileIds.push(tempPatient.patientProfile.id);
  });

  afterAll(async () => {
    await cleanupTestEntities({
      userIds: createdUserIds,
      patientProfileIds: createdPatientProfileIds,
      invoiceIds: createdInvoiceIds,
      orderIds: createdOrderIds,
    });
    await prisma.$disconnect();
  });

  test("Probe 1: Numeric coercion / overflow payloads on billing endpoints (empty string, null, 1e308)", async () => {
    const invRes = await request(app)
      .post("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        branchId: uttaraBranch.id,
        items: [
          {
            itemType: "OTHER",
            description: "Consultation Misc Fee",
            quantity: 1,
            unitPrice: 1000,
          },
        ],
        discountAmount: 200,
        discountReason: "Initial discount",
      });

    expect(invRes.status).toBe(201);
    const inv = invRes.body.data;
    createdInvoiceIds.push(inv.id);

    // Probe empty string discountAmount: "" -> Number("") === 0!
    // Bug check: does empty string silently wipe out the BDT 200 discount instead of failing 400?
    const blankDiscount = await request(app)
      .patch(`/api/v1/billing/invoices/${inv.id}/discount`)
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        discountAmount: "",
        reason: "Testing blank string",
        version: inv.version,
      });

    // Probe Decimal(10, 2) overflow: unitPrice = 1e12 (> 99,999,999.99)
    const overflowInvoice = await request(app)
      .post("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        branchId: uttaraBranch.id,
        items: [
          {
            itemType: "OTHER",
            description: "Overflow price",
            quantity: 1,
            unitPrice: 100000000000,
          },
        ],
      });

    // Record exact findings cleanly for audit visibility
    console.log("[EDGE PROBE 1]", {
      blankDiscountStatus: blankDiscount.status,
      blankDiscountNewAmount: blankDiscount.body?.data?.discountAmount,
      overflowInvoiceStatus: overflowInvoice.status,
      overflowInvoiceMessage: overflowInvoice.body?.message,
    });

    // If overflow created a record unexpectedly, clean it up
    if (overflowInvoice.status === 201 && overflowInvoice.body?.data?.id) {
      createdInvoiceIds.push(overflowInvoice.body.data.id);
    }

    // Must not crash with unhandled exception; blank string / overflow should cleanly reject 400
    expect(blankDiscount.status).toBe(400);
    expect(overflowInvoice.status).toBe(400);
  });

  test("Probe 2: UnitPrice: null silently treated as 0 vs rejected (400)", async () => {
    const nullPrice = await request(app)
      .post("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        branchId: uttaraBranch.id,
        items: [
          {
            itemType: "OTHER",
            description: "Null unit price item",
            quantity: 1,
            unitPrice: null,
          },
        ],
      });

    console.log("[EDGE PROBE 2] null unitPrice status:", nullPrice.status);
    if (nullPrice.status === 201 && nullPrice.body?.data?.id) {
      createdInvoiceIds.push(nullPrice.body.data.id);
    }
    expect(nullPrice.status).toBe(400);
  });

  test("Probe 3: Concurrent identical idempotencyKey payment requests must NEVER double-charge", async () => {
    const createRes = await request(app)
      .post("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        branchId: uttaraBranch.id,
        items: [
          {
            itemType: "OTHER",
            description: "Concurrent Idempotency Probe",
            quantity: 1,
            unitPrice: 1500,
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const invId = createRes.body.data.id;
    createdInvoiceIds.push(invId);

    const sharedKey = `race-idem-${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 6 }).map(() =>
        request(app)
          .post(`/api/v1/billing/invoices/${invId}/pay`)
          .set("Authorization", `Bearer ${frontDeskStaff.token}`)
          .send({
            amount: 500,
            channel: "CASH",
            idempotencyKey: sharedKey,
          })
      )
    );

    const statuses = results.map((r) => r.status);
    console.log("[EDGE PROBE 3] Concurrent same idempotencyKey statuses:", statuses);

    // Must never charge more than once in DB and must never throw 500
    const dbInvoice = await prisma.invoice.findUnique({ where: { id: invId } });
    expect(Number(dbInvoice.paidAmount)).toBe(500);
    expect(statuses.filter((s) => s >= 500).length).toBe(0);
    // Ideal: every caller gets 201 (first) or 200 idempotentReplay (rest), zero 409 P2002 error leaks!
    expect(statuses.filter((s) => s === 201).length).toBe(1);
    expect(statuses.filter((s) => s === 200).length).toBe(5);
  });

  test("Probe 4: LAB and FINANCE staff should NOT read clinical notes / appointments via /appointments/my or /queue", async () => {
    const labMy = await request(app)
      .get("/api/v1/appointments/my")
      .set("Authorization", `Bearer ${labStaff.token}`);
    const financeQueue = await request(app)
      .get("/api/v1/appointments/queue")
      .query({
        branchId: uttaraBranch.id,
        doctorId: drFarhana.user.doctorProfile.id,
      })
      .set("Authorization", `Bearer ${financeStaff.token}`);

    console.log("[EDGE PROBE 4] LAB /my status:", labMy.status, "FINANCE /queue status:", financeQueue.status);
    expect(labMy.status).toBe(403);
    expect(financeQueue.status).toBe(403);
  });

  test("Probe 5: Invalid enum status filter & invalid ID params return clean 400 / 404 (no 500)", async () => {
    const [badStatus, badInvoiceId, badOrderId] = await Promise.all([
      request(app)
        .get("/api/v1/appointments/my")
        .query({ status: "TOTALLY_FAKE_STATUS" })
        .set("Authorization", `Bearer ${tempPatient.token}`),
      request(app)
        .get("/api/v1/billing/invoices/non-existent-id-12345")
        .set("Authorization", `Bearer ${financeStaff.token}`),
      request(app)
        .get("/api/v1/diagnostics/orders/non-existent-id-12345")
        .set("Authorization", `Bearer ${labStaff.token}`),
    ]);

    expect(badStatus.status).toBe(400);
    expect(badInvoiceId.status).toBe(404);
    expect(badOrderId.status).toBe(404);
  });

  test("Probe 6: Doctor rejecting lab order without clinicalRemarks < 5 chars returns 400, valid REJECT moves PENDING_APPROVAL -> IN_LAB", async () => {
    const ordRes = await request(app)
      .post("/api/v1/diagnostics/orders")
      .set("Authorization", `Bearer ${frontDeskStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        testId: cbcTest.id,
        branchId: uttaraBranch.id,
      });
    expect(ordRes.status).toBe(201);
    const orderId = ordRes.body.data.order.id;
    createdOrderIds.push(orderId);

    // Move through pipeline to PENDING_APPROVAL
    await request(app)
      .patch(`/api/v1/diagnostics/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "SAMPLE_COLLECTED", version: 1 });
    await request(app)
      .patch(`/api/v1/diagnostics/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "IN_LAB", version: 2 });
    await request(app)
      .patch(`/api/v1/diagnostics/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({
        status: "PENDING_APPROVAL",
        version: 3,
        resultData: [{ parameter: "Hb", value: "9.2", flag: "CRITICAL" }],
      });

    const shortReject = await request(app)
      .patch(`/api/v1/diagnostics/orders/${orderId}/review`)
      .set("Authorization", `Bearer ${drMahmud.token}`)
      .send({ decision: "REJECT", clinicalRemarks: "Bad", version: 4 });
    expect(shortReject.status).toBe(400);

    const validReject = await request(app)
      .patch(`/api/v1/diagnostics/orders/${orderId}/review`)
      .set("Authorization", `Bearer ${drMahmud.token}`)
      .send({
        decision: "REJECT",
        clinicalRemarks: "Hemolyzed sample, please repeat CBC test.",
        version: 4,
      });
    expect(validReject.status).toBe(200);
    expect(validReject.body.data.status).toBe("IN_LAB");
  });

  test("Probe 7: PAID invoice blocks discount override (400), and fee/price overflows reject cleanly (400)", async () => {
    const createRes = await request(app)
      .post("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        branchId: uttaraBranch.id,
        items: [
          {
            itemType: "OTHER",
            description: "Paid Discount Guard Check",
            quantity: 1,
            unitPrice: 500,
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const invId = createRes.body.data.id;
    createdInvoiceIds.push(invId);

    const payRes = await request(app)
      .post(`/api/v1/billing/invoices/${invId}/pay`)
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({ amount: 500, channel: "CASH" });
    expect(payRes.status).toBe(201);
    expect(payRes.body.data.invoice.status).toBe("PAID");

    const paidDiscount = await request(app)
      .patch(`/api/v1/billing/invoices/${invId}/discount`)
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        discountAmount: 0,
        reason: "Trying discount on PAID invoice",
        version: payRes.body.data.invoice.version,
      });
    expect(paidDiscount.status).toBe(400);

    const [badDocFee, badTestPrice] = await Promise.all([
      request(app)
        .post("/api/v1/admin/doctors")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          fullName: "Overflow Doc",
          email: "overflow.doc@medicore.test",
          phone: "+8801711119999",
          bmdcRegistration: "BMDC-OVF-99",
          specialization: "General",
          consultationFee: 9999999999,
        }),
      request(app)
        .post("/api/v1/diagnostics/tests")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          code: "OVF-TEST",
          name: "Overflow Test",
          category: "Lab",
          sampleType: "Blood",
          price: null,
        }),
    ]);

    expect(badDocFee.status).toBe(400);
    expect(badTestPrice.status).toBe(400);
  });
});
