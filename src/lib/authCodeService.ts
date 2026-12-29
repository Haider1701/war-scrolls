// Our own email-code system for sign-up verification and password reset.
// The route in src/routes/api/auth-code.ts wires this to the database and the
// email service; keeping the rules here lets tests run them with fakes.

export type Purpose = "signup" | "recovery";

export const CODE_TTL_MS = 10 * 60 * 1000; // a code works for 10 minutes
export const RESEND_WAIT_MS = 60 * 1000; // one email per address per minute
export const MAX_PER_EMAIL_HOUR = 5; // emails per address per hour
export const MAX_PER_IP_HOUR = 20; // emails per network per hour
export const MAX_ATTEMPTS = 5; // wrong guesses before a code stops working
/** Emails a day from the whole app. Below the email service's free daily quota (300),
 * so a few networks can't use it all up and stop every other player's codes. */
export const MAX_EMAILS_PER_DAY = 250;

export type CodeRow = {
  id: string;
  email: string;
  purpose: Purpose;
  code_hash: string;
  attempts: number;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
};

export type AuthUser = { id: string; confirmed: boolean };

export interface AuthCodeDeps {
  findUser(email: string): Promise<AuthUser | null>;
  createUser(email: string, password: string): Promise<{ id: string }>;
  updateUser(id: string, attrs: { password?: string; confirm?: boolean }): Promise<void>;
  /** Adds the account to the app's verified list (it can then use the app). */
  markVerified(id: string): Promise<void>;
  insertCode(row: { email: string; purpose: Purpose; code_hash: string; expires_at: string; ip: string | null }): Promise<void>;
  latestCode(email: string, purpose: Purpose): Promise<CodeRow | null>;
  /**
   * Uses up one try on a code, atomically: two requests at the same time can't both
   * see the same count. Returns the tries used after this one, or null when the code
   * already had MAX_ATTEMPTS tries (or is gone).
   */
  claimAttempt(id: string): Promise<number | null>;
  consumeCodes(email: string, purpose: Purpose): Promise<void>;
  countSince(field: "email" | "ip", value: string, sinceIso: string): Promise<number>;
  /** Codes sent by the whole app since then. */
  countAllSince(sinceIso: string): Promise<number>;
  /** Daily cap for the whole app; defaults to MAX_EMAILS_PER_DAY. */
  dailyCap?: number;
  lastSentAt(email: string, purpose: Purpose): Promise<string | null>;
  sendEmail(to: string, code: string, purpose: Purpose): Promise<void>;
  secret: string;
  now(): number;
  randomInt(maxExclusive: number): number;
}

export type Result = { status: number; body: Record<string, unknown> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 255 && EMAIL_RE.test(e) ? e : null;
}

function validPassword(p: unknown): p is string {
  return typeof p === "string" && p.length >= 6 && p.length <= 72;
}

/** A 6-digit code from a uniform random number. */
export function makeCode(randomInt: (max: number) => number): string {
  return String(randomInt(1_000_000)).padStart(6, "0");
}

/** HMAC of the code tied to its email and purpose, so stored hashes can't be reused. */
export async function hashCode(secret: string, email: string, purpose: Purpose, code: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${purpose}:${email}:${code}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const ok = (body: Record<string, unknown> = {}): Result => ({ status: 200, body: { ok: true, ...body } });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}): Result => ({ status, body: { error, ...extra } });

const WRONG_CODE = "That code is wrong or has expired. Check the newest email, or send a new code.";

export function createAuthCodeService(deps: AuthCodeDeps) {
  /** The send limits for an address and network. Returns a failure when one is hit. */
  async function limitHit(email: string, purpose: Purpose, ip: string | null): Promise<Result | null> {
    const now = deps.now();
    const last = await deps.lastSentAt(email, purpose);
    if (last) {
      const wait = RESEND_WAIT_MS - (now - Date.parse(last));
      if (wait > 0) return fail(429, `Wait ${Math.ceil(wait / 1000)} seconds before asking for another code.`, { retryAfter: Math.ceil(wait / 1000) });
    }
    const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    if ((await deps.countSince("email", email, hourAgo)) >= MAX_PER_EMAIL_HOUR) {
      return fail(429, "Too many codes were sent to this email. Try again in an hour.", { retryAfter: 3600 });
    }
    if (ip && (await deps.countSince("ip", ip, hourAgo)) >= MAX_PER_IP_HOUR) {
      return fail(429, "Too many codes were sent from this network. Try again in an hour.", { retryAfter: 3600 });
    }
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    if ((await deps.countAllSince(dayAgo)) >= (deps.dailyCap ?? MAX_EMAILS_PER_DAY)) {
      return fail(503, "We can't send more codes today. Try again tomorrow, or sign in with a link from your email.", { retryAfter: 3600 });
    }
    return null;
  }

  /** Checks the limits, then makes, stores and emails a new code. */
  async function issue(email: string, purpose: Purpose, ip: string | null): Promise<Result> {
    const limited = await limitHit(email, purpose, ip);
    if (limited) return limited;
    const now = deps.now();
    const code = makeCode(deps.randomInt);
    await deps.insertCode({
      email, purpose, ip,
      code_hash: await hashCode(deps.secret, email, purpose, code),
      expires_at: new Date(now + CODE_TTL_MS).toISOString(),
    });
    await deps.sendEmail(email, code, purpose);
    return ok({ retryAfter: RESEND_WAIT_MS / 1000 });
  }

  /** Creates the account (unverified) and emails a sign-up code. */
  async function signup(rawEmail: unknown, password: unknown, ip: string | null): Promise<Result> {
    const email = normalizeEmail(rawEmail);
    if (!email) return fail(400, "Enter a valid email address.");
    if (!validPassword(password)) return fail(400, "Password must be 6 to 72 characters.");
    const user = await deps.findUser(email);
    if (user?.confirmed) return fail(409, "An account with that email already exists. Try signing in.");
    // Limits come first, so a blocked request changes nothing.
    const limited = await limitHit(email, "signup", ip);
    if (limited) return limited;
    // A sign-up never changes the password of an account that already exists, even an
    // unverified one: anyone could type that email. The new password is set only when
    // the code from the inbox comes back with it (see verify).
    if (!user) await deps.createUser(email, password);
    return issue(email, "signup", ip);
  }

  /** Sends a new code. Answers the same way whether or not the account exists. */
  async function send(rawEmail: unknown, purpose: unknown, ip: string | null): Promise<Result> {
    const email = normalizeEmail(rawEmail);
    if (!email) return fail(400, "Enter a valid email address.");
    if (purpose !== "signup" && purpose !== "recovery") return fail(400, "Unknown request.");
    const user = await deps.findUser(email);
    const eligible = purpose === "recovery" ? !!user : !!user && !user.confirmed;
    if (!eligible) return ok({ retryAfter: RESEND_WAIT_MS / 1000 });
    return issue(email, purpose, ip);
  }

  /** Checks a code. Sign-up: marks the email verified. Reset: sets the new password. */
  async function verify(rawEmail: unknown, purpose: unknown, rawCode: unknown, password: unknown): Promise<Result> {
    const email = normalizeEmail(rawEmail);
    if (!email) return fail(400, "Enter a valid email address.");
    if (purpose !== "signup" && purpose !== "recovery") return fail(400, "Unknown request.");
    const code = typeof rawCode === "string" ? rawCode.replace(/\D/g, "") : "";
    if (code.length !== 6) return fail(400, "Enter the 6-digit code from the email.");
    if (purpose === "recovery" && !validPassword(password)) return fail(400, "Password must be 6 to 72 characters.");
    // Sign-up may send the password typed at sign-up; it is set once the code checks out.
    if (purpose === "signup" && password !== undefined && password !== null && !validPassword(password)) {
      return fail(400, "Password must be 6 to 72 characters.");
    }

    const row = await deps.latestCode(email, purpose);
    if (!row || row.consumed_at || Date.parse(row.expires_at) <= deps.now() || row.attempts >= MAX_ATTEMPTS) {
      return fail(400, WRONG_CODE);
    }
    // Every check uses up a try before the code is compared, atomically, so parallel
    // guesses can't all slip in under the limit.
    const used = await deps.claimAttempt(row.id);
    if (used === null) return fail(400, "Too many wrong tries. Send a new code.");
    const expected = await hashCode(deps.secret, email, purpose, code);
    if (!sameHash(expected, row.code_hash)) {
      return used >= MAX_ATTEMPTS
        ? fail(400, "Too many wrong tries. Send a new code.")
        : fail(400, WRONG_CODE);
    }
    const user = await deps.findUser(email);
    if (!user) return fail(400, WRONG_CODE);
    await deps.consumeCodes(email, purpose);
    // A reset code also proves the player owns the email, so it verifies it too.
    if (purpose === "signup") {
      // The newest password typed at sign-up wins, but only for an account that isn't
      // verified yet, and only now that the inbox has proved who is asking.
      const setPw = !user.confirmed && validPassword(password) ? { password } : {};
      await deps.updateUser(user.id, { ...setPw, confirm: true });
    }
    else await deps.updateUser(user.id, { password: password as string, confirm: !user.confirmed || undefined });
    // Either code proves the player owns the email.
    if (!user.confirmed) await deps.markVerified(user.id);
    return ok();
  }

  return { signup, send, verify };
}
