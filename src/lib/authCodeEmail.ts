// The email that carries a sign-up or password-reset code, sent through Brevo's
// transactional email API (free plan: 300 emails a day).

import type { Purpose } from "./authCodeService";

export type CodeEmail = { subject: string; text: string; html: string };

export function buildCodeEmail(code: string, purpose: Purpose, appName = "Ember Codex"): CodeEmail {
  const safeCode = code.replace(/\D/g, "").slice(0, 8);
  const what = purpose === "signup" ? "verify your email" : "reset your password";
  const subject = `${safeCode} is your ${appName} code`;
  const ignore =
    purpose === "signup"
      ? "If you didn't create an account, you can ignore this email."
      : "If you didn't ask to reset your password, you can ignore this email. Your password stays the same.";
  const text = [
    `Your ${appName} code is: ${safeCode}`,
    "",
    `Enter it in the app to ${what}. It works for 10 minutes.`,
    "",
    ignore,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#140d08;font-family:Georgia,serif;color:#f3e3c3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="420" cellpadding="0" cellspacing="0" style="max-width:420px;background:#22160d;border:1px solid #6b3a12;border-radius:10px">
<tr><td style="padding:28px 28px 8px;text-align:center;font-size:22px;color:#ffb347">${appName}</td></tr>
<tr><td style="padding:8px 28px;text-align:center;font-size:15px">Enter this code in the app to ${what}:</td></tr>
<tr><td style="padding:16px 28px;text-align:center;font-size:36px;letter-spacing:8px;font-weight:bold;color:#ff8a1f">${safeCode}</td></tr>
<tr><td style="padding:8px 28px;text-align:center;font-size:13px;color:#c8b08a">It works for 10 minutes.</td></tr>
<tr><td style="padding:8px 28px 28px;text-align:center;font-size:12px;color:#a08a6a">${ignore}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export type MailConfig = { apiKey: string; fromEmail: string; fromName: string };

export function mailConfigFromEnv(env: Record<string, string | undefined>): MailConfig | null {
  const apiKey = env["BREVO_API_KEY"]?.trim();
  const fromEmail = env["EMAIL_FROM"]?.trim();
  if (!apiKey || !fromEmail) return null;
  return { apiKey, fromEmail, fromName: env["EMAIL_FROM_NAME"]?.trim() || "Ember Codex" };
}

export async function sendWithBrevo(
  cfg: MailConfig,
  to: string,
  mail: CodeEmail,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": cfg.apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: cfg.fromEmail, name: cfg.fromName },
      to: [{ email: to }],
      subject: mail.subject,
      textContent: mail.text,
      htmlContent: mail.html,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Brevo returned ${res.status}: ${detail.slice(0, 200)}`);
  }
}
