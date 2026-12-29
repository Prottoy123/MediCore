import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import { getSeededAuth } from "./helpers/testUtils.js";

describe("Healthcare Information Security, RBAC & IDOR Protection", () => {
  let patientRafiq;
  let patientTasnim;
  let frontDeskUttara;
  let labUttara;
  let opsDhanmondi;

  beforeAll(async () => {
    patientRafiq = await getSeededAuth("patient.rafiq@medicore.com");
    patientTasnim = await getSeededAuth("patient.tasnim@medicore.com");
    frontDeskUttara = await getSeededAuth("frontdesk.uttara@medicore.com");
    labUttara = await getSeededAuth("lab.uttara@medicore.com");
    opsDhanmondi = await getSeededAuth("ops.dhanmondi@medicore.com");
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("Zero-Trust Public Registration: attempting to register as ADMIN or STAFF returns 403", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      fullName: "Fake Admin",
      email: "fake.admin@medicore.test",
      phone: "+8801999999999",
      password: "Password@123",
      role: "ADMIN",
    });

    expect(res.status).toBe(403);
  });

  test("Patient IDOR Protection: Patient B cannot view Patient A's diagnostic report (403)", async () => {
    const rafiqOrder = await prisma.diagnosticOrder.findUnique({
      where: { orderCode: "LAB-2026-0001" },
    });

    const res = await request(app)
      .get(`/api/v1/diagnostics/orders/${rafiqOrder.id}`)
      .set("Authorization", `Bearer ${patientTasnim.token}`);

    expect(res.status).toBe(403);
  });

  test("Patient Privacy: Patient viewing their own PENDING_APPROVAL order cannot see unpublished draft results", async () => {
    const pendingOrder = await prisma.diagnosticOrder.findUnique({
      where: { orderCode: "LAB-2026-0002" },
    });

    // Only assert draft redaction if seeded order is still pending approval
    if (pendingOrder && pendingOrder.status !== "PUBLISHED") {
      const res = await request(app)
        .get(`/api/v1/diagnostics/orders/${pendingOrder.id}`)
        .set("Authorization", `Bearer ${patientRafiq.token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.resultData).toBeNull();
      expect(res.body.data.labNotes).toBeNull();
    }
  });

  test("Department Scoping (Least Privilege): LAB staff cannot access financial billing invoices (403)", async () => {
    const res = await request(app)
      .get("/api/v1/billing/invoices")
      .set("Authorization", `Bearer ${labUttara.token}`);

    expect(res.status).toBe(403);
  });

  test("Branch Isolation: Dhanmondi staff cannot inspect an Uttara branch invoice (403)", async () => {
    const uttaraInvoice = await prisma.invoice.findUnique({
      where: { invoiceNumber: "INV-2026-0002" },
    });

    const res = await request(app)
      .get(`/api/v1/billing/invoices/${uttaraInvoice.id}`)
      .set("Authorization", `Bearer ${opsDhanmondi.token}`);

    expect(res.status).toBe(403);
  });

  test("Non-Admin Block: Front desk staff cannot access Admin analytics or audit logs (403)", async () => {
    const analyticsRes = await request(app)
      .get("/api/v1/admin/analytics")
      .set("Authorization", `Bearer ${frontDeskUttara.token}`);

    const auditRes = await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${frontDeskUttara.token}`);

    expect(analyticsRes.status).toBe(403);
    expect(auditRes.status).toBe(403);
  });
});
