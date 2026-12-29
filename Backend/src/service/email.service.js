import nodemailer from "nodemailer";

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);

/**
 * Resolves the public Frontend origin for password-setup links inside onboarding emails.
 * Priority: explicit FRONTEND_URL env -> request Origin header -> first CORS_ORIGIN -> localhost.
 */
export const resolveFrontendBaseUrl = (requestOrigin = "") => {
  const configured = process.env.FRONTEND_URL?.trim();
  const origin = requestOrigin?.trim();
  const firstCors = process.env.CORS_ORIGIN?.split(",")
    .map((item) => item.trim())
    .find((item) => item && item !== "*");

  const baseUrl = configured || origin || firstCors || "http://localhost:5173";
  return baseUrl.replace(/\/+$/, "");
};

export const getSmtpConfig = () => {
  const user = (process.env.SMTP_MAIL || process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASSWORD || process.env.SMTP_PASS || "").trim();
  const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = parseInt(process.env.SMTP_PORT || "465", 10) || 465;

  return {
    user,
    pass,
    host,
    port,
    secure: port === 465,
  };
};

let cachedTransporter = null;
let cachedTransporterKey = "";

export const getEmailTransporter = () => {
  const cfg = getSmtpConfig();
  if (!cfg.user || !cfg.pass) {
    return null;
  }

  const key = `${cfg.host}:${cfg.port}:${cfg.user}:${cfg.pass}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });
    cachedTransporterKey = key;
  }

  return cachedTransporter;
};

/**
 * Builds both clean HTML and plain-text onboarding emails containing temporary credentials
 * and the direct password-setup login link.
 */
export const buildOnboardingEmailContent = ({
  fullName,
  email,
  role,
  staffDepartment = null,
  branchName = null,
  specialization = null,
  bmdcRegistration = null,
  temporaryPassword,
  frontendBaseUrl,
}) => {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const baseUrl = (frontendBaseUrl || resolveFrontendBaseUrl()).replace(
    /\/+$/,
    ""
  );
  const changePasswordUrl = `${baseUrl}/login?email=${encodeURIComponent(
    cleanEmail
  )}&onboarding=1`;

  const formattedDepartment = staffDepartment
    ? staffDepartment.replace(/_/g, " ")
    : null;
  const roleLabel =
    role === "DOCTOR"
      ? "Doctor"
      : role === "STAFF" && formattedDepartment
        ? `Staff (${formattedDepartment})`
        : role === "ADMIN"
          ? "Administrator"
          : String(role || "Team Member");

  const detailRows = [
    { label: "Role", value: roleLabel },
    ...(branchName ? [{ label: "Assigned Center", value: branchName }] : []),
    ...(specialization ? [{ label: "Specialization", value: specialization }] : []),
    ...(bmdcRegistration
      ? [{ label: "BM&DC Registration", value: bmdcRegistration }]
      : []),
    { label: "Sign-In Email", value: cleanEmail },
  ];

  const subject = `Welcome to MediCore — Your ${roleLabel} Account & Temporary Password`;

  const detailHtml = detailRows
    .map(
      (row) => `
        <tr>
          <td style="padding: 8px 0; color: #64748b; font-size: 13px; width: 155px; border-bottom: 1px solid #f1f5f9;">${escapeHtml(
            row.label
          )}</td>
          <td style="padding: 8px 0; color: #0f172a; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f1f5f9;">${escapeHtml(
            row.value
          )}</td>
        </tr>`
    )
    .join("");

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 24px 12px; background-color: #f3f6f5; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 580px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
    <tr>
      <td style="background: linear-gradient(135deg, #0f766e, #115e59); padding: 24px 28px; color: #ffffff;">
        <div style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #ccfbf1;">MediCore Healthcare &amp; Diagnostics</div>
        <h1 style="margin: 8px 0 0; font-size: 22px; line-height: 1.3; font-weight: 700; color: #ffffff;">Welcome to MediCore, ${escapeHtml(
          fullName
        )}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding: 28px;">
        <p style="margin: 0 0 18px; font-size: 15px; line-height: 1.6; color: #334155;">
          Your MediCore <strong>${escapeHtml(
            roleLabel
          )}</strong> account has been provisioned by an administrator. Please sign in using your temporary password below—you will be prompted immediately to set a personal password before accessing your workspace.
        </p>

        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 20px;">
          ${detailHtml}
        </table>

        <div style="background-color: #f0fdfa; border: 1px solid #99f6e4; border-radius: 12px; padding: 16px 20px; margin-bottom: 22px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #0f766e;">One-Time Temporary Password</div>
          <div style="margin-top: 6px; font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 20px; font-weight: 700; letter-spacing: 0.04em; color: #0f172a;">${escapeHtml(
            temporaryPassword
          )}</div>
          <div style="margin-top: 6px; font-size: 12px; color: #475569;">For security, this password must be changed immediately on your first sign-in.</div>
        </div>

        <div style="margin-bottom: 22px;">
          <a href="${escapeHtml(
            changePasswordUrl
          )}" style="display: inline-block; background-color: #0f766e; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 12px 22px; border-radius: 10px;">Sign In &amp; Change Password</a>
        </div>

        <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748b;">
          If the button above does not open, copy and paste this link into your browser:<br />
          <a href="${escapeHtml(
            changePasswordUrl
          )}" style="color: #0f766e; word-break: break-all;">${escapeHtml(
    changePasswordUrl
  )}</a>
        </p>
      </td>
    </tr>
    <tr>
      <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 28px; font-size: 12px; color: #64748b;">
        Sent securely by MediCore Account Provisioning. Never share your temporary password with anyone.
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  const textLines = [
    `Welcome to MediCore, ${fullName}!`,
    "",
    `Your MediCore ${roleLabel} account has been provisioned.`,
    ...detailRows.map((row) => `${row.label}: ${row.value}`),
    `Temporary Password: ${temporaryPassword}`,
    "",
    "Sign in and change your temporary password immediately at:",
    changePasswordUrl,
    "",
    "Note: On first sign-in, MediCore will automatically guide you to set your personal password.",
  ];

  return {
    subject,
    html,
    text: textLines.join("\n"),
    changePasswordUrl,
  };
};

/**
 * Sends an onboarding email with temporary credentials and password-change URL.
 * Never throws so database provisioning remains atomic even if SMTP fails temporarily.
 */
export const sendOnboardingEmail = async (payload, options = {}) => {
  const cleanEmail = String(payload?.email || "").trim().toLowerCase();
  const frontendBaseUrl =
    payload?.frontendBaseUrl || resolveFrontendBaseUrl(payload?.requestOrigin);

  const content = buildOnboardingEmailContent({
    ...payload,
    email: cleanEmail,
    frontendBaseUrl,
  });

  const cfg = getSmtpConfig();
  const transporter = options.transporter || getEmailTransporter();

  // Avoid sending live emails for dummy *.medicore.test users during automated tests
  if (
    process.env.NODE_ENV === "test" &&
    process.env.SEND_REAL_EMAIL_IN_TEST !== "true" &&
    !options.transporter
  ) {
    return {
      sent: true,
      skippedInTest: true,
      recipient: cleanEmail,
      changePasswordUrl: content.changePasswordUrl,
    };
  }

  if (!cfg.user || !transporter) {
    return {
      sent: false,
      recipient: cleanEmail,
      changePasswordUrl: content.changePasswordUrl,
      error: "SMTP_MAIL or SMTP_PASSWORD is not configured.",
    };
  }

  try {
    const info = await transporter.sendMail({
      from: `"MediCore Healthcare" <${cfg.user}>`,
      to: cleanEmail,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });

    return {
      sent: true,
      recipient: cleanEmail,
      messageId: info.messageId,
      changePasswordUrl: content.changePasswordUrl,
    };
  } catch (error) {
    console.error("[EmailService] Onboarding email delivery failed:", error.message);
    return {
      sent: false,
      recipient: cleanEmail,
      changePasswordUrl: content.changePasswordUrl,
      error: error.message || "Failed to send onboarding email.",
    };
  }
};
