import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import {
  getSeededAuth,
  createTempPatient,
  cleanupTestEntities,
} from "./helpers/testUtils.js";

describe("Diagnostic Sample-to-Report State Machine & Approval Enforcement", () => {
  const createdUserIds = [];
  const createdPatientProfileIds = [];
  const createdOrderIds = [];

  let uttaraBranch;
  let cbcTest;
  let labStaff;
  let frontDeskStaff;
  let drFarhana; // canApproveReports: false
  let drMahmud; // canApproveReports: true
  let tempPatient;
  let testOrderId;

  beforeAll(async () => {
    uttaraBranch = await prisma.branch.findUnique({
      where: { code: "MC-DHK-UTT" },
    });
    cbcTest = await prisma.diagnosticTest.findUnique({
      where: { code: "CBC-01" },
    });
    labStaff = await getSeededAuth("lab.uttara@medicore.com");
    frontDeskStaff = await getSeededAuth("frontdesk.uttara@medicore.com");
    drFarhana = await getSeededAuth("doctor.farhana@medicore.com");
    drMahmud = await getSeededAuth("doctor.mahmud@medicore.com");

    tempPatient = await createTempPatient("diag");
    createdUserIds.push(tempPatient.user.id);
    createdPatientProfileIds.push(tempPatient.patientProfile.id);

    // Create a fresh diagnostic order via API
    const createRes = await request(app)
      .post("/api/v1/diagnostics/orders")
      .set("Authorization", `Bearer ${frontDeskStaff.token}`)
      .send({
        patientId: tempPatient.patientProfile.id,
        testId: cbcTest.id,
        branchId: uttaraBranch.id,
      });

    expect(createRes.status).toBe(201);
    testOrderId = createRes.body.data.order.id;
    createdOrderIds.push(testOrderId);
  });

  afterAll(async () => {
    await cleanupTestEntities({
      userIds: createdUserIds,
      patientProfileIds: createdPatientProfileIds,
      orderIds: createdOrderIds,
    });
    await prisma.$disconnect();
  });

  test("State Machine Guard: cannot skip from ORDERED directly to IN_LAB (400)", async () => {
    const res = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "IN_LAB", version: 1 });

    expect(res.status).toBe(400);
  });

  test("Separation of Duties: LAB staff cannot directly publish a report (403)", async () => {
    const res = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "PUBLISHED", version: 1 });

    expect(res.status).toBe(403);
  });

  test("Full Lab Progression + Stale Version Conflict + Authorized Doctor Approval", async () => {
    // Step 1: ORDERED -> SAMPLE_COLLECTED (version 1 -> 2)
    const step1 = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "SAMPLE_COLLECTED", version: 1 });

    expect(step1.status).toBe(200);
    expect(step1.body.data.sampleCode).toBeTruthy();
    expect(step1.body.data.version).toBe(2);

    // Stale version check: sending version 1 again returns 409 Conflict
    const staleRes = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "IN_LAB", version: 1 });

    expect(staleRes.status).toBe(409);

    // Step 2: SAMPLE_COLLECTED -> IN_LAB (version 2 -> 3)
    const step2 = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({ status: "IN_LAB", version: 2 });

    expect(step2.status).toBe(200);
    expect(step2.body.data.version).toBe(3);

    // Step 3: IN_LAB -> PENDING_APPROVAL with structured results (version 3 -> 4)
    const step3 = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/status`)
      .set("Authorization", `Bearer ${labStaff.token}`)
      .send({
        status: "PENDING_APPROVAL",
        version: 3,
        resultData: [
          {
            parameter: "Hemoglobin",
            value: "14.5",
            unit: "g/dL",
            range: "13.0 - 17.0",
            flag: "NORMAL",
          },
        ],
      });

    expect(step3.status).toBe(200);
    expect(step3.body.data.version).toBe(4);

    // Unauthorized doctor (canApproveReports: false) is blocked with 403
    const unauthDoctorRes = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/review`)
      .set("Authorization", `Bearer ${drFarhana.token}`)
      .send({
        decision: "APPROVE",
        clinicalRemarks: "Trying unauthorized publish",
        version: 4,
      });

    expect(unauthDoctorRes.status).toBe(403);

    // Authorized doctor (Dr. Mahmud, canApproveReports: true) approves -> PUBLISHED
    const approveRes = await request(app)
      .patch(`/api/v1/diagnostics/orders/${testOrderId}/review`)
      .set("Authorization", `Bearer ${drMahmud.token}`)
      .send({
        decision: "APPROVE",
        clinicalRemarks: "Normal CBC parameters verified.",
        version: 4,
      });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("PUBLISHED");
    expect(approveRes.body.data.approvedBy.id).toBe(drMahmud.user.id);

    // Patient can now read the published resultData
    const patientView = await request(app)
      .get(`/api/v1/diagnostics/orders/${testOrderId}`)
      .set("Authorization", `Bearer ${tempPatient.token}`);

    expect(patientView.status).toBe(200);
    expect(Array.isArray(patientView.body.data.resultData)).toBe(true);
    expect(patientView.body.data.resultData[0].parameter).toBe("Hemoglobin");
  });
});
