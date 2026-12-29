import { jest } from "@jest/globals";
import {
  buildOnboardingEmailContent,
  getSmtpConfig,
  resolveFrontendBaseUrl,
  sendOnboardingEmail,
} from "../src/service/email.service.js";

describe("Staff & Doctor Onboarding Email Service", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test("resolveFrontendBaseUrl respects FRONTEND_URL, requestOrigin, CORS_ORIGIN, and localhost fallback", () => {
    process.env.FRONTEND_URL = "https://medicore-nu-ten.vercel.app/";
    expect(resolveFrontendBaseUrl("http://localhost:5173")).toBe(
      "https://medicore-nu-ten.vercel.app"
    );

    delete process.env.FRONTEND_URL;
    expect(resolveFrontendBaseUrl("http://localhost:5173/")).toBe(
      "http://localhost:5173"
    );

    process.env.CORS_ORIGIN = "*, https://medicore-nu-ten.vercel.app";
    expect(resolveFrontendBaseUrl("")).toBe(
      "https://medicore-nu-ten.vercel.app"
    );
  });

  test("buildOnboardingEmailContent escapes HTML and embeds temporary password and password-setup link", () => {
    const content = buildOnboardingEmailContent({
      fullName: 'Dr. <script>alert("xss")</script> Hasan',
      email: "dr.hasan@medicore.com",
      role: "DOCTOR",
      specialization: "Cardiology",
      bmdcRegistration: "BMDC-A-99001",
      temporaryPassword: "Mc@a1b2c3d4",
      frontendBaseUrl: "https://medicore-nu-ten.vercel.app",
    });

    expect(content.changePasswordUrl).toBe(
      "https://medicore-nu-ten.vercel.app/login?email=dr.hasan%40medicore.com&onboarding=1"
    );
    expect(content.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(content.html).not.toContain("<script>");
    expect(content.html).toContain("Mc@a1b2c3d4");
    expect(content.html).toContain("BMDC-A-99001");
    expect(content.text).toContain("Temporary Password: Mc@a1b2c3d4");
    expect(content.text).toContain(content.changePasswordUrl);
  });

  test("sendOnboardingEmail dispatches email through transporter and returns delivery metadata", async () => {
    process.env.SMTP_MAIL = "suzandaniels46@gmail.com";
    process.env.SMTP_PASSWORD = "app-password-placeholder";
    process.env.FRONTEND_URL = "https://medicore-nu-ten.vercel.app";

    const sendMailMock = jest.fn().mockResolvedValue({ messageId: "<msg-123@medicore>" });

    const result = await sendOnboardingEmail(
      {
        fullName: "Nadia Akter",
        email: "nadia@medicore.com",
        role: "STAFF",
        staffDepartment: "FRONT_DESK",
        branchName: "Medicore Uttara Flagship",
        temporaryPassword: "Mc@f9e8d7c6",
      },
      { transporter: { sendMail: sendMailMock } }
    );

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailArgs = sendMailMock.mock.calls[0][0];
    expect(mailArgs.from).toContain("suzandaniels46@gmail.com");
    expect(mailArgs.to).toBe("nadia@medicore.com");
    expect(mailArgs.subject).toContain("Staff (FRONT DESK)");
    expect(mailArgs.html).toContain("Medicore Uttara Flagship");
    expect(mailArgs.html).toContain("Mc@f9e8d7c6");
    expect(result).toEqual({
      sent: true,
      recipient: "nadia@medicore.com",
      messageId: "<msg-123@medicore>",
      changePasswordUrl:
        "https://medicore-nu-ten.vercel.app/login?email=nadia%40medicore.com&onboarding=1",
    });
  });

  test("sendOnboardingEmail fails gracefully without throwing if SMTP rejects or credentials are missing", async () => {
    process.env.SMTP_MAIL = "suzandaniels46@gmail.com";
    process.env.SMTP_PASSWORD = "bad-password";

    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const failingTransporter = {
      sendMail: jest.fn().mockRejectedValue(new Error("Invalid login")),
    };

    const failResult = await sendOnboardingEmail(
      {
        fullName: "Test Staff",
        email: "staff@medicore.com",
        role: "STAFF",
        staffDepartment: "LAB",
        temporaryPassword: "Mc@11223344",
      },
      { transporter: failingTransporter }
    );

    expect(failResult.sent).toBe(false);
    expect(failResult.error).toContain("Invalid login");
    expect(failResult.changePasswordUrl).toContain("/login?email=staff%40medicore.com");
    errSpy.mockRestore();

    delete process.env.SMTP_MAIL;
    delete process.env.SMTP_PASSWORD;
    expect(getSmtpConfig().user).toBe("");
    const missingCfgResult = await sendOnboardingEmail(
      {
        fullName: "Test Staff",
        email: "staff@medicore.com",
        role: "STAFF",
        staffDepartment: "LAB",
        temporaryPassword: "Mc@11223344",
      },
      { transporter: failingTransporter }
    );
    expect(missingCfgResult.sent).toBe(false);
    expect(missingCfgResult.error).toContain("not configured");
  });
});
