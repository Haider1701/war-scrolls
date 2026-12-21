// New accounts must prove their email before the app opens for them.
// The database keeps the list (verified_accounts, migration 0022); these
// helpers are the parts the app and the server share, kept here for tests.

/** Sign-in methods that only work for someone who can open the account's inbox. */
const EMAIL_PROVING_METHODS = new Set([
  "otp",
  "magiclink",
  "recovery",
  "email/signup",
  "invite",
  "email_change",
]);

/** The claims of a JWT (not checked: only use after the server has checked the token). */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(part.length / 4) * 4, "=");
    const text =
      typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** True when the session was started from a link or code sent to the account's email. */
export function sessionProvesEmail(claims: Record<string, unknown> | null): boolean {
  const amr = claims?.["amr"];
  if (!Array.isArray(amr)) return false;
  return amr.some((m) => {
    const method =
      typeof m === "string"
        ? m
        : m && typeof m === "object"
          ? (m as { method?: unknown }).method
          : null;
    return typeof method === "string" && EMAIL_PROVING_METHODS.has(method);
  });
}

/**
 * What the app does with the answer from is_verified_account():
 * true -> open the app; false -> show "verify your email";
 * an error (the database update isn't in yet) -> open the app, so nobody is
 * locked out before the update is applied.
 */
export function gateFromCheck(data: unknown, error: unknown): "open" | "verify" {
  if (error) return "open";
  return data === false ? "verify" : "open";
}

/** False only when the database says this account hasn't verified its email (see migration 0022). */
export async function accountIsVerified(client: {
  rpc: (fn: string) => PromiseLike<{ data: unknown; error: unknown }>;
}): Promise<boolean> {
  const { data, error } = await client.rpc("is_verified_account");
  return gateFromCheck(data, error) === "open";
}

export const VERIFY_FIRST = "Verify your email first. Sign out and back in to get a code.";
