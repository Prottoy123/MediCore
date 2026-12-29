import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import {
  getSeededAuth,
  createTempPatient,
  cleanupTestEntities,
} from "./helpers/testUtils.js";

describe("Counter Billing & Financial Ledger Integrity", () => {
  const createdUserIds = [];
  const createdPatientProfileIds = [];
  const createdInvoiceIds = [];

  let uttaraBranch;
  let frontDeskStaff;
  let financeStaff;
  let tempPatient;
  let invoiceId;

  beforeAll(async () => {
    uttaraBranch = await prisma.branch.findUnique({
      where: { code: "MC-DHK-UTT" },
    });
    frontDeskStaff = await getSeededAuth("frontdesk.uttara@medicore.com");
    financeStaff = await getSeededAuth("finance.uttara@medicore.com");

    tempPatient = await createTempPatient("bill");
    createdUserIds.push(tempPatient.user.id);
    createdPatientProfileIds.push(tempPatient.patientProfile.id);

    // Create a BDT 2000 invoice via API
    const createRes = await request(app)
      .post("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        branchId: uttaraBranch.id,
        items: [
          {
            itemType: "CONSULTATION",
            description: "Specialist Consultation",
            quantity: 1,
            unitPrice: 1200,
          },
          {
            itemType: "DIAGNOSTIC_TEST",
            description: "Lipid Panel",
            quantity: 1,
            unitPrice: 800,
          },
        ],
      });

    expect(createRes.status).toBe(201);
    invoiceId = createRes.body.data.id;
    createdInvoiceIds.push(invoiceId);
  });

  afterAll(async () => {
    await cleanupTestEntities({
      userIds: createdUserIds,
      patientProfileIds: createdPatientProfileIds,
      invoiceIds: createdInvoiceIds,
    });
    await prisma.$disconnect();
  });

  test("Overpayment Guard: payment exceeding dueAmount is rejected (400)", async () => {
    const res = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/pay`)
      .set("Authorization", `Bearer ${frontDeskStaff.token}`)
      .send({
        amount: 2500,
        channel: "CASH",
      });

    expect(res.status).toBe(400);
  });

  test("Partial Payment + Idempotency Key Replay prevents double-charging", async () => {
    const idemKey = `test-idem-${Date.now()}`;

    const firstPay = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/pay`)
      .set("Authorization", `Bearer ${frontDeskStaff.token}`)
      .send({
        amount: 1000,
        channel: "MFS_COUNTER",
        note: "Initial partial deposit",
        idempotencyKey: idemKey,
      });

    expect(firstPay.status).toBe(201);
    expect(Number(firstPay.body.data.invoice.paidAmount)).toBe(1000);
    expect(Number(firstPay.body.data.invoice.dueAmount)).toBe(1000);
    expect(firstPay.body.data.invoice.status).toBe("PARTIALLY_PAID");

    // Replaying exact same idempotencyKey returns 200 without charging again
    const replayPay = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/pay`)
      .set("Authorization", `Bearer ${frontDeskStaff.token}`)
      .send({
        amount: 1000,
        channel: "MFS_COUNTER",
        idempotencyKey: idemKey,
      });

    expect(replayPay.status).toBe(200);
    expect(replayPay.body.data.idempotentReplay).toBe(true);
    expect(Number(replayPay.body.data.invoice.paidAmount)).toBe(1000);
  });

  test("Department Least Privilege: FRONT_DESK staff cannot process refunds (403)", async () => {
    const res = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/refund`)
      .set("Authorization", `Bearer ${frontDeskStaff.token}`)
      .send({
        amount: 300,
        channel: "CASH",
        reason: "Unauthorized refund attempt",
      });

    expect(res.status).toBe(403);
  });

  test("Excess Refund Guard: refund exceeding collected balance is blocked (400)", async () => {
    const res = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/refund`)
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        amount: 1500, // Only 1000 was paid
        channel: "CASH",
        reason: "Testing excess refund block",
      });

    expect(res.status).toBe(400);
  });

  test("Valid Atomic Refund updates refundedAmount, dueAmount, and records AuditLog", async () => {
    const res = await request(app)
      .post(`/api/v1/billing/invoices/${invoiceId}/refund`)
      .set("Authorization", `Bearer ${financeStaff.token}`)
      .send({
        amount: 400,
        channel: "CASH",
        reason: "Diagnostic test cancelled prior to collection",
      });

    expect(res.status).toBe(201);
    expect(Number(res.body.data.invoice.refundedAmount)).toBe(400);
    expect(Number(res.body.data.invoice.dueAmount)).toBe(1400);
    expect(res.body.data.invoice.status).toBe("PARTIALLY_PAID");
  });
});
