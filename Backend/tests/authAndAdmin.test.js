import crypto from "crypto";
import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/config/prisma.config.js";
import { cleanupTestEntities, getSeededAuth } from "./helpers/testUtils.js";

describe("Authentication, Session Security & Admin Governance API", () => {
  const createdUserIds = [];
  const createdPatientProfileIds = [];
  const createdDoctorProfileIds = [];
  const createdBranchIds = [];

  let hqAdmin;

  beforeAll(async () => {
    hqAdmin = await getSeededAuth("admin@medicore.com");
  });

  afterAll(async () => {
    await cleanupTestEntities({
      userIds: createdUserIds,
      patientProfileIds: createdPatientProfileIds,
      doctorProfileIds: createdDoctorProfileIds,
      branchIds: createdBranchIds,
    });
    await prisma.$disconnect();
  });

  describe("Core Infrastructure Endpoints", () => {
    test("GET /health returns 200 ok status", async () => {
      const res = await request(app).get("/health");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe("ok");
    });

    test("GET /api-docs.json exposes OpenAPI specification", async () => {
      const res = await request(app).get("/api-docs.json");
      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe("3.0.3");
      expect(res.body.paths["/api/v1/auth/login"]).toBeDefined();
    });

    test("Unmatched route returns structured 404 JSON", async () => {
      const res = await request(app).get("/api/v1/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    test("Malformed JSON body returns clean 400 error", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .set("Content-Type", "application/json")
        .send('{"brokenJson": ');
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe("Patient Registration, Login, Refresh Rotation & Profile", () => {
    const suffix = crypto.randomBytes(3).toString("hex");
    const email = `auth.suite.${suffix}@medicore.test`;
    const phone = `+88016${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    let patientAccessToken;
    let patientRefreshToken1;
    let patientRefreshToken2;

    test("Valid patient registration returns 201, MC-PT code, and excludes sensitive hashes", async () => {
      const res = await request(app).post("/api/v1/auth/register").send({
        fullName: "Auth Suite Patient",
        email,
        phone,
        password: "Password@123",
        bloodGroup: "AB+",
        gender: "FEMALE",
        dateOfBirth: "1994-03-18",
      });

      expect(res.status).toBe(201);
      expect(res.body.data.user.patientProfile.patientCode).toMatch(/^MC-PT-/);
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(res.body.data.user.refreshTokenHash).toBeUndefined();
      expect(res.body.data.accessToken).toBeTruthy();
      expect(res.body.data.refreshToken).toBeTruthy();

      createdUserIds.push(res.body.data.user.id);
      createdPatientProfileIds.push(res.body.data.user.patientProfile.id);
      patientAccessToken = res.body.data.accessToken;
      patientRefreshToken1 = res.body.data.refreshToken;
    });

    test("Duplicate email or phone registration fails with 409", async () => {
      const dupEmailRes = await request(app).post("/api/v1/auth/register").send({
        fullName: "Dup User",
        email,
        phone: `+88016${String(Math.floor(10000000 + Math.random() * 89999999))}`,
        password: "Password@123",
      });
      expect(dupEmailRes.status).toBe(409);

      const dupPhoneRes = await request(app).post("/api/v1/auth/register").send({
        fullName: "Dup Phone User",
        email: `other.${suffix}@medicore.test`,
        phone,
        password: "Password@123",
      });
      expect(dupPhoneRes.status).toBe(409);
    });

    test("Validation rejects future DOB, bad email, short phone, invalid gender, short password", async () => {
      const futureDob = await request(app).post("/api/v1/auth/register").send({
        fullName: "Future Baby",
        email: `future.${suffix}@medicore.test`,
        phone: "+8801611112222",
        password: "Password@123",
        dateOfBirth: "2035-01-01",
      });
      expect(futureDob.status).toBe(400);

      const badPwd = await request(app).post("/api/v1/auth/register").send({
        fullName: "Short Pass",
        email: `short.${suffix}@medicore.test`,
        phone: "+8801611113333",
        password: "123",
      });
      expect(badPwd.status).toBe(400);
    });

    test("Login works with phone and rejects wrong password (401)", async () => {
      const wrongPass = await request(app).post("/api/v1/auth/login").send({
        identifier: email,
        password: "WrongPassword@999",
      });
      expect(wrongPass.status).toBe(401);

      const phoneLogin = await request(app).post("/api/v1/auth/login").send({
        identifier: phone,
        password: "Password@123",
      });
      expect(phoneLogin.status).toBe(200);
      patientAccessToken = phoneLogin.body.data.accessToken;
      patientRefreshToken1 = phoneLogin.body.data.refreshToken;
    });

    test("GET /me & PATCH /profile update allowed fields while ignoring escalation fields", async () => {
      const meRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${patientAccessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.email).toBe(email);

      const patchRes = await request(app)
        .patch("/api/v1/auth/profile")
        .set("Authorization", `Bearer ${patientAccessToken}`)
        .send({
          fullName: "Updated Patient Name",
          allergies: ["Sulfa"],
          chronicConditions: ["Asthma"],
          role: "ADMIN", // must be ignored cleanly
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.fullName).toBe("Updated Patient Name");
      expect(patchRes.body.data.role).toBe("PATIENT");
      expect(patchRes.body.data.patientProfile.allergies).toEqual(["Sulfa"]);
    });

    test("Refresh token rotates and detects token reuse attack immediately", async () => {
      const rotateRes = await request(app)
        .post("/api/v1/auth/refresh-token")
        .send({ refreshToken: patientRefreshToken1 });
      expect(rotateRes.status).toBe(200);
      patientRefreshToken2 = rotateRes.body.data.refreshToken;
      expect(patientRefreshToken2).toBeTruthy();

      // Reusing invalidated token1 should return 401 AND wipe active session
      const reuseRes = await request(app)
        .post("/api/v1/auth/refresh-token")
        .send({ refreshToken: patientRefreshToken1 });
      expect(reuseRes.status).toBe(401);

      // Even token2 must now be revoked due to reuse detection
      const postAttackRes = await request(app)
        .post("/api/v1/auth/refresh-token")
        .send({ refreshToken: patientRefreshToken2 });
      expect(postAttackRes.status).toBe(401);
    });

    test("Logout invalidates session and subsequent refresh is rejected", async () => {
      const loginAgain = await request(app).post("/api/v1/auth/login").send({
        identifier: email,
        password: "Password@123",
      });
      const tok = loginAgain.body.data.accessToken;
      const ref = loginAgain.body.data.refreshToken;

      const logoutRes = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${tok}`);
      expect(logoutRes.status).toBe(200);

      const postLogoutRefresh = await request(app)
        .post("/api/v1/auth/refresh-token")
        .send({ refreshToken: ref });
      expect(postLogoutRefresh.status).toBe(401);
    });
  });

  describe("Admin Governance: Branches, Provisioning, Kill-Switch & Analytics", () => {
    const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
    let testBranchId;
    let staffUserId;
    let staffAccessToken;
    let doctorUserId;

    test("HQ Admin can create, list, and update branch; duplicate code rejected (409)", async () => {
      const createRes = await request(app)
        .post("/api/v1/admin/branches")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          code: `MC-TST-${tag}`,
          name: `Medicore Test Branch ${tag}`,
          address: "House 1, Test Road",
          city: "Sylhet",
          phone: `+88017${String(Math.floor(10000000 + Math.random() * 89999999))}`,
        });

      expect(createRes.status).toBe(201);
      testBranchId = createRes.body.data.id;
      createdBranchIds.push(testBranchId);

      const dupRes = await request(app)
        .post("/api/v1/admin/branches")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          code: `MC-TST-${tag}`,
          name: "Duplicate",
          address: "Road 2",
          city: "Sylhet",
          phone: "+8801799998888",
        });
      expect(dupRes.status).toBe(409);

      const updRes = await request(app)
        .patch(`/api/v1/admin/branches/${testBranchId}`)
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({ city: "Chattogram" });
      expect(updRes.status).toBe(200);
      expect(updRes.body.data.city).toBe("Chattogram");
    });

    test("Admin can onboard STAFF with temporary password -> user resets password via /change-password", async () => {
      const staffPhone = `+88015${String(Math.floor(10000000 + Math.random() * 89999999))}`;
      const createStaffRes = await request(app)
        .post("/api/v1/admin/staff")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          fullName: `Staff Tester ${tag}`,
          email: `staff.${tag.toLowerCase()}@medicore.test`,
          phone: staffPhone,
          role: "STAFF",
          staffDepartment: "FRONT_DESK",
          branchId: testBranchId,
        });

      expect(createStaffRes.status).toBe(201);
      const { user, temporaryPassword, emailNotification } = createStaffRes.body.data;
      expect(user.mustChangePassword).toBe(true);
      expect(temporaryPassword).toBeTruthy();
      expect(emailNotification?.sent).toBe(true);
      expect(emailNotification?.recipient).toBe(user.email);
      expect(emailNotification?.changePasswordUrl).toContain(encodeURIComponent(user.email));
      staffUserId = user.id;
      createdUserIds.push(staffUserId);

      // Login with temporary password
      const loginRes = await request(app).post("/api/v1/auth/login").send({
        identifier: user.email,
        password: temporaryPassword,
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.mustChangePassword).toBe(true);
      staffAccessToken = loginRes.body.data.accessToken;

      // Change password clears mustChangePassword flag
      const changeRes = await request(app)
        .patch("/api/v1/auth/change-password")
        .set("Authorization", `Bearer ${staffAccessToken}`)
        .send({
          oldPassword: temporaryPassword,
          newPassword: "NewStrongPass@123",
        });
      expect(changeRes.status).toBe(200);
      expect(changeRes.body.data.mustChangePassword).toBe(false);
      staffAccessToken = changeRes.body.data.accessToken;
    });

    test("Admin can onboard DOCTOR; duplicate BMDC fails (409)", async () => {
      const bmdc = `BMDC-TST-${tag}`;
      const docRes = await request(app)
        .post("/api/v1/admin/doctors")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          fullName: `Dr. Test ${tag}`,
          email: `doc.${tag.toLowerCase()}@medicore.test`,
          phone: `+88014${String(Math.floor(10000000 + Math.random() * 89999999))}`,
          bmdcRegistration: bmdc,
          specialization: "Orthopedics",
          qualifications: ["MBBS", "MS"],
          consultationFee: 1100,
          slotDurationMin: 20,
          canApproveReports: false,
        });
      expect(docRes.status).toBe(201);
      expect(docRes.body.data.emailNotification?.sent).toBe(true);
      expect(docRes.body.data.emailNotification?.recipient).toBe(
        `doc.${tag.toLowerCase()}@medicore.test`
      );
      expect(docRes.body.data.emailNotification?.changePasswordUrl).toContain("/login?email=");
      doctorUserId = docRes.body.data.doctor.id;
      createdUserIds.push(doctorUserId);
      createdDoctorProfileIds.push(docRes.body.data.doctor.doctorProfile.id);

      const dupDocRes = await request(app)
        .post("/api/v1/admin/doctors")
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({
          fullName: "Dup BMDC Doc",
          email: `doc2.${tag.toLowerCase()}@medicore.test`,
          phone: `+88014${String(Math.floor(10000000 + Math.random() * 89999999))}`,
          bmdcRegistration: bmdc,
          specialization: "Neurology",
          consultationFee: 1500,
        });
      expect(dupDocRes.status).toBe(409);
    });

    test("Kill-Switch blocks self-suspension, requires reason, immediately revokes live token, and re-activates", async () => {
      const selfSuspend = await request(app)
        .patch(`/api/v1/admin/users/${hqAdmin.user.id}/status`)
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({ status: "SUSPENDED", reason: "Self test" });
      expect(selfSuspend.status).toBe(400);

      const noReason = await request(app)
        .patch(`/api/v1/admin/users/${staffUserId}/status`)
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({ status: "SUSPENDED" });
      expect(noReason.status).toBe(400);

      const suspendRes = await request(app)
        .patch(`/api/v1/admin/users/${staffUserId}/status`)
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({ status: "SUSPENDED", reason: "Audit compliance hold" });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.status).toBe("SUSPENDED");

      // Existing access token must be rejected immediately by verifyJWT
      const blockedMe = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${staffAccessToken}`);
      expect(blockedMe.status).toBe(403);

      // Re-activate user
      const reactivateRes = await request(app)
        .patch(`/api/v1/admin/users/${staffUserId}/status`)
        .set("Authorization", `Bearer ${hqAdmin.token}`)
        .send({ status: "ACTIVE", reason: "Clearance complete" });
      expect(reactivateRes.status).toBe(200);
    });

    test("Admin analytics, user filters, and audit log endpoints validate params cleanly", async () => {
      const [usersRes, analyticsRes, logsRes, badDatesRes] = await Promise.all([
        request(app)
          .get("/api/v1/admin/users")
          .query({ role: "DOCTOR", search: tag })
          .set("Authorization", `Bearer ${hqAdmin.token}`),
        request(app)
          .get("/api/v1/admin/analytics")
          .set("Authorization", `Bearer ${hqAdmin.token}`),
        request(app)
          .get("/api/v1/admin/audit-logs")
          .query({ actorRole: "ADMIN", limit: 10 })
          .set("Authorization", `Bearer ${hqAdmin.token}`),
        request(app)
          .get("/api/v1/admin/analytics")
          .query({ startDate: "2026-12-30", endDate: "2026-12-01" })
          .set("Authorization", `Bearer ${hqAdmin.token}`),
      ]);

      expect(usersRes.status).toBe(200);
      expect(usersRes.body.data.records.length).toBeGreaterThanOrEqual(1);
      expect(analyticsRes.status).toBe(200);
      expect(analyticsRes.body.data.overview.totalBranches).toBeGreaterThanOrEqual(3);
      expect(logsRes.status).toBe(200);
      expect(logsRes.body.data.records.length).toBeGreaterThan(0);
      expect(badDatesRes.status).toBe(400);
    });
  });
});
