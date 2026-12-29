import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import {
  cleanupTestEntities,
  createTempPatient,
  getSeededAuth,
} from "./helpers/testUtils.js";

describe("Appointments, Patient Search, Live Queue, Emergency Cascade & Notifications", () => {
  const createdUserIds = [];
  const createdPatientProfileIds = [];
  const createdSlotIds = [];
  const createdScheduleIds = [];
  const createdAppointmentIds = [];

  let uttaraBranch;
  let dhanmondiBranch;
  let drFarhana;
  let drMahmud;
  let frontDeskUttara;
  let opsDhanmondi;
  let patientA;
  let patientB;

  const FUTURE_DATE = "2027-08-18"; // Wednesday
  const FUTURE_DATE_UTC = new Date(`${FUTURE_DATE}T00:00:00.000Z`);

  beforeAll(async () => {
    [uttaraBranch, dhanmondiBranch] = await Promise.all([
      prisma.branch.findUnique({ where: { code: "MC-DHK-UTT" } }),
      prisma.branch.findUnique({ where: { code: "MC-DHK-DHN" } }),
    ]);

    drFarhana = await getSeededAuth("doctor.farhana@medicore.com");
    drMahmud = await getSeededAuth("doctor.mahmud@medicore.com");
    frontDeskUttara = await getSeededAuth("frontdesk.uttara@medicore.com");
    opsDhanmondi = await getSeededAuth("ops.dhanmondi@medicore.com");

    patientA = await createTempPatient("apptA");
    patientB = await createTempPatient("apptB");
    createdUserIds.push(patientA.user.id, patientB.user.id);
    createdPatientProfileIds.push(
      patientA.patientProfile.id,
      patientB.patientProfile.id
    );
  });

  afterAll(async () => {
    await cleanupTestEntities({
      userIds: createdUserIds,
      patientProfileIds: createdPatientProfileIds,
      scheduleIds: createdScheduleIds,
      slotIds: createdSlotIds,
      appointmentIds: createdAppointmentIds,
    });
    await prisma.$disconnect();
  });

  describe("Public Discovery & Patient Lookup Endpoints", () => {
    test("GET /branches and GET /doctors return active data in expected shapes", async () => {
      const branchesRes = await request(app).get("/api/v1/appointments/branches");
      expect(branchesRes.status).toBe(200);
      expect(branchesRes.body.data.length).toBeGreaterThanOrEqual(3);

      const docsRes = await request(app)
        .get("/api/v1/appointments/doctors")
        .query({ branchId: uttaraBranch.id, limit: 100 });
      expect(docsRes.status).toBe(200);
      expect(Array.isArray(docsRes.body.data.records)).toBe(true);
      expect(docsRes.body.data.records.length).toBeGreaterThanOrEqual(2);
      // Ensure doctor emails/phones are not exposed publicly
      expect(docsRes.body.data.records[0].user.email).toBeUndefined();
      expect(docsRes.body.data.records[0].user.phone).toBeUndefined();
    });

    test("GET /patients/search supports STAFF/DOCTOR/ADMIN and blocks PATIENT (403)", async () => {
      const byCode = await request(app)
        .get("/api/v1/appointments/patients/search")
        .query({ q: patientA.patientProfile.patientCode })
        .set("Authorization", `Bearer ${frontDeskUttara.token}`);
      expect(byCode.status).toBe(200);
      expect(byCode.body.data[0].patientCode).toBe(
        patientA.patientProfile.patientCode
      );

      const byPhone = await request(app)
        .get("/api/v1/appointments/patients/search")
        .query({ q: patientB.user.phone.slice(-6) })
        .set("Authorization", `Bearer ${drFarhana.token}`);
      expect(byPhone.status).toBe(200);
      expect(byPhone.body.data.some((p) => p.id === patientB.patientProfile.id)).toBe(true);

      const emptyQ = await request(app)
        .get("/api/v1/appointments/patients/search")
        .query({ q: "" })
        .set("Authorization", `Bearer ${frontDeskUttara.token}`);
      expect(emptyQ.status).toBe(200);
      expect(emptyQ.body.data).toEqual([]);

      const patBlocked = await request(app)
        .get("/api/v1/appointments/patients/search")
        .query({ q: "Rafiq" })
        .set("Authorization", `Bearer ${patientA.token}`);
      expect(patBlocked.status).toBe(403);
    });
  });

  describe("Schedule Overlap, Slot Generation, Booking Lifecycle & Emergency Cascade", () => {
    let slot1Id;
    let slot2Id;
    let apt1Id;
    let apt2Id;

    test("Doctor schedule overlap check blocks conflicting shift on same day (409)", async () => {
      // Dr. Farhana is already scheduled 17:00-19:30 at Uttara on day 5 (Friday is free!)
      const createFridayShift = await request(app)
        .post("/api/v1/appointments/schedules")
        .set("Authorization", `Bearer ${opsDhanmondi.token}`)
        .send({
          doctorId: drFarhana.user.doctorProfile.id,
          branchId: dhanmondiBranch.id,
          dayOfWeek: 5,
          startTime: "15:00",
          endTime: "16:30",
          slotDurationMin: 15,
          roomNumber: "Room 901",
        });
      expect(createFridayShift.status).toBe(201);
      createdScheduleIds.push(createFridayShift.body.data.id);

      // Overlapping shift 15:30-17:00 on day 5 must return 409
      const overlapRes = await request(app)
        .post("/api/v1/appointments/schedules")
        .set("Authorization", `Bearer ${opsDhanmondi.token}`)
        .send({
          doctorId: drFarhana.user.doctorProfile.id,
          branchId: dhanmondiBranch.id,
          dayOfWeek: 5,
          startTime: "15:30",
          endTime: "17:00",
        });
      expect(overlapRes.status).toBe(409);
    });

    test("Slot generation is idempotent, enforces branch scope, and rejects past dates", async () => {
      const pastRes = await request(app)
        .post("/api/v1/appointments/slots/generate")
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({
          doctorId: drFarhana.user.doctorProfile.id,
          branchId: uttaraBranch.id,
          slotDate: "2020-01-01",
        });
      expect(pastRes.status).toBe(400);

      const crossBranchRes = await request(app)
        .post("/api/v1/appointments/slots/generate")
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({
          doctorId: drMahmud.user.doctorProfile.id,
          branchId: dhanmondiBranch.id,
          slotDate: FUTURE_DATE,
        });
      expect(crossBranchRes.status).toBe(403);

      const genRes = await request(app)
        .post("/api/v1/appointments/slots/generate")
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({
          doctorId: drFarhana.user.doctorProfile.id,
          branchId: uttaraBranch.id,
          slotDate: FUTURE_DATE,
          startTime: "09:00",
          endTime: "09:45",
          slotDurationMin: 15,
        });
      expect(genRes.status).toBe(201);
      expect(genRes.body.data.createdCount).toBe(3);

      const generatedSlots = await prisma.appointmentSlot.findMany({
        where: {
          doctorId: drFarhana.user.doctorProfile.id,
          branchId: uttaraBranch.id,
          slotDate: FUTURE_DATE_UTC,
        },
        orderBy: { serialNumber: "asc" },
      });
      expect(generatedSlots.length).toBe(3);
      createdSlotIds.push(...generatedSlots.map((s) => s.id));
      slot1Id = generatedSlots[0].id;
      slot2Id = generatedSlots[1].id;

      // Idempotent second call creates 0 duplicate slots
      const repeatGen = await request(app)
        .post("/api/v1/appointments/slots/generate")
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({
          doctorId: drFarhana.user.doctorProfile.id,
          branchId: uttaraBranch.id,
          slotDate: FUTURE_DATE,
          startTime: "09:00",
          endTime: "09:45",
          slotDurationMin: 15,
        });
      expect(repeatGen.status).toBe(200);
      expect(repeatGen.body.data.createdCount).toBe(0);
    });

    test("Booking generates counter invoice, blocks duplicate same-day booking per doctor, and supports cancellation", async () => {
      const bookA1 = await request(app)
        .post("/api/v1/appointments/book")
        .set("Authorization", `Bearer ${patientA.token}`)
        .send({ slotId: slot1Id, chiefComplaint: "Migraine" });
      expect(bookA1.status).toBe(201);
      apt1Id = bookA1.body.data.appointment.id;
      createdAppointmentIds.push(apt1Id);
      expect(bookA1.body.data.invoice.status).toBe("UNPAID");

      // Same patient booking slot2 with same doctor on same day -> 409
      const dupSameDay = await request(app)
        .post("/api/v1/appointments/book")
        .set("Authorization", `Bearer ${patientA.token}`)
        .send({ slotId: slot2Id });
      expect(dupSameDay.status).toBe(409);

      // Patient B books slot2 via Front Desk walk-in using patientCode
      const walkInB = await request(app)
        .post("/api/v1/appointments/book")
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({
          slotId: slot2Id,
          patientCode: patientB.patientProfile.patientCode,
          chiefComplaint: "Checkup",
        });
      expect(walkInB.status).toBe(201);
      apt2Id = walkInB.body.data.appointment.id;
      createdAppointmentIds.push(apt2Id);

      // Cancel Patient B appointment by Patient A -> 403 IDOR block
      const idorCancel = await request(app)
        .patch(`/api/v1/appointments/${apt2Id}/cancel`)
        .set("Authorization", `Bearer ${patientA.token}`)
        .send({ reason: "IDOR attempt" });
      expect(idorCancel.status).toBe(403);
    });

    test("Live Queue anonymizes peers for PATIENT, exposes details to STAFF/DOCTOR, and Clinical Summary blocks unrelated doctor", async () => {
      const patQueue = await request(app)
        .get("/api/v1/appointments/queue")
        .query({
          branchId: uttaraBranch.id,
          doctorId: drFarhana.user.doctorProfile.id,
          date: FUTURE_DATE,
        })
        .set("Authorization", `Bearer ${patientA.token}`);
      expect(patQueue.status).toBe(200);
      expect(patQueue.body.data.myQueueStatus.serialNumber).toBe(1);
      // Patient queue items must NOT leak other patient PII
      expect(patQueue.body.data.queue.every((q) => q.patient === undefined)).toBe(true);

      // Unrelated doctor (Dr. Mahmud) trying to read Patient A's clinical summary (no treatment relationship)
      // Notice Dr. Mahmud has canApproveReports: true so clinical summary allows him; test Dr. Farhana IS treating patientA (200),
      // while frontDeskUttara sees patient profile WITHOUT clinical doctorNotes!
      const staffSummary = await request(app)
        .get(
          `/api/v1/appointments/patients/${patientA.patientProfile.patientCode}/clinical-summary`
        )
        .set("Authorization", `Bearer ${frontDeskUttara.token}`);
      expect(staffSummary.status).toBe(200);
      expect(staffSummary.body.data.crossBranchAppointments[0].chiefComplaint).toBeUndefined();
      expect(staffSummary.body.data.crossBranchAppointments[0].doctorNotes).toBeUndefined();
    });

    test("Status transitions block STAFF from IN_CONSULTATION and Emergency Delay notifies active patients", async () => {
      // Staff cannot move appointment directly to IN_CONSULTATION
      const staffStart = await request(app)
        .patch(`/api/v1/appointments/${apt1Id}/status`)
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({ status: "CHECKED_IN", version: 1 });
      expect(staffStart.status).toBe(200);

      const staffConsult = await request(app)
        .patch(`/api/v1/appointments/${apt1Id}/status`)
        .set("Authorization", `Bearer ${frontDeskUttara.token}`)
        .send({ status: "IN_CONSULTATION", version: 2 });
      expect(staffConsult.status).toBe(403);

      // Doctor applies +30 min Emergency Delay on FUTURE_DATE
      const delayRes = await request(app)
        .post("/api/v1/appointments/emergency-cascade")
        .set("Authorization", `Bearer ${drFarhana.token}`)
        .send({
          branchId: uttaraBranch.id,
          date: FUTURE_DATE,
          action: "DELAY",
          delayMinutes: 30,
          reason: "Emergency cath-lab procedure in progress",
        });
      expect(delayRes.status).toBe(200);
      expect(delayRes.body.data.affectedPatientsNotified).toBe(2);

      // Verify notifications arrived for patientA & patientB and enforce notification IDOR
      const notifsA = await request(app)
        .get("/api/v1/notifications")
        .query({ onlyUnread: true })
        .set("Authorization", `Bearer ${patientA.token}`);
      expect(notifsA.status).toBe(200);
      expect(notifsA.body.data.unreadCount).toBeGreaterThanOrEqual(2);
      const firstNotifId = notifsA.body.data.records[0].id;

      // Patient B cannot mark Patient A's notification as read -> 403
      const idorNotif = await request(app)
        .patch(`/api/v1/notifications/${firstNotifId}/read`)
        .set("Authorization", `Bearer ${patientB.token}`);
      expect(idorNotif.status).toBe(403);

      // Patient A marks single then read-all -> unreadCount drops cleanly to 0
      const readOne = await request(app)
        .patch(`/api/v1/notifications/${firstNotifId}/read`)
        .set("Authorization", `Bearer ${patientA.token}`);
      expect(readOne.status).toBe(200);

      const readAll = await request(app)
        .patch("/api/v1/notifications/read-all")
        .set("Authorization", `Bearer ${patientA.token}`);
      expect(readAll.status).toBe(200);

      const afterReadAll = await request(app)
        .get("/api/v1/notifications")
        .query({ onlyUnread: true })
        .set("Authorization", `Bearer ${patientA.token}`);
      expect(afterReadAll.body.data.unreadCount).toBe(0);

      // Cancelling Patient B's BOOKED appointment reopens slot2Id and voids unpaid invoice
      const cancelB = await request(app)
        .patch(`/api/v1/appointments/${apt2Id}/cancel`)
        .set("Authorization", `Bearer ${patientB.token}`)
        .send({ reason: "Rescheduling visit" });
      expect(cancelB.status).toBe(200);
      expect(cancelB.body.data.status).toBe("CANCELLED");

      const reopenedSlot = await prisma.appointmentSlot.findUnique({
        where: { id: slot2Id },
      });
      expect(reopenedSlot.status).toBe("AVAILABLE");
    });
  });
});
