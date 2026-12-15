const getEmailConfig = () => {
  const apiKey = process.env.RESEND_API_KEY;
  const from =
    process.env.RESEND_FROM || "Campus Connect <noreply@campus-connect.com.ng>";

  if (!apiKey) {
    const error = new Error("Resend API key is not configured.");
    error.code = "EMAIL_CONFIG_MISSING";
    throw error;
  }

  return { apiKey, from };
};

const emailPurposes = [
  "signup",
  "reset",
  "email_change",
  "terms_declined",
  "broadcast",
];

export const logEmailDeliveryFailure = (purpose, error) => {
  const safePurpose = emailPurposes.includes(purpose) ? purpose : "unknown";
  const safeCode =
    typeof error?.code === "string" && /^[A-Z0-9_-]{1,32}$/.test(error.code)
      ? error.code
      : "UNKNOWN";
  const statusCode = Number.isInteger(error?.statusCode)
    ? error.statusCode
    : undefined;

  console.error("Email delivery failed", {
    purpose: safePurpose,
    code: safeCode,
    ...(statusCode ? { statusCode } : {}),
  });
};

const validateRecipient = (to) => {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to))) {
    const error = new Error("A valid recipient email is required.");
    error.code = "EMAIL_INVALID_RECIPIENT";
    throw error;
  }
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const brandedEmailHtml = ({ title, body, actionUrl, actionLabel }) => `
  <!DOCTYPE html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${escapeHtml(title)}</title>
    </head>
    <body style="margin:0;padding:24px;background:#f3f6fb;font-family:Arial,sans-serif;color:#0f172a;">
      <main style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <header style="padding:24px 32px;background:linear-gradient(135deg,#1d4ed8,#0f172a);color:#ffffff;">
          <p style="margin:0;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#bfdbfe;">Campus Connect</p>
          <h1 style="margin:8px 0 0;font-size:25px;">${escapeHtml(title)}</h1>
        </header>
        <section style="padding:28px 32px;font-size:15px;line-height:1.7;color:#334155;">
          ${body}
          <p style="margin:24px 0;">
            <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;">${escapeHtml(actionLabel)}</a>
          </p>
          <p style="margin:20px 0 0;font-size:13px;color:#64748b;">Campus Connect • Secure student communication</p>
        </section>
      </main>
    </body>
  </html>
`;

const sendResendEmail = async ({
  to,
  subject,
  text,
  html,
  purpose,
  idempotencyKey,
}) => {
  try {
    validateRecipient(to);
    const { apiKey, from } = getEmailConfig();
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    let response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          from,
          to: [String(to).trim().toLowerCase()],
          subject,
          text,
          html,
        }),
      });
    } finally {
      clearTimeout(timeoutId);
    }
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error("Resend could not deliver the email.");
      error.code = "RESEND_API_ERROR";
      error.statusCode = response.status;
      throw error;
    }

    if (!data.id) {
      const error = new Error("Resend did not return an email ID.");
      error.code = "RESEND_INVALID_RESPONSE";
      throw error;
    }

    return { id: data.id };
  } catch (error) {
    logEmailDeliveryFailure(purpose, error);
    throw error;
  }
};

const buildOtpEmailHtml = ({ purpose, otp, expiresInMinutes }) => {
  const title =
    purpose === "signup"
      ? "Verify your Campus Connect account"
      : purpose === "email_change"
        ? "Verify your new Campus Connect email"
        : "Reset your Campus Connect password";
  const actionText =
    purpose === "signup"
      ? "verify your email address"
      : purpose === "email_change"
        ? "confirm your new email address"
        : "reset your password";

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${title}</title>
      </head>
      <body style="margin:0;padding:0;background:#f3f6fb;font-family:Arial,sans-serif;color:#0f172a;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:linear-gradient(135deg,#1d4ed8,#0f172a);padding:24px 32px;color:#ffffff;">
            <h1 style="margin:0;font-size:28px;">Campus Connect</h1>
          </div>
          <div style="padding:32px;">
            <p style="margin:0 0 16px;font-size:16px;">Hello,</p>
            <p style="margin:0 0 16px;font-size:16px;line-height:1.6;">Use the verification code below to ${actionText}.</p>
            <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:24px;text-align:center;margin:20px 0;">
              <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#1e3a8a;margin-bottom:12px;">Your code</div>
              <div style="font-size:38px;font-weight:700;letter-spacing:8px;color:#0f172a;">${escapeHtml(otp)}</div>
            </div>
            <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#475569;">This code expires in ${escapeHtml(expiresInMinutes)} minutes. Do not share it with anyone.</p>
            <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">If you did not request this, ignore this email. No changes will be made to your account.</p>
          </div>
          <div style="padding:0 32px 28px;font-size:12px;color:#64748b;text-align:center;">Campus Connect • Secure student communication</div>
        </div>
      </body>
    </html>
  `;
};

export const sendOtpEmail = async ({ to, otp, purpose, expiresInMinutes }) => {
  const subject =
    purpose === "signup"
      ? "Verify your Campus Connect account"
      : purpose === "email_change"
        ? "Verify your new Campus Connect email"
        : "Campus Connect password reset code";
  const text = [
    "Campus Connect",
    "",
    purpose === "signup"
      ? "Use this code to verify your email address:"
      : purpose === "email_change"
        ? "Use this code to confirm your new email address:"
        : "Use this code to reset your password:",
    `Code: ${otp}`,
    `This code expires in ${expiresInMinutes} minutes.`,
    "Do not share this code with anyone.",
    "",
    "If you did not request this email, ignore it.",
  ].join("\n");

  await sendResendEmail({
    to,
    subject,
    text,
    html: buildOtpEmailHtml({ purpose, otp, expiresInMinutes }),
    purpose,
  });
  return true;
};

export const getFrontendLoginUrl = () => {
  const configuredUrl = process.env.FRONTEND_URL;
  if (!configuredUrl) {
    const error = new Error("The frontend login URL is not configured.");
    error.code = "EMAIL_LOGIN_URL_NOT_CONFIGURED";
    throw error;
  }
  const loginUrl = new URL(configuredUrl);
  const localHost = ["localhost", "127.0.0.1"].includes(loginUrl.hostname);
  if (
    !["https:", "http:"].includes(loginUrl.protocol) ||
    (loginUrl.protocol === "http:" && !localHost) ||
    loginUrl.username ||
    loginUrl.password
  ) {
    const error = new Error("The frontend login URL is not configured securely.");
    error.code = "EMAIL_INVALID_LOGIN_URL";
    throw error;
  }
  loginUrl.pathname = "/";
  loginUrl.search = "";
  loginUrl.hash = "";
  return loginUrl;
};

export const getTermsLoginUrl = () => {
  const loginUrl = getFrontendLoginUrl();
  loginUrl.searchParams.set("terms", "required");
  return loginUrl.toString();
};

export const sendTermsDeclinedEmail = async ({
  to,
  loginUrl,
  termsVersion,
}) => {
  const body = `
    <p>Hello,</p>
    <p>You declined the current Campus Connect Terms and Conditions (${escapeHtml(termsVersion)}). Your account has been signed out, and access to Campus Connect remains restricted until you sign in and actively accept the current Terms.</p>
    <p>The link below only opens the Campus Connect login page. It does not accept the Terms for you. After logging in, review the current Terms and select the unchecked acceptance box to continue.</p>
  `;
  return sendResendEmail({
    to,
    subject: "Action required to restore your Campus Connect access",
    text: [
      "Campus Connect",
      "",
      `You declined the current Terms and Conditions (${termsVersion}).`,
      "Your account has been signed out. Access remains restricted until you sign in and actively accept the current Terms.",
      "",
      "The following link opens the Campus Connect login page only; it does not accept the Terms. After logging in, review the current Terms and select the unchecked acceptance box to continue.",
      loginUrl,
    ].join("\n"),
    html: brandedEmailHtml({
      title: "Your access is paused",
      body,
      actionUrl: loginUrl,
      actionLabel: "Log in and review the Terms",
    }),
    purpose: "terms_declined",
  });
};

export const sendBroadcastEmail = async ({
  to,
  title,
  message,
  category,
  loginUrl,
  idempotencyKey,
}) => {
  const body = `
    <p style="margin:0 0 8px;color:#64748b;font-size:13px;font-weight:700;">${escapeHtml(category)}</p>
    <h2 style="margin:0 0 16px;color:#0f172a;font-size:21px;">${escapeHtml(title)}</h2>
    <p style="margin:0;white-space:pre-wrap;">${escapeHtml(message)}</p>
  `;
  return sendResendEmail({
    to,
    subject: `Campus Connect announcement: ${title}`,
    text: [
      "Campus Connect",
      category,
      title,
      "",
      message,
      "",
      `Log in to Campus Connect: ${loginUrl}`,
    ].join("\n"),
    html: brandedEmailHtml({
      title: "Campus Connect announcement",
      body,
      actionUrl: loginUrl,
      actionLabel: "Open Campus Connect",
    }),
    purpose: "broadcast",
    idempotencyKey,
  });
};
