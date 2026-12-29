import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Helper to compute Asia/Dhaka (UTC+6) calendar midnight in UTC for Prisma @db.Date
const getDateOnly = (daysOffset = 0) => {
  const dhakaNow = new Date(Date.now() + 6 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(
      dhakaNow.getUTCFullYear(),
      dhakaNow.getUTCMonth(),
      dhakaNow.getUTCDate() + daysOffset
    )
  );
};

// Helper to generate consecutive time slots (e.g., "17:00" -> "17:15")
const generateTimeSlots = (startHour, count, durationMin = 15) => {
  const slots = [];
  let totalMinutes = startHour * 60;

  for (let i = 1; i <= count; i++) {
    const startH = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const startM = String(totalMinutes % 60).padStart(2, "0");
    const endTotal = totalMinutes + durationMin;
    const endH = String(Math.floor(endTotal / 60)).padStart(2, "0");
    const endM = String(endTotal % 60).padStart(2, "0");

    slots.push({
      serialNumber: i,
      startTime: `${startH}:${startM}`,
      endTime: `${endH}:${endM}`,
    });
    totalMinutes = endTotal;
  }
  return slots;
};

async function main() {
  console.log("Seeding Medicore database...");

  // 1. Clean existing data in reverse foreign-key order for deterministic demo state
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.paymentTransaction.deleteMany();
  await prisma.invoiceItem.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.diagnosticOrder.deleteMany();
  await prisma.diagnosticTest.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.appointmentSlot.deleteMany();
  await prisma.doctorSchedule.deleteMany();
  await prisma.doctorProfile.deleteMany();
  await prisma.patientProfile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.branch.deleteMany();

  const passwordHash = await bcrypt.hash("Password@123", 10);

  // 2. Create 3 Branches
  const uttaraBranch = await prisma.branch.create({
    data: {
      code: "MC-DHK-UTT",
      name: "Medicore Uttara Flagship",
      address: "House 14, Garib-E-Newaz Avenue, Sector 11, Uttara",
      city: "Dhaka",
      phone: "+8801700001001",
    },
  });

  const dhanmondiBranch = await prisma.branch.create({
    data: {
      code: "MC-DHK-DHN",
      name: "Medicore Dhanmondi Center",
      address: "Plot 27, Satmasjid Road, Dhanmondi",
      city: "Dhaka",
      phone: "+8801700001002",
    },
  });

  const rajshahiBranch = await prisma.branch.create({
    data: {
      code: "MC-RAJ-CEN",
      name: "Medicore Rajshahi Diagnostic Hub",
      address: "Laxmipur More, Greater Road",
      city: "Rajshahi",
      phone: "+8801700001003",
    },
  });

  // 3. Create HQ Admin
  const adminUser = await prisma.user.create({
    data: {
      email: "admin@medicore.com",
      phone: "+8801710000001",
      fullName: "Tariqul Islam (HQ Admin)",
      passwordHash,
      role: "ADMIN",
      status: "ACTIVE",
    },
  });

  // 4. Create Staff Users across all 4 Departments
  const frontDeskStaff = await prisma.user.create({
    data: {
      email: "frontdesk.uttara@medicore.com",
      phone: "+8801710000011",
      fullName: "Nadia Akter (Front Desk)",
      passwordHash,
      role: "STAFF",
      staffDepartment: "FRONT_DESK",
      branchId: uttaraBranch.id,
      status: "ACTIVE",
    },
  });

  const labStaff = await prisma.user.create({
    data: {
      email: "lab.uttara@medicore.com",
      phone: "+8801710000012",
      fullName: "Sajidul Haque (Lab Technologist)",
      passwordHash,
      role: "STAFF",
      staffDepartment: "LAB",
      branchId: uttaraBranch.id,
      status: "ACTIVE",
    },
  });

  const financeStaff = await prisma.user.create({
    data: {
      email: "finance.uttara@medicore.com",
      phone: "+8801710000013",
      fullName: "Rezaul Karim (Billing Officer)",
      passwordHash,
      role: "STAFF",
      staffDepartment: "FINANCE",
      branchId: uttaraBranch.id,
      status: "ACTIVE",
    },
  });

  await prisma.user.create({
    data: {
      email: "ops.dhanmondi@medicore.com",
      phone: "+8801710000014",
      fullName: "Sharmin Sultana (Operations Lead)",
      passwordHash,
      role: "STAFF",
      staffDepartment: "OPERATIONS",
      branchId: dhanmondiBranch.id,
      status: "ACTIVE",
    },
  });

  // 5. Create 3 Doctors (Multi-branch + Report Approval Flags)
  const drFarhanaUser = await prisma.user.create({
    data: {
      email: "doctor.farhana@medicore.com",
      phone: "+8801710000021",
      fullName: "Dr. Farhana Rahman",
      passwordHash,
      role: "DOCTOR",
      status: "ACTIVE",
      doctorProfile: {
        create: {
          bmdcRegistration: "BMDC-A-45210",
          specialization: "Cardiology",
          qualifications: ["MBBS (DMC)", "FCPS (Cardiology)"],
          consultationFee: 1200.0,
          slotDurationMin: 15,
          canApproveReports: false,
          isVerified: true,
        },
      },
    },
    include: { doctorProfile: true },
  });

  const drMahmudUser = await prisma.user.create({
    data: {
      email: "doctor.mahmud@medicore.com",
      phone: "+8801710000022",
      fullName: "Dr. Mahmudul Hasan",
      passwordHash,
      role: "DOCTOR",
      status: "ACTIVE",
      doctorProfile: {
        create: {
          bmdcRegistration: "BMDC-A-38904",
          specialization: "Internal Medicine",
          qualifications: ["MBBS", "MD (Internal Medicine)"],
          consultationFee: 1000.0,
          slotDurationMin: 15,
          canApproveReports: true, // Authorized to approve diagnostic reports
          isVerified: true,
        },
      },
    },
    include: { doctorProfile: true },
  });

  const drNusratUser = await prisma.user.create({
    data: {
      email: "doctor.nusrat@medicore.com",
      phone: "+8801710000023",
      fullName: "Dr. Nusrat Jahan",
      passwordHash,
      role: "DOCTOR",
      status: "ACTIVE",
      doctorProfile: {
        create: {
          bmdcRegistration: "BMDC-A-51120",
          specialization: "Pathology & Diagnostics",
          qualifications: ["MBBS", "MCPS (Clinical Pathology)"],
          consultationFee: 800.0,
          slotDurationMin: 15,
          canApproveReports: true, // Chief Pathologist
          isVerified: true,
        },
      },
    },
    include: { doctorProfile: true },
  });

  // 6. Create 3 Global Patients (Unified across all branches)
  const patient1User = await prisma.user.create({
    data: {
      email: "patient.rafiq@medicore.com",
      phone: "+8801710000031",
      fullName: "Rafiqul Alam",
      passwordHash,
      role: "PATIENT",
      status: "ACTIVE",
      patientProfile: {
        create: {
          patientCode: "MC-PT-1001",
          dateOfBirth: new Date("1986-05-14"),
          gender: "MALE",
          bloodGroup: "B+",
          allergies: ["Penicillin"],
          chronicConditions: ["Hypertension"],
          emergencyContact: "+8801710000991",
          address: "Sector 7, Uttara, Dhaka",
        },
      },
    },
    include: { patientProfile: true },
  });

  const patient2User = await prisma.user.create({
    data: {
      email: "patient.tasnim@medicore.com",
      phone: "+8801710000032",
      fullName: "Tasnim Tabassum",
      passwordHash,
      role: "PATIENT",
      status: "ACTIVE",
      patientProfile: {
        create: {
          patientCode: "MC-PT-1002",
          dateOfBirth: new Date("1995-11-22"),
          gender: "FEMALE",
          bloodGroup: "O+",
          allergies: [],
          chronicConditions: ["Mild Asthma"],
          emergencyContact: "+8801710000992",
          address: "Road 9/A, Dhanmondi, Dhaka",
        },
      },
    },
    include: { patientProfile: true },
  });

  const patient3User = await prisma.user.create({
    data: {
      email: "patient.kamrul@medicore.com",
      phone: "+8801710000033",
      fullName: "Kamrul Hasan",
      passwordHash,
      role: "PATIENT",
      status: "ACTIVE",
      patientProfile: {
        create: {
          patientCode: "MC-PT-1003",
          dateOfBirth: new Date("1979-02-08"),
          gender: "MALE",
          bloodGroup: "A+",
          allergies: ["Dust"],
          chronicConditions: ["Type 2 Diabetes"],
          emergencyContact: "+8801710000993",
          address: "Shaheb Bazar, Rajshahi",
        },
      },
    },
    include: { patientProfile: true },
  });

  // 7. Create Recurring Multi-Branch Doctor Schedules
  const days = [0, 1, 2, 3, 4, 6]; // Sun-Thu & Sat
  const scheduleRows = [];

  for (const day of days) {
    scheduleRows.push(
      {
        doctorId: drFarhanaUser.doctorProfile.id,
        branchId: uttaraBranch.id,
        dayOfWeek: day,
        startTime: "17:00",
        endTime: "19:30",
        slotDurationMin: 15,
        roomNumber: "Room 302",
      },
      {
        doctorId: drMahmudUser.doctorProfile.id,
        branchId: uttaraBranch.id,
        dayOfWeek: day,
        startTime: "10:00",
        endTime: "12:30",
        slotDurationMin: 15,
        roomNumber: "Room 204",
      },
      {
        doctorId: drMahmudUser.doctorProfile.id,
        branchId: rajshahiBranch.id,
        dayOfWeek: day,
        startTime: "16:00",
        endTime: "18:30",
        slotDurationMin: 15,
        roomNumber: "Room 105",
      },
      {
        doctorId: drNusratUser.doctorProfile.id,
        branchId: dhanmondiBranch.id,
        dayOfWeek: day,
        startTime: "11:00",
        endTime: "13:30",
        slotDurationMin: 15,
        roomNumber: "Room 401",
      }
    );
  }
  await prisma.doctorSchedule.createMany({ data: scheduleRows });

  // 8. Generate Slots for Today & Tomorrow (10 slots per doctor-branch shift)
  const today = getDateOnly(0);
  const tomorrow = getDateOnly(1);
  const yesterday = getDateOnly(-1);

  const shiftConfigs = [
    { doctorId: drFarhanaUser.doctorProfile.id, branchId: uttaraBranch.id, startHour: 17 },
    { doctorId: drMahmudUser.doctorProfile.id, branchId: uttaraBranch.id, startHour: 10 },
    { doctorId: drMahmudUser.doctorProfile.id, branchId: rajshahiBranch.id, startHour: 16 },
    { doctorId: drNusratUser.doctorProfile.id, branchId: dhanmondiBranch.id, startHour: 11 },
  ];

  for (const date of [today, tomorrow]) {
    for (const cfg of shiftConfigs) {
      const times = generateTimeSlots(cfg.startHour, 10, 15);
      await prisma.appointmentSlot.createMany({
        data: times.map((t) => ({
          doctorId: cfg.doctorId,
          branchId: cfg.branchId,
          slotDate: date,
          startTime: t.startTime,
          endTime: t.endTime,
          serialNumber: t.serialNumber,
          status: "AVAILABLE",
        })),
      });
    }
  }

  // Create one historical slot for yesterday (cross-branch history demo)
  const pastSlot = await prisma.appointmentSlot.create({
    data: {
      doctorId: drNusratUser.doctorProfile.id,
      branchId: dhanmondiBranch.id,
      slotDate: yesterday,
      startTime: "11:00",
      endTime: "11:15",
      serialNumber: 1,
      status: "BOOKED",
    },
  });

  // 9. Create Diagnostic Test Catalog (6 Tests)
  const cbcTest = await prisma.diagnosticTest.create({
    data: {
      code: "CBC-01",
      name: "Complete Blood Count (CBC)",
      category: "Hematology",
      sampleType: "Whole Blood (EDTA)",
      price: 500.0,
      turnaroundHours: 6,
      referenceRanges: {
        Hemoglobin: "13.0 - 17.0 g/dL",
        WBC: "4,000 - 11,000 /uL",
        Platelets: "150,000 - 450,000 /uL",
      },
    },
  });

  const lipidTest = await prisma.diagnosticTest.create({
    data: {
      code: "LIPID-01",
      name: "Fasting Lipid Profile",
      category: "Biochemistry",
      sampleType: "Serum (Fasting)",
      price: 1200.0,
      turnaroundHours: 12,
      referenceRanges: {
        TotalCholesterol: "< 200 mg/dL",
        LDL: "< 100 mg/dL",
        HDL: "> 40 mg/dL",
        Triglycerides: "< 150 mg/dL",
      },
    },
  });

  const hba1cTest = await prisma.diagnosticTest.create({
    data: {
      code: "HBA1C-01",
      name: "HbA1c (Glycated Hemoglobin)",
      category: "Biochemistry",
      sampleType: "Whole Blood",
      price: 950.0,
      turnaroundHours: 8,
      referenceRanges: { HbA1c: "4.0 - 5.6 %" },
    },
  });

  await prisma.diagnosticTest.createMany({
    data: [
      {
        code: "LFT-01",
        name: "Liver Function Test (LFT)",
        category: "Biochemistry",
        sampleType: "Serum",
        price: 1100.0,
        turnaroundHours: 12,
      },
      {
        code: "ECG-01",
        name: "12-Lead Digital ECG",
        category: "Cardiology",
        sampleType: "Non-Invasive",
        price: 450.0,
        turnaroundHours: 2,
      },
      {
        code: "TSH-01",
        name: "Thyroid Stimulating Hormone (TSH)",
        category: "Immunology",
        sampleType: "Serum",
        price: 800.0,
        turnaroundHours: 18,
      },
    ],
  });

  // 10. Create Active Demo Appointments (Live Queue Ready)
  const farhanaTodaySlots = await prisma.appointmentSlot.findMany({
    where: {
      doctorId: drFarhanaUser.doctorProfile.id,
      branchId: uttaraBranch.id,
      slotDate: today,
    },
    orderBy: { serialNumber: "asc" },
    take: 2,
  });

  // Mark first 2 slots BOOKED
  await prisma.appointmentSlot.updateMany({
    where: { id: { in: farhanaTodaySlots.map((s) => s.id) } },
    data: { status: "BOOKED" },
  });

  const activeApt1 = await prisma.appointment.create({
    data: {
      appointmentCode: "APT-DEMO-001",
      slotId: farhanaTodaySlots[0].id,
      patientId: patient1User.patientProfile.id,
      doctorId: drFarhanaUser.doctorProfile.id,
      branchId: uttaraBranch.id,
      appointmentDate: today,
      serialNumber: 1,
      status: "CHECKED_IN",
      chiefComplaint: "Occasional chest tightness and elevated blood pressure",
      checkedInAt: new Date(),
    },
  });

  await prisma.appointment.create({
    data: {
      appointmentCode: "APT-DEMO-002",
      slotId: farhanaTodaySlots[1].id,
      patientId: patient2User.patientProfile.id,
      doctorId: drFarhanaUser.doctorProfile.id,
      branchId: uttaraBranch.id,
      appointmentDate: today,
      serialNumber: 2,
      status: "BOOKED",
      chiefComplaint: "Shortness of breath during morning walk",
    },
  });

  // Sequential historical timestamps so publishedAt is always after createdAt
  const pastCreatedAt = new Date(yesterday.getTime() + 9 * 60 * 60 * 1000);
  const pastSampleCollectedAt = new Date(yesterday.getTime() + 10 * 60 * 60 * 1000);
  const pastCompletedAt = new Date(yesterday.getTime() + 13 * 60 * 60 * 1000);
  const pastPublishedAt = new Date(yesterday.getTime() + 15 * 60 * 60 * 1000);

  // Completed cross-branch appointment from yesterday (Patient 1 visited Dhanmondi)
  const pastApt = await prisma.appointment.create({
    data: {
      appointmentCode: "APT-DEMO-000",
      slotId: pastSlot.id,
      patientId: patient1User.patientProfile.id,
      doctorId: drNusratUser.doctorProfile.id,
      branchId: dhanmondiBranch.id,
      appointmentDate: yesterday,
      serialNumber: 1,
      status: "COMPLETED",
      chiefComplaint: "Routine health screening",
      doctorNotes: "Advised CBC and fasting lipid panel.",
      createdAt: pastCreatedAt,
      completedAt: pastCompletedAt,
    },
  });

  // 11. Create 3 Diagnostic Orders across different State Machine stages
  // Stage A: PUBLISHED (visible immediately in Patient portal & cross-branch Doctor view)
  const publishedOrder = await prisma.diagnosticOrder.create({
    data: {
      orderCode: "LAB-2026-0001",
      sampleCode: "SMP-DHN-9001",
      patientId: patient1User.patientProfile.id,
      branchId: dhanmondiBranch.id,
      testId: cbcTest.id,
      appointmentId: pastApt.id,
      orderedById: drNusratUser.id,
      status: "PUBLISHED",
      processedById: labStaff.id,
      approvedById: drNusratUser.id,
      createdAt: pastCreatedAt,
      sampleCollectedAt: pastSampleCollectedAt,
      completedAt: pastCompletedAt,
      publishedAt: pastPublishedAt,
      resultData: [
        { parameter: "Hemoglobin", value: "14.2", unit: "g/dL", range: "13.0 - 17.0", flag: "NORMAL" },
        { parameter: "WBC Count", value: "7,400", unit: "/uL", range: "4,000 - 11,000", flag: "NORMAL" },
        { parameter: "Platelets", value: "265,000", unit: "/uL", range: "150,000 - 450,000", flag: "NORMAL" },
      ],
      clinicalRemarks: "All hematological parameters are within normal limits.",
    },
  });

  // Stage B: PENDING_APPROVAL (ready for Dr. Mahmud / Dr. Nusrat to review & approve)
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);

  const pendingApprovalOrder = await prisma.diagnosticOrder.create({
    data: {
      orderCode: "LAB-2026-0002",
      sampleCode: "SMP-UTT-9002",
      patientId: patient1User.patientProfile.id,
      branchId: uttaraBranch.id,
      testId: lipidTest.id,
      appointmentId: activeApt1.id,
      orderedById: drFarhanaUser.id,
      status: "PENDING_APPROVAL",
      processedById: labStaff.id,
      createdAt: twoHoursAgo,
      sampleCollectedAt: oneHourAgo,
      completedAt: thirtyMinsAgo,
      resultData: [
        { parameter: "Total Cholesterol", value: "228", unit: "mg/dL", range: "< 200", flag: "HIGH" },
        { parameter: "LDL Cholesterol", value: "142", unit: "mg/dL", range: "< 100", flag: "HIGH" },
        { parameter: "HDL Cholesterol", value: "44", unit: "mg/dL", range: "> 40", flag: "NORMAL" },
      ],
      labNotes: "Fasting sample verified. Elevated LDL noted for physician review.",
    },
  });

  // Stage C: SAMPLE_COLLECTED (ready for Lab Staff processing demo)
  await prisma.diagnosticOrder.create({
    data: {
      orderCode: "LAB-2026-0003",
      sampleCode: "SMP-UTT-9003",
      patientId: patient3User.patientProfile.id,
      branchId: uttaraBranch.id,
      testId: hba1cTest.id,
      orderedById: frontDeskStaff.id,
      status: "SAMPLE_COLLECTED",
      createdAt: twoHoursAgo,
      sampleCollectedAt: oneHourAgo,
      labNotes: "Sample received at Uttara phlebotomy desk.",
    },
  });

  // 12. Create Demo Invoices (1 PAID, 1 PARTIALLY_PAID showing BD counter flow)
  const paidInvoice = await prisma.invoice.create({
    data: {
      invoiceNumber: "INV-2026-0001",
      branchId: dhanmondiBranch.id,
      patientId: patient1User.patientProfile.id,
      appointmentId: pastApt.id,
      subtotal: 1300.0,
      discountAmount: 100.0,
      discountReason: "Senior / returning patient courtesy discount",
      netAmount: 1200.0,
      paidAmount: 1200.0,
      refundedAmount: 0.0,
      dueAmount: 0.0,
      status: "PAID",
      createdById: financeStaff.id,
      createdAt: pastCreatedAt,
      items: {
        create: [
          {
            itemType: "CONSULTATION",
            description: "Consultation - Dr. Nusrat Jahan",
            quantity: 1,
            unitPrice: 800.0,
            totalPrice: 800.0,
          },
          {
            itemType: "DIAGNOSTIC_TEST",
            description: "Complete Blood Count (CBC)",
            quantity: 1,
            unitPrice: 500.0,
            totalPrice: 500.0,
            diagnosticOrderId: publishedOrder.id,
          },
        ],
      },
    },
  });

  await prisma.paymentTransaction.create({
    data: {
      transactionCode: "TXN-2026-0001",
      invoiceId: paidInvoice.id,
      branchId: dhanmondiBranch.id,
      type: "PAYMENT",
      channel: "CASH",
      amount: 1200.0,
      status: "COMPLETED",
      note: "Full settlement at counter",
      recordedById: financeStaff.id,
    },
  });

  // Partially Paid Invoice at Uttara (1200 Consultation + 1200 Lipid = 2400; 1000 Paid, 1400 Due)
  const partialInvoice = await prisma.invoice.create({
    data: {
      invoiceNumber: "INV-2026-0002",
      branchId: uttaraBranch.id,
      patientId: patient1User.patientProfile.id,
      appointmentId: activeApt1.id,
      subtotal: 2400.0,
      discountAmount: 0.0,
      netAmount: 2400.0,
      paidAmount: 1000.0,
      refundedAmount: 0.0,
      dueAmount: 1400.0,
      status: "PARTIALLY_PAID",
      createdById: frontDeskStaff.id,
      items: {
        create: [
          {
            itemType: "CONSULTATION",
            description: "Consultation - Dr. Farhana Rahman",
            quantity: 1,
            unitPrice: 1200.0,
            totalPrice: 1200.0,
          },
          {
            itemType: "DIAGNOSTIC_TEST",
            description: "Fasting Lipid Profile",
            quantity: 1,
            unitPrice: 1200.0,
            totalPrice: 1200.0,
            diagnosticOrderId: pendingApprovalOrder.id,
          },
        ],
      },
    },
  });

  await prisma.paymentTransaction.create({
    data: {
      transactionCode: "TXN-2026-0002",
      invoiceId: partialInvoice.id,
      branchId: uttaraBranch.id,
      type: "PAYMENT",
      channel: "MFS_COUNTER",
      amount: 1000.0,
      status: "COMPLETED",
      note: "Partial bKash counter deposit; balance due at report collection",
      recordedById: frontDeskStaff.id,
    },
  });

  // 13. Seed Initial Notifications & Audit Logs
  await prisma.notification.createMany({
    data: [
      {
        userId: patient1User.id,
        title: "Lab Report Ready",
        message: "Your Complete Blood Count (CBC) report from Dhanmondi Center is now published.",
        type: "REPORT_READY",
        metadata: { orderCode: "LAB-2026-0001" },
      },
      {
        userId: patient1User.id,
        title: "Checked In for Consultation",
        message: "You are checked in at Medicore Uttara Flagship (Serial #1 - Dr. Farhana Rahman).",
        type: "QUEUE_UPDATE",
        metadata: { appointmentCode: "APT-DEMO-001", serialNumber: 1 },
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        actorId: drNusratUser.id,
        actorRole: "DOCTOR",
        branchId: dhanmondiBranch.id,
        action: "APPROVE_AND_PUBLISH_REPORT",
        entityType: "DiagnosticOrder",
        entityId: publishedOrder.id,
        beforeData: { status: "PENDING_APPROVAL" },
        afterData: { status: "PUBLISHED" },
        reason: "Verified CBC values against reference intervals",
      },
      {
        actorId: financeStaff.id,
        actorRole: "STAFF",
        branchId: dhanmondiBranch.id,
        action: "APPLY_INVOICE_DISCOUNT",
        entityType: "Invoice",
        entityId: paidInvoice.id,
        beforeData: { discountAmount: 0, netAmount: 1300 },
        afterData: { discountAmount: 100, netAmount: 1200 },
        reason: "Senior / returning patient courtesy discount",
      },
    ],
  });

  console.log("Medicore seed completed successfully!");
  console.log("Demo password for all accounts: Password@123");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
