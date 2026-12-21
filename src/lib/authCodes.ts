// Helpers for the email-code screens (sign-up verification and password reset).
// Kept free of React and Supabase so they can be tested on their own.

/** Codes are 6 to 8 digits, depending on the project's "Email OTP length" setting. */
export const CODE_MIN = 6;
export const CODE_MAX = 8;

/** Seconds to wait before another code can be sent to the same email. */
export const RESEND_COOLDOWN = 60;

/** Keep only digits, so pasting "123 456" or "Code: 123456" works. */
export function normalizeCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, CODE_MAX);
}

export function isCompleteCode(code: string): boolean {
  return /^\d+$/.test(code) && code.length >= CODE_MIN && code.length <= CODE_MAX;
}

type AuthErrLike = { code?: unknown; message?: unknown; status?: unknown } | null | undefined;

function parts(err: unknown) {
  const e = (err && typeof err === "object" ? err : { message: String(err ?? "") }) as Exclude<
    AuthErrLike,
    null | undefined
  >;
  return {
    code: typeof e.code === "string" ? e.code : "",
    msg: typeof e.message === "string" ? e.message : "",
    status: typeof e.status === "number" ? e.status : 0,
  };
}

/** How long the server says to wait before sending another email, if it said so. */
export function waitSecondsFrom(err: unknown): number | null {
  const { msg } = parts(err);
  const m = /after (\d+) seconds?/i.exec(msg);
  return m ? Math.min(3600, parseInt(m[1], 10)) : null;
}

export function isRateLimited(err: unknown): boolean {
  const { code, msg, status } = parts(err);
  return (
    status === 429 ||
    /rate_limit/.test(code) ||
    /rate limit|too many|for security purposes/i.test(msg)
  );
}

export function isEmailNotConfirmed(err: unknown): boolean {
  const { code, msg } = parts(err);
  return code === "email_not_confirmed" || /email not confirmed/i.test(msg);
}

/** A short message a player can act on, for any error from the code screens. */
export function codeErrorMessage(err: unknown, action: "verify" | "send" = "verify"): string {
  const { code, msg } = parts(err);
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You're offline. Reconnect and try again.";
  }
  if (/failed to fetch|network ?error|load failed|fetch failed|timeout/i.test(msg)) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  if (isRateLimited(err)) {
    const wait = waitSecondsFrom(err);
    return wait
      ? `Too many tries. Wait ${wait} seconds and try again.`
      : "Too many tries. Wait a minute and try again.";
  }
  if (code === "otp_expired" || /expired|invalid/i.test(msg)) {
    return "That code is wrong or has expired. Check the newest email, or send a new code.";
  }
  return action === "send"
    ? "Couldn't send the email. Try again in a moment."
    : "Couldn't check that code. Try again in a moment.";
}
