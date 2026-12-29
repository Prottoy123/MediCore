import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import {
  getSeededAuth,
  createTempPatient,
  cleanupTestEntities,
} from "./helpers/testUtils.js";

describe("Concurrency & Race-Condition Protection", () => {
  const createdUserIds = [];
  const createdPatientProfileIds = [];
  const createdSlotIds = [];
  const createdAppointmentIds = [];

  let uttaraBranch;
  let drFarhana;
  let frontDeskAuth;
  let tempPatients = [];
  let contestedSlot;

  beforeAll(async () => {
    uttaraBranch = await prisma.branch.findUnique({
      where: { code: "MC-DHK-UTT" },
    });
    drFarhana = await getSeededAuth("doctor.farhana@medicore.com");
    frontDeskAuth = await getSeededAuth("frontdesk.uttara@medicore.com");

    // Create 10 separate patients to attack the exact same slot concurrently
    for (let i = 1; i <= 10; i++) {
      const p = await createTempPatient(`race${i}`);
      tempPatients.push(p);
      createdUserIds.push(p.user.id);
      createdPatientProfileIds.push(p.patientProfile.id);
    }

    // Create 1 fresh future slot (2027-06-15) for the parallel booking test
    contestedSlot = await prisma.appointmentSlot.create({
      data: {
        doctorId: drFarhana.user.doctorProfile.id,
        branchId: uttaraBranch.id,
        slotDate: new Date("2027-06-15T00:00:00.000Z"),
        startTime: "18:00",
        endTime: "18:15",
        serialNumber: 99,
        status: "AVAILABLE",
      },
    });
    createdSlotIds.push(contestedSlot.id);
  });

  afterAll(async () => {
    await cleanupTestEntities({
      userIds: createdUserIds,
      patientProfileIds: createdPatientProfileIds,
      slotIds: createdSlotIds,
      appointmentIds: createdAppointmentIds,
    });
    await prisma.$disconnect();
  });

  test("Parallel Booking Race Condition: 10 simultaneous requests -> exactly 1 wins (201), 9 get 409 Conflict", async () => {
    const responses = await Promise.all(
      tempPatients.map((patient) =>
        request(app)
          .post("/api/v1/appointments/book")
          .set("Authorization", `Bearer ${patient.token}`)
          .send({
            slotId: contestedSlot.id,
            chiefComplaint: "Parallel concurrency booking test",
          })
      )
    );

    const statusCodes = responses.map((res) => res.status);
    const winners = responses.filter((res) => res.status === 201);
    const conflicts = responses.filter((res) => res.status === 409);

    expect(winners.length).toBe(1);
    expect(conflicts.length).toBe(9);
    expect(statusCodes.filter((code) => code >= 500).length).toBe(0);

    const winningAppointmentId = winners[0].body.data.appointment.id;
    createdAppointmentIds.push(winningAppointmentId);

    // Verify directly in PostgreSQL that zero double bookings exist
    const dbBookingCount = await prisma.appointment.count({
      where: { slotId: contestedSlot.id, status: "BOOKED" },
    });
    expect(dbBookingCount).toBe(1);
  });

  test("Optimistic Concurrency Control: stale version on appointment status update returns 409 Conflict", async () => {
    const appointmentId = createdAppointmentIds[0];

    // Staff Member A reads version 1 and checks in the patient -> succeeds (version becomes 2)
    const firstUpdate = await request(app)
      .patch(`/api/v1/appointments/${appointmentId}/status`)
      .set("Authorization", `Bearer ${frontDeskAuth.token}`)
      .send({
        status: "CHECKED_IN",
        version: 1,
      });

    expect(firstUpdate.status).toBe(200);
    expect(firstUpdate.body.data.status).toBe("CHECKED_IN");
    expect(firstUpdate.body.data.version).toBe(2);

    // Staff Member B still holds stale version 1 and tries to mark NO_SHOW -> blocked with 409
    const staleUpdate = await request(app)
      .patch(`/api/v1/appointments/${appointmentId}/status`)
      .set("Authorization", `Bearer ${frontDeskAuth.token}`)
      .send({
        status: "NO_SHOW",
        version: 1,
      });

    expect(staleUpdate.status).toBe(409);
  });
});
