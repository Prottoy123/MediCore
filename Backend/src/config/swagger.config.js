// Small helpers to keep OpenAPI 3.0 definitions clean and readable
const jsonBody = (properties, required = [], example = undefined) => ({
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        ...(required.length ? { required } : {}),
        properties,
      },
      ...(example ? { example } : {}),
    },
  },
});

const pathParam = (name, description) => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string" },
  description,
});

const queryParam = (name, description, type = "string", required = false) => ({
  name,
  in: "query",
  required,
  schema: { type },
  description,
});

const authRequired = [{ bearerAuth: [] }];

export const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "Medicore Healthcare & Diagnostic Center API",
    version: "1.0.0",
    description:
      "Multi-branch healthcare & diagnostic operations platform engineered with PostgreSQL row-level locking (SELECT ... FOR UPDATE), optimistic concurrency control (version), strict diagnostic state-machine enforcement, counter billing ledger (future payment-gateway ready), Socket.io live queues, and immutable audit trails.\n\n**Demo Password (all seeded accounts):** `Password@123`\n- HQ Admin: `admin@medicore.com`\n- Doctor (Cardiology): `doctor.farhana@medicore.com`\n- Doctor (Internal Medicine / Report Approver): `doctor.mahmud@medicore.com`\n- Doctor (Pathology Chief / Report Approver): `doctor.nusrat@medicore.com`\n- Staff (Front Desk - Uttara): `frontdesk.uttara@medicore.com`\n- Staff (Lab - Uttara): `lab.uttara@medicore.com`\n- Staff (Finance - Uttara): `finance.uttara@medicore.com`\n- Staff (Operations - Dhanmondi): `ops.dhanmondi@medicore.com`\n- Patient (Global): `patient.rafiq@medicore.com` (`MC-PT-1001`)",
  },
  servers: [
    {
      url: "/",
      description: "Active Origin Server (works on localhost and Render)",
    },
    ...(process.env.SWAGGER_SERVER_URL
      ? [
          {
            url: process.env.SWAGGER_SERVER_URL,
            description: "Configured Medicore API Server",
          },
        ]
      : []),
  ],
  tags: [
    { name: "System", description: "Service Health & Availability" },
    { name: "Auth", description: "Authentication, JWT Refresh Rotation & Role-Safe Profiles" },
    { name: "Admin", description: "Multi-Branch Management, Staff/Doctor Provisioning, Analytics & Audit Logs" },
    { name: "Appointments", description: "Discovery, Schedules, Row-Locked Booking, Live Queue & Emergency Cascade" },
    { name: "Diagnostics", description: "Test Catalog, Sample-to-Report State Machine & Authorized Doctor Approval" },
    { name: "Billing", description: "BD Counter Billing, Discounts, Partial Payments, Refunds & Financial Summary" },
    { name: "Notifications", description: "In-App User Alerts & Read Receipts" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Paste the accessToken returned by POST /api/v1/auth/login",
      },
    },
    schemas: {
      ApiResponse: {
        type: "object",
        properties: {
          statusCode: { type: "integer", example: 200 },
          data: { type: "object" },
          message: { type: "string", example: "Success" },
          success: { type: "boolean", example: true },
        },
      },
      ApiError: {
        type: "object",
        properties: {
          statusCode: { type: "integer", example: 409 },
          message: { type: "string", example: "Conflict detected" },
          success: { type: "boolean", example: false },
        },
      },
    },
  },
  paths: {
    // ===================== SYSTEM =====================
    "/health": {
      get: {
        tags: ["System"],
        summary: "Public health check endpoint (uptime, environment & timestamp)",
        responses: {
          200: { description: "Server is healthy" },
        },
      },
    },

    // ===================== AUTH =====================
    "/api/v1/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new unified cross-branch patient (PATIENT only; ADMIN/STAFF blocked with 403)",
        requestBody: jsonBody(
          {
            fullName: { type: "string" },
            email: { type: "string" },
            phone: { type: "string" },
            password: { type: "string" },
            bloodGroup: { type: "string" },
            gender: { type: "string", enum: ["MALE", "FEMALE", "OTHER"] },
            dateOfBirth: { type: "string", example: "1995-05-14" },
            emergencyContact: { type: "string" },
            address: { type: "string" },
          },
          ["fullName", "email", "phone", "password"],
          {
            fullName: "Ariful Haque",
            email: "ariful@example.com",
            phone: "+8801712345678",
            password: "Password@123",
            bloodGroup: "O+",
            gender: "MALE",
          }
        ),
        responses: {
          201: { description: "Patient registered with unified patientCode" },
          403: { description: "Blocked attempt to register as non-PATIENT role" },
          409: { description: "Duplicate email or phone" },
        },
      },
    },
    "/api/v1/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login with identifier (email or phone) + password (returns Access & Refresh tokens)",
        requestBody: jsonBody(
          {
            identifier: { type: "string", description: "Email address or phone number (aliases: email, phone)" },
            email: { type: "string" },
            phone: { type: "string" },
            password: { type: "string" },
          },
          ["password"],
          { identifier: "admin@medicore.com", password: "Password@123" }
        ),
        responses: {
          200: { description: "Login successful" },
          401: { description: "Invalid credentials" },
          403: { description: "Account suspended or pending" },
        },
      },
    },
    "/api/v1/auth/refresh-token": {
      post: {
        tags: ["Auth"],
        summary: "Rotate refresh token (revokes session immediately on token reuse detection)",
        requestBody: jsonBody({ refreshToken: { type: "string" } }),
        responses: {
          200: { description: "New accessToken & refreshToken pair issued" },
          401: { description: "Invalid, expired, or reused refresh token" },
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Logout and invalidate stored refresh token hash",
        security: authRequired,
        responses: { 200: { description: "Logged out successfully" } },
      },
    },
    "/api/v1/auth/change-password": {
      patch: {
        tags: ["Auth"],
        summary: "Change password for any role & clear mustChangePassword quarantine flag",
        security: authRequired,
        requestBody: jsonBody(
          { oldPassword: { type: "string" }, newPassword: { type: "string" } },
          ["oldPassword", "newPassword"]
        ),
        responses: {
          200: { description: "Password updated and tokens rotated" },
          401: { description: "Current password incorrect" },
        },
      },
    },
    "/api/v1/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get hydrated current user session with profile & branch details",
        security: authRequired,
        responses: { 200: { description: "Current user returned" } },
      },
    },
    "/api/v1/auth/profile": {
      patch: {
        tags: ["Auth"],
        summary: "Unified allowlisted profile update (Patient medical fields / Doctor fee & qualifications)",
        security: authRequired,
        requestBody: jsonBody({
          fullName: { type: "string" },
          phone: { type: "string" },
          gender: { type: "string", enum: ["MALE", "FEMALE", "OTHER"] },
          dateOfBirth: { type: "string", example: "1990-05-14" },
          bloodGroup: { type: "string" },
          allergies: { type: "array", items: { type: "string" } },
          chronicConditions: { type: "array", items: { type: "string" } },
          emergencyContact: { type: "string" },
          address: { type: "string" },
          specialization: { type: "string" },
          consultationFee: { type: "number" },
          slotDurationMin: { type: "integer" },
          qualifications: { type: "array", items: { type: "string" } },
        }),
        responses: {
          200: { description: "Profile updated safely without overwriting omitted fields" },
          400: { description: "Validation failed or active appointments block slotDurationMin change" },
        },
      },
    },

    // ===================== ADMIN =====================
    "/api/v1/admin/branches": {
      get: {
        tags: ["Admin"],
        summary: "List branches with operational counts (ADMIN)",
        security: authRequired,
        parameters: [
          queryParam("city", "Filter by city"),
          queryParam("isActive", "Filter by active flag (true/false)", "boolean"),
        ],
        responses: { 200: { description: "Branches list fetched" } },
      },
      post: {
        tags: ["Admin"],
        summary: "Create a new branch (HQ Admin only)",
        security: authRequired,
        requestBody: jsonBody(
          {
            code: { type: "string" },
            name: { type: "string" },
            address: { type: "string" },
            city: { type: "string" },
            phone: { type: "string" },
          },
          ["code", "name", "address", "city", "phone"],
          {
            code: "MC-CTG-GEC",
            name: "Medicore Chattogram GEC",
            address: "CDA Avenue, GEC Circle",
            city: "Chattogram",
            phone: "+8801700001009",
          }
        ),
        responses: {
          201: { description: "Branch created" },
          403: { description: "Branch-scoped admin blocked" },
          409: { description: "Duplicate branch code" },
        },
      },
    },
    "/api/v1/admin/branches/{branchId}": {
      patch: {
        tags: ["Admin"],
        summary: "Update branch details or toggle isActive (ADMIN)",
        security: authRequired,
        parameters: [pathParam("branchId", "Branch UUID")],
        requestBody: jsonBody({
          name: { type: "string" },
          address: { type: "string" },
          city: { type: "string" },
          phone: { type: "string" },
          isActive: { type: "boolean" },
        }),
        responses: { 200: { description: "Branch updated" } },
      },
    },
    "/api/v1/admin/staff": {
      post: {
        tags: ["Admin"],
        summary: "Provision STAFF (FRONT_DESK/LAB/FINANCE/OPERATIONS) or ADMIN with one-time temp password",
        security: authRequired,
        requestBody: jsonBody(
          {
            fullName: { type: "string" },
            email: { type: "string" },
            phone: { type: "string" },
            role: { type: "string", enum: ["STAFF", "ADMIN"] },
            staffDepartment: {
              type: "string",
              enum: ["FRONT_DESK", "LAB", "FINANCE", "OPERATIONS"],
            },
            branchId: { type: "string" },
          },
          ["fullName", "email", "phone", "staffDepartment", "branchId"]
        ),
        responses: { 201: { description: "Account created with one-time temporaryPassword" } },
      },
    },
    "/api/v1/admin/doctors": {
      post: {
        tags: ["Admin"],
        summary: "Onboard verified doctor with BM&DC registration and report approval flag",
        security: authRequired,
        requestBody: jsonBody(
          {
            fullName: { type: "string" },
            email: { type: "string" },
            phone: { type: "string" },
            bmdcRegistration: { type: "string" },
            specialization: { type: "string" },
            qualifications: { type: "array", items: { type: "string" } },
            consultationFee: { type: "number" },
            slotDurationMin: { type: "integer" },
            canApproveReports: { type: "boolean" },
          },
          ["fullName", "email", "phone", "bmdcRegistration", "specialization", "consultationFee"]
        ),
        responses: { 201: { description: "Doctor onboarded" }, 409: { description: "Duplicate email/phone/BM&DC" } },
      },
    },
    "/api/v1/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "Paginated user directory with role, department, branch & search filters",
        security: authRequired,
        parameters: [
          queryParam("role", "ADMIN | DOCTOR | STAFF | PATIENT"),
          queryParam("staffDepartment", "FRONT_DESK | LAB | FINANCE | OPERATIONS"),
          queryParam("branchId", "Filter by branch UUID"),
          queryParam("status", "ACTIVE | PENDING | SUSPENDED"),
          queryParam("search", "Search name, email, or phone"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size (max 100)", "integer"),
        ],
        responses: { 200: { description: "Paginated users list" } },
      },
    },
    "/api/v1/admin/users/{userId}/status": {
      patch: {
        tags: ["Admin"],
        summary: "Account status kill-switch (revokes refresh session on SUSPENDED; self-lock blocked)",
        security: authRequired,
        parameters: [pathParam("userId", "Target user UUID")],
        requestBody: jsonBody(
          {
            status: { type: "string", enum: ["ACTIVE", "PENDING", "SUSPENDED"] },
            reason: { type: "string" },
          },
          ["status"]
        ),
        responses: {
          200: { description: "Status updated and logged" },
          400: { description: "Self-suspension blocked or missing suspension reason" },
        },
      },
    },
    "/api/v1/admin/analytics": {
      get: {
        tags: ["Admin"],
        summary: "Branch-wise operations, diagnostic pipeline & revenue analytics",
        security: authRequired,
        parameters: [
          queryParam("branchId", "Optional branch UUID filter"),
          queryParam("startDate", "YYYY-MM-DD"),
          queryParam("endDate", "YYYY-MM-DD"),
        ],
        responses: { 200: { description: "Aggregated analytics & branchBreakdown returned" } },
      },
    },
    "/api/v1/admin/audit-logs": {
      get: {
        tags: ["Admin"],
        summary: "Read-only immutable audit log viewer with multi-field filtering",
        security: authRequired,
        parameters: [
          queryParam("branchId", "Branch UUID"),
          queryParam("actorId", "Actor User UUID"),
          queryParam("actorRole", "ADMIN | DOCTOR | STAFF | PATIENT"),
          queryParam("action", "Action keyword (e.g., REFUND, EMERGENCY)"),
          queryParam("entityType", "Appointment | DiagnosticOrder | Invoice | User"),
          queryParam("entityId", "Target entity UUID"),
          queryParam("startDate", "YYYY-MM-DD"),
          queryParam("endDate", "YYYY-MM-DD"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size", "integer"),
        ],
        responses: { 200: { description: "Paginated immutable audit trail" } },
      },
    },

    // ===================== APPOINTMENTS =====================
    "/api/v1/appointments/branches": {
      get: {
        tags: ["Appointments"],
        summary: "Public list of active diagnostic/healthcare branches",
        responses: { 200: { description: "Active branches returned" } },
      },
    },
    "/api/v1/appointments/doctors": {
      get: {
        tags: ["Appointments"],
        summary: "Public doctor discovery across branches (data-minimized: no personal email/phone)",
        parameters: [
          queryParam("branchId", "Filter doctors serving a specific branch"),
          queryParam("specialization", "Filter by specialty"),
          queryParam("search", "Search doctor name or specialization"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size", "integer"),
        ],
        responses: { 200: { description: "Verified doctors with multi-branch schedules" } },
      },
    },
    "/api/v1/appointments/slots": {
      get: {
        tags: ["Appointments"],
        summary: "Real-time appointment slot availability by doctor & date",
        parameters: [
          queryParam("doctorId", "DoctorProfile UUID", "string", true),
          queryParam("date", "YYYY-MM-DD", "string", true),
          queryParam("branchId", "Optional Branch UUID"),
          queryParam("onlyAvailable", "Return only AVAILABLE slots (true/false)", "boolean"),
        ],
        responses: { 200: { description: "Slot list returned" } },
      },
    },
    "/api/v1/appointments/schedules": {
      post: {
        tags: ["Appointments"],
        summary: "Create recurring doctor shift with cross-branch overlap protection (ADMIN / OPERATIONS)",
        security: authRequired,
        requestBody: jsonBody(
          {
            doctorId: { type: "string" },
            branchId: { type: "string" },
            dayOfWeek: { type: "integer", minimum: 0, maximum: 6 },
            startTime: { type: "string", example: "17:00" },
            endTime: { type: "string", example: "20:00" },
            slotDurationMin: { type: "integer", example: 15 },
            roomNumber: { type: "string", example: "Room 302" },
          },
          ["doctorId", "branchId", "dayOfWeek", "startTime", "endTime"]
        ),
        responses: { 201: { description: "Schedule created" }, 409: { description: "Overlapping shift conflict" } },
      },
    },
    "/api/v1/appointments/slots/generate": {
      post: {
        tags: ["Appointments"],
        summary: "Idempotently generate bookable date slots from a doctor schedule (ADMIN / FRONT_DESK / OPERATIONS)",
        security: authRequired,
        requestBody: jsonBody(
          {
            doctorId: { type: "string" },
            branchId: { type: "string" },
            slotDate: { type: "string", example: "2026-12-30" },
            startTime: { type: "string" },
            endTime: { type: "string" },
            slotDurationMin: { type: "integer" },
          },
          ["doctorId", "branchId", "slotDate"]
        ),
        responses: { 201: { description: "Slots generated" } },
      },
    },
    "/api/v1/appointments/book": {
      post: {
        tags: ["Appointments"],
        summary: "Concurrency-safe booking (PostgreSQL SELECT ... FOR UPDATE) + auto-generated counter invoice",
        security: authRequired,
        requestBody: jsonBody(
          {
            slotId: { type: "string" },
            chiefComplaint: { type: "string" },
            patientId: { type: "string", description: "Required only for walk-in STAFF booking" },
            patientCode: { type: "string", description: "Alternative to patientId for STAFF booking" },
          },
          ["slotId"]
        ),
        responses: {
          201: { description: "Appointment booked and UNPAID counter invoice generated" },
          409: { description: "Slot already claimed by concurrent request (Race Condition prevented)" },
        },
      },
    },
    "/api/v1/appointments/queue": {
      get: {
        tags: ["Appointments"],
        summary: "Live serial queue & estimated wait time (anonymized for PATIENT role)",
        security: authRequired,
        parameters: [
          queryParam("branchId", "Branch UUID", "string", true),
          queryParam("doctorId", "DoctorProfile UUID (auto-resolved for DOCTOR)"),
          queryParam("date", "YYYY-MM-DD (defaults to today)"),
        ],
        responses: { 200: { description: "Live queue snapshot with currentServingSerial & estimatedWaitMinutes" } },
      },
    },
    "/api/v1/appointments/my": {
      get: {
        tags: ["Appointments"],
        summary: "Paginated appointments scoped to logged-in Patient (all branches), Doctor, or Staff branch",
        security: authRequired,
        parameters: [
          queryParam("status", "Filter by AppointmentStatus"),
          queryParam("date", "YYYY-MM-DD"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size", "integer"),
        ],
        responses: { 200: { description: "Appointments fetched" } },
      },
    },
    "/api/v1/appointments/emergency-cascade": {
      post: {
        tags: ["Appointments"],
        summary: "Atomically DELAY or CANCEL_SHIFT and notify all affected patients via DB + Socket.io",
        security: authRequired,
        requestBody: jsonBody(
          {
            branchId: { type: "string" },
            doctorId: { type: "string" },
            date: { type: "string", example: "2026-12-29" },
            action: { type: "string", enum: ["DELAY", "CANCEL_SHIFT"] },
            delayMinutes: { type: "integer", example: 30 },
            reason: { type: "string", example: "Emergency surgical procedure" },
          },
          ["branchId", "date", "action", "reason"]
        ),
        responses: { 200: { description: "Affected patients updated and notified in one transaction" } },
      },
    },
    "/api/v1/appointments/patients/search": {
      get: {
        tags: ["Appointments"],
        summary: "Quick patient lookup by unified MC-PT code, fullName, or phone (ADMIN / DOCTOR / STAFF)",
        security: authRequired,
        parameters: [
          queryParam("q", "Search query (patientCode, name, or phone)"),
        ],
        responses: {
          200: { description: "Up to 10 matching active patient profiles returned" },
          403: { description: "Patients blocked from searching other patients" },
        },
      },
    },
    "/api/v1/appointments/patients/{identifier}/clinical-summary": {
      get: {
        tags: ["Appointments"],
        summary: "Unified cross-branch patient history & published reports (IDOR protected)",
        security: authRequired,
        parameters: [pathParam("identifier", "PatientProfile UUID or unified patientCode (e.g., MC-PT-1001)")],
        responses: {
          200: { description: "Unified clinical summary returned" },
          403: { description: "Doctor has no treatment relationship with patient" },
        },
      },
    },
    "/api/v1/appointments/{appointmentId}/cancel": {
      patch: {
        tags: ["Appointments"],
        summary: "Cancel appointment, reopen future slot & void unpaid consultation invoice (Optimistic Lock)",
        security: authRequired,
        parameters: [pathParam("appointmentId", "Appointment UUID")],
        requestBody: jsonBody({ reason: { type: "string" }, version: { type: "integer" } }),
        responses: { 200: { description: "Cancelled" }, 409: { description: "Stale version conflict" } },
      },
    },
    "/api/v1/appointments/{appointmentId}/status": {
      patch: {
        tags: ["Appointments"],
        summary: "Advance queue status (BOOKED -> CHECKED_IN -> IN_CONSULTATION -> COMPLETED) with version lock",
        security: authRequired,
        parameters: [pathParam("appointmentId", "Appointment UUID")],
        requestBody: jsonBody(
          {
            status: { type: "string", enum: ["CHECKED_IN", "IN_CONSULTATION", "COMPLETED", "NO_SHOW"] },
            version: { type: "integer", example: 1 },
            doctorNotes: { type: "string" },
          },
          ["status", "version"]
        ),
        responses: {
          200: { description: "Queue status advanced and broadcast via Socket.io" },
          400: { description: "Invalid state transition" },
          409: { description: "Stale version — modified by another user" },
        },
      },
    },

    // ===================== DIAGNOSTICS =====================
    "/api/v1/diagnostics/tests": {
      get: {
        tags: ["Diagnostics"],
        summary: "Public diagnostic test catalog with pricing & reference ranges",
        parameters: [
          queryParam("category", "Hematology | Biochemistry | Cardiology | Immunology"),
          queryParam("search", "Search by test code or name"),
          queryParam("includeInactive", "Include inactive catalog items (true/false)", "boolean"),
        ],
        responses: { 200: { description: "Catalog fetched" } },
      },
      post: {
        tags: ["Diagnostics"],
        summary: "Add new test to master catalog (ADMIN)",
        security: authRequired,
        requestBody: jsonBody(
          {
            code: { type: "string" },
            name: { type: "string" },
            category: { type: "string" },
            sampleType: { type: "string" },
            price: { type: "number" },
            turnaroundHours: { type: "integer" },
            referenceRanges: { type: "object" },
          },
          ["code", "name", "category", "sampleType", "price"]
        ),
        responses: { 201: { description: "Test added" } },
      },
    },
    "/api/v1/diagnostics/tests/{testId}": {
      patch: {
        tags: ["Diagnostics"],
        summary: "Update diagnostic test pricing or metadata (ADMIN)",
        security: authRequired,
        parameters: [pathParam("testId", "DiagnosticTest UUID")],
        requestBody: jsonBody({
          name: { type: "string" },
          category: { type: "string" },
          sampleType: { type: "string" },
          price: { type: "number" },
          turnaroundHours: { type: "integer" },
          referenceRanges: { type: "object" },
          isActive: { type: "boolean" },
        }),
        responses: { 200: { description: "Test updated" } },
      },
    },
    "/api/v1/diagnostics/orders": {
      post: {
        tags: ["Diagnostics"],
        summary: "Create diagnostic lab order + linked counter invoice (DOCTOR / FRONT_DESK / OPERATIONS / ADMIN)",
        security: authRequired,
        requestBody: jsonBody(
          {
            patientId: { type: "string" },
            patientCode: { type: "string" },
            testId: { type: "string" },
            branchId: { type: "string" },
            appointmentId: { type: "string" },
            labNotes: { type: "string" },
          },
          ["testId"]
        ),
        responses: { 201: { description: "Diagnostic order and invoice created" } },
      },
      get: {
        tags: ["Diagnostics"],
        summary: "Role & branch-scoped diagnostic orders (unpublished draft results hidden from PATIENT)",
        security: authRequired,
        parameters: [
          queryParam("status", "ORDERED | SAMPLE_COLLECTED | IN_LAB | PENDING_APPROVAL | PUBLISHED | CANCELLED"),
          queryParam("branchId", "Branch UUID"),
          queryParam("search", "Search orderCode, sampleCode, patient, or test name"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size", "integer"),
        ],
        responses: { 200: { description: "Orders fetched" } },
      },
    },
    "/api/v1/diagnostics/orders/{orderId}": {
      get: {
        tags: ["Diagnostics"],
        summary: "Get single diagnostic order / printable digital report (IDOR & draft-privacy protected)",
        security: authRequired,
        parameters: [pathParam("orderId", "DiagnosticOrder UUID")],
        responses: { 200: { description: "Order details returned" }, 403: { description: "IDOR or cross-branch access denied" } },
      },
    },
    "/api/v1/diagnostics/orders/{orderId}/status": {
      patch: {
        tags: ["Diagnostics"],
        summary: "Lab workflow progression (ORDERED -> SAMPLE_COLLECTED -> IN_LAB -> PENDING_APPROVAL; PUBLISHED blocked 403)",
        security: authRequired,
        parameters: [pathParam("orderId", "DiagnosticOrder UUID")],
        requestBody: jsonBody(
          {
            status: { type: "string", enum: ["SAMPLE_COLLECTED", "IN_LAB", "PENDING_APPROVAL"] },
            version: { type: "integer", example: 1 },
            labNotes: { type: "string" },
            resultData: {
              type: "array",
              description: "Required when moving to PENDING_APPROVAL",
              items: {
                type: "object",
                properties: {
                  parameter: { type: "string" },
                  value: { type: "string" },
                  unit: { type: "string" },
                  range: { type: "string" },
                  flag: { type: "string", enum: ["NORMAL", "HIGH", "LOW", "CRITICAL"] },
                },
              },
            },
          },
          ["status", "version"]
        ),
        responses: {
          200: { description: "Order progressed and version incremented" },
          400: { description: "Invalid state jump or missing resultData" },
          403: { description: "LAB staff blocked from publishing directly" },
          409: { description: "Optimistic lock conflict (stale version)" },
        },
      },
    },
    "/api/v1/diagnostics/orders/{orderId}/review": {
      patch: {
        tags: ["Diagnostics"],
        summary: "Authorized doctor/pathologist review (APPROVE -> PUBLISHED + patient alert, or REJECT -> IN_LAB)",
        security: authRequired,
        parameters: [pathParam("orderId", "DiagnosticOrder UUID")],
        requestBody: jsonBody(
          {
            decision: { type: "string", enum: ["APPROVE", "REJECT"] },
            clinicalRemarks: { type: "string" },
            version: { type: "integer", example: 1 },
          },
          ["decision", "version"]
        ),
        responses: {
          200: { description: "Report published or returned to lab" },
          403: { description: "Doctor lacks canApproveReports privilege" },
          409: { description: "Stale version conflict" },
        },
      },
    },
    "/api/v1/diagnostics/orders/{orderId}/cancel": {
      patch: {
        tags: ["Diagnostics"],
        summary: "Cancel diagnostic order before lab processing begins",
        security: authRequired,
        parameters: [pathParam("orderId", "DiagnosticOrder UUID")],
        requestBody: jsonBody({ reason: { type: "string" }, version: { type: "integer" } }, ["reason"]),
        responses: { 200: { description: "Order cancelled" } },
      },
    },

    // ===================== BILLING =====================
    "/api/v1/billing/summary": {
      get: {
        tags: ["Billing"],
        summary: "Branch financial summary & payment channel breakdown (ADMIN / FINANCE / OPERATIONS)",
        security: authRequired,
        parameters: [
          queryParam("branchId", "Branch UUID"),
          queryParam("startDate", "YYYY-MM-DD"),
          queryParam("endDate", "YYYY-MM-DD"),
        ],
        responses: { 200: { description: "Financial summary returned" } },
      },
    },
    "/api/v1/billing/invoices": {
      post: {
        tags: ["Billing"],
        summary: "Create multi-item counter invoice with optional audited discount",
        security: authRequired,
        requestBody: jsonBody(
          {
            patientId: { type: "string" },
            patientCode: { type: "string", description: "Alternative to patientId (e.g., MC-PT-1001)" },
            branchId: { type: "string" },
            appointmentId: { type: "string" },
            discountAmount: { type: "number" },
            discountReason: { type: "string" },
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  itemType: { type: "string", enum: ["CONSULTATION", "DIAGNOSTIC_TEST", "OTHER"] },
                  description: { type: "string" },
                  quantity: { type: "integer" },
                  unitPrice: { type: "number" },
                  diagnosticOrderId: { type: "string" },
                },
              },
            },
          },
          ["items"]
        ),
        responses: { 201: { description: "Invoice created" }, 409: { description: "Duplicate diagnosticOrderId billing blocked" } },
      },
      get: {
        tags: ["Billing"],
        summary: "List invoices (Patient sees own; Staff sees branch; LAB/DOCTOR blocked 403)",
        security: authRequired,
        parameters: [
          queryParam("status", "UNPAID | PARTIALLY_PAID | PAID | REFUNDED | VOID"),
          queryParam("branchId", "Branch UUID"),
          queryParam("search", "Search invoiceNumber or patient"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size", "integer"),
        ],
        responses: { 200: { description: "Invoices fetched" } },
      },
    },
    "/api/v1/billing/invoices/{invoiceId}": {
      get: {
        tags: ["Billing"],
        summary: "Get single invoice with line items and payment/refund ledger",
        security: authRequired,
        parameters: [pathParam("invoiceId", "Invoice UUID")],
        responses: { 200: { description: "Invoice returned" }, 403: { description: "IDOR or cross-branch block" } },
      },
    },
    "/api/v1/billing/invoices/{invoiceId}/pay": {
      post: {
        tags: ["Billing"],
        summary: "Record full or partial counter payment (row-locked, overpayment-safe, idempotencyKey supported)",
        security: authRequired,
        parameters: [pathParam("invoiceId", "Invoice UUID")],
        requestBody: jsonBody(
          {
            amount: { type: "number", example: 500 },
            channel: { type: "string", enum: ["CASH", "CARD_POS", "MFS_COUNTER"] },
            note: { type: "string" },
            version: { type: "integer" },
            idempotencyKey: { type: "string" },
          },
          ["amount", "channel"]
        ),
        responses: {
          201: { description: "Payment recorded and due balance recalculated" },
          200: { description: "Idempotent replay returned without double-charging" },
          400: { description: "Overpayment blocked or ONLINE_GATEWAY rejected on counter endpoint" },
          409: { description: "Version conflict" },
        },
      },
    },
    "/api/v1/billing/invoices/{invoiceId}/discount": {
      patch: {
        tags: ["Billing"],
        summary: "Apply audited discount (FINANCE / OPERATIONS / ADMIN only; row-locked + version checked)",
        security: authRequired,
        parameters: [pathParam("invoiceId", "Invoice UUID")],
        requestBody: jsonBody(
          {
            discountAmount: { type: "number", example: 150 },
            reason: { type: "string", example: "Senior citizen discount" },
            version: { type: "integer", example: 1 },
          },
          ["discountAmount", "reason", "version"]
        ),
        responses: { 200: { description: "Discount applied" }, 409: { description: "Version conflict" } },
      },
    },
    "/api/v1/billing/invoices/{invoiceId}/refund": {
      post: {
        tags: ["Billing"],
        summary: "Process atomic refund (FINANCE / OPERATIONS / ADMIN only; excess refund blocked)",
        security: authRequired,
        parameters: [pathParam("invoiceId", "Invoice UUID")],
        requestBody: jsonBody(
          {
            amount: { type: "number", example: 300 },
            channel: { type: "string", enum: ["CASH", "CARD_POS", "MFS_COUNTER"] },
            reason: { type: "string", example: "Diagnostic test cancelled prior to collection" },
            version: { type: "integer" },
          },
          ["amount", "channel", "reason"]
        ),
        responses: {
          201: { description: "Refund recorded, balance updated & AuditLog written" },
          400: { description: "Refund exceeds refundable collected balance" },
          403: { description: "FRONT_DESK or unauthorized staff blocked" },
        },
      },
    },

    // ===================== NOTIFICATIONS =====================
    "/api/v1/notifications": {
      get: {
        tags: ["Notifications"],
        summary: "Fetch current user's paginated notifications + unreadCount",
        security: authRequired,
        parameters: [
          queryParam("onlyUnread", "Filter only unread alerts (true/false)", "boolean"),
          queryParam("page", "Page number", "integer"),
          queryParam("limit", "Page size", "integer"),
        ],
        responses: { 200: { description: "Notifications returned" } },
      },
    },
    "/api/v1/notifications/read-all": {
      patch: {
        tags: ["Notifications"],
        summary: "Mark all unread notifications as read for current user",
        security: authRequired,
        responses: { 200: { description: "All notifications marked as read" } },
      },
    },
    "/api/v1/notifications/{notificationId}/read": {
      patch: {
        tags: ["Notifications"],
        summary: "Mark a single notification as read (ownership checked)",
        security: authRequired,
        parameters: [pathParam("notificationId", "Notification UUID")],
        responses: { 200: { description: "Marked as read" }, 403: { description: "IDOR block" } },
      },
    },
  },
};

export default swaggerSpec;
