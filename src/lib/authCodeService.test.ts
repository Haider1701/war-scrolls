import { describe, expect, it } from "vitest";
import { createAuthCodeService, hashCode, makeCode, normalizeEmail, type AuthCodeDeps, type CodeRow, type Purpose } from "./authCodeService";
import { buildCodeEmail, mailConfigFromEnv, sendWithBrevo } from "./authCodeEmail";

type User = { id: string; email: string; password: string; confirmed: boolean };

function fakeWorld(nextCodes: number[] = [123456]) {
  let clock = Date.parse("2026-12-16T05:00:00Z");
  let seq = 0;
  const users: User[] = [];
  const rows: (CodeRow & { ip: string | null })[] = [];
  const sent: { to: string; code: string; purpose: Purpose }[] = [];
  const marked: string[] = [];
  const queue = [...nextCodes];
  const deps: AuthCodeDeps = {
    async findUser(email) {
      const u = users.find((x) => x.email === email);
      return u ? { id: u.id, confirmed: u.confirmed } : null;
    },
    async createUser(email, password) {
      const u = { id: `u${++seq}`, email, password, confirmed: false };
      users.push(u);
      return { id: u.id };
    },
    async updateUser(id, attrs) {
      const u = users.find((x) => x.id === id)!;
      if (attrs.password) u.password = attrs.password;
      if (attrs.confirm) u.confirmed = true;
    },
    async markVerified(id) {
      marked.push(id);
      users.find((x) => x.id === id)!.confirmed = true;
    },
    async insertCode(row) {
      rows.push({ ...row, id: `c${++seq}`, attempts: 0, consumed_at: null, created_at: new Date(clock).toISOString() });
    },
    async latestCode(email, purpose) {
      const list = rows.filter((r) => r.email === email && r.purpose === purpose);
      const last = list[list.length - 1];
      // A copy, like a real database read: it goes stale while other requests run.
      return last ? { ...last } : null;
    },
    async claimAttempt(id) {
      // One step, like the database's compare-and-set update.
      const r = rows.find((x) => x.id === id);
      if (!r || r.consumed_at || r.attempts >= 5) return null;
      r.attempts += 1;
      return r.attempts;
    },
    async consumeCodes(email, purpose) {
      rows.filter((r) => r.email === email && r.purpose === purpose && !r.consumed_at).forEach((r) => { r.consumed_at = new Date(clock).toISOString(); });
    },
    async countSince(field, value, since) {
      return rows.filter((r) => r[field] === value && r.created_at >= since).length;
    },
    async countAllSince(since) {
      return rows.filter((r) => r.created_at >= since).length;
    },
    async lastSentAt(email, purpose) {
      const list = rows.filter((r) => r.email === email && r.purpose === purpose);
      return list[list.length - 1]?.created_at ?? null;
    },
    async sendEmail(to, code, purpose) { sent.push({ to, code, purpose }); },
    secret: "test-secret",
    now: () => clock,
    randomInt: () => queue.shift() ?? 111111,
  };
  return { deps, users, rows, sent, marked, svc: createAuthCodeService(deps), tick: (ms: number) => { clock += ms; } };
}

describe("helpers", () => {
  it("normalizes emails and makes 6-digit codes", () => {
    expect(normalizeEmail("  Hero@Example.COM ")).toBe("hero@example.com");
    expect(normalizeEmail("nope")).toBeNull();
    expect(normalizeEmail(42)).toBeNull();
    expect(makeCode(() => 42)).toBe("000042");
    expect(makeCode(() => 999999)).toBe("999999");
  });
  it("ties the hash to email and purpose", async () => {
    const a = await hashCode("s", "a@b.co", "signup", "123456");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashCode("s", "a@b.co", "recovery", "123456")).not.toBe(a);
    expect(await hashCode("s", "c@b.co", "signup", "123456")).not.toBe(a);
    expect(await hashCode("s", "a@b.co", "signup", "123456")).toBe(a);
  });
});

describe("sign-up", () => {
  it("creates an unverified account, emails a code, and verifies it", async () => {
    const w = fakeWorld([654321]);
    const r = await w.svc.signup("New@Player.com", "secret1", "1.1.1.1");
    expect(r.status).toBe(200);
    expect(w.users[0]).toMatchObject({ email: "new@player.com", confirmed: false });
    expect(w.sent).toEqual([{ to: "new@player.com", code: "654321", purpose: "signup" }]);
    expect(w.rows[0].code_hash).not.toContain("654321");
    expect((await w.svc.verify("new@player.com", "signup", "654 321", undefined)).status).toBe(200);
    expect(w.users[0].confirmed).toBe(true);
    expect(w.marked).toEqual(["u1"]);
    // The same code can't be used twice.
    expect((await w.svc.verify("new@player.com", "signup", "654321", undefined)).status).toBe(400);
  });
  it("a second sign-up can't change the password of an unverified account", async () => {
    const w = fakeWorld([111222, 333444]);
    await w.svc.signup("victim@a.co", "victim1", "1.1.1.1");
    w.tick(61_000);
    // Someone else signs up with the same email and their own password.
    expect((await w.svc.signup("victim@a.co", "attacker1", "2.2.2.2")).status).toBe(200);
    expect(w.users[0].password).toBe("victim1");
    // The owner of the inbox enters the newest code; their password stands.
    expect((await w.svc.verify("victim@a.co", "signup", "333444", "victim1")).status).toBe(200);
    expect(w.users[0].password).toBe("victim1");
    expect(w.users[0].confirmed).toBe(true);
  });
  it("the inbox owner's verify sets the password they typed at their latest sign-up", async () => {
    const w = fakeWorld([111222, 333444]);
    await w.svc.signup("hero@a.co", "first11", null);
    w.tick(61_000);
    await w.svc.signup("hero@a.co", "second2", null);
    expect(w.users[0].password).toBe("first11");
    expect((await w.svc.verify("hero@a.co", "signup", "333444", "second2")).status).toBe(200);
    expect(w.users[0].password).toBe("second2");
  });
  it("a rate-limited sign-up creates no account", async () => {
    const w = fakeWorld();
    for (let i = 0; i < 20; i++) expect((await w.svc.signup(`p${i}@a.co`, "secret1", "9.9.9.9")).status).toBe(200);
    expect((await w.svc.signup("late@a.co", "secret1", "9.9.9.9")).status).toBe(429);
    expect(w.users.find((u) => u.email === "late@a.co")).toBeUndefined();
  });
  it("refuses an email that already has a verified account", async () => {
    const w = fakeWorld();
    w.users.push({ id: "x", email: "hero@a.co", password: "p", confirmed: true });
    const r = await w.svc.signup("hero@a.co", "secret1", null);
    expect(r.status).toBe(409);
    expect(w.sent).toHaveLength(0);
  });
  it("checks email and password", async () => {
    const w = fakeWorld();
    expect((await w.svc.signup("bad", "secret1", null)).status).toBe(400);
    expect((await w.svc.signup("a@b.co", "123", null)).status).toBe(400);
    expect(w.users).toHaveLength(0);
  });
});

describe("password reset", () => {
  it("sends a code and sets the new password", async () => {
    const w = fakeWorld([222333]);
    w.users.push({ id: "x", email: "hero@a.co", password: "old", confirmed: true });
    expect((await w.svc.send("hero@a.co", "recovery", null)).status).toBe(200);
    expect(w.sent[0]).toEqual({ to: "hero@a.co", code: "222333", purpose: "recovery" });
    expect((await w.svc.verify("hero@a.co", "recovery", "222333", "123")).status).toBe(400); // password too short
    expect(w.users[0].password).toBe("old");
    expect((await w.svc.verify("hero@a.co", "recovery", "222333", "newpass1")).status).toBe(200);
    expect(w.users[0].password).toBe("newpass1");
  });
  it("answers the same for an unknown email and sends nothing", async () => {
    const w = fakeWorld();
    const r = await w.svc.send("ghost@a.co", "recovery", null);
    expect(r.status).toBe(200);
    expect(w.sent).toHaveLength(0);
  });
  it("verifies the email too when an unverified player resets", async () => {
    const w = fakeWorld([777777]);
    w.users.push({ id: "x", email: "new@a.co", password: "old", confirmed: false });
    await w.svc.send("new@a.co", "recovery", null);
    expect((await w.svc.verify("new@a.co", "recovery", "777777", "newpass1")).status).toBe(200);
    expect(w.users[0]).toMatchObject({ password: "newpass1", confirmed: true });
  });
  it("won't use a sign-up code for a reset", async () => {
    const w = fakeWorld([555555]);
    await w.svc.signup("p@a.co", "secret1", null);
    expect((await w.svc.verify("p@a.co", "recovery", "555555", "newpass1")).status).toBe(400);
  });
});

describe("limits", () => {
  it("makes players wait a minute between emails", async () => {
    const w = fakeWorld([100000, 200000]);
    w.users.push({ id: "x", email: "hero@a.co", password: "old", confirmed: true });
    await w.svc.send("hero@a.co", "recovery", null);
    const again = await w.svc.send("hero@a.co", "recovery", null);
    expect(again.status).toBe(429);
    expect(again.body["retryAfter"]).toBe(60);
    w.tick(61_000);
    expect((await w.svc.send("hero@a.co", "recovery", null)).status).toBe(200);
    // Only the newest code works.
    expect((await w.svc.verify("hero@a.co", "recovery", "100000", "newpass1")).status).toBe(400);
    expect((await w.svc.verify("hero@a.co", "recovery", "200000", "newpass1")).status).toBe(200);
  });
  it("stops after 5 emails an hour to one address", async () => {
    const w = fakeWorld();
    w.users.push({ id: "x", email: "hero@a.co", password: "old", confirmed: true });
    for (let i = 0; i < 5; i++) { expect((await w.svc.send("hero@a.co", "recovery", null)).status).toBe(200); w.tick(61_000); }
    expect((await w.svc.send("hero@a.co", "recovery", null)).status).toBe(429);
    w.tick(60 * 60 * 1000);
    expect((await w.svc.send("hero@a.co", "recovery", null)).status).toBe(200);
  });
  it("stops after 20 emails an hour from one network", async () => {
    const w = fakeWorld();
    for (let i = 0; i < 20; i++) w.users.push({ id: `x${i}`, email: `p${i}@a.co`, password: "old", confirmed: true });
    w.users.push({ id: "y", email: "last@a.co", password: "old", confirmed: true });
    for (let i = 0; i < 20; i++) expect((await w.svc.send(`p${i}@a.co`, "recovery", "9.9.9.9")).status).toBe(200);
    expect((await w.svc.send("last@a.co", "recovery", "9.9.9.9")).status).toBe(429);
    expect((await w.svc.send("last@a.co", "recovery", "8.8.8.8")).status).toBe(200);
  });
  it("kills a code after 5 wrong guesses", async () => {
    const w = fakeWorld([424242]);
    w.users.push({ id: "x", email: "hero@a.co", password: "old", confirmed: true });
    await w.svc.send("hero@a.co", "recovery", null);
    for (let i = 0; i < 4; i++) expect((await w.svc.verify("hero@a.co", "recovery", "000000", "newpass1")).body["error"]).toMatch(/wrong/);
    expect((await w.svc.verify("hero@a.co", "recovery", "000000", "newpass1")).body["error"]).toMatch(/Too many wrong tries/);
    expect((await w.svc.verify("hero@a.co", "recovery", "424242", "newpass1")).status).toBe(400);
    expect(w.users[0].password).toBe("old");
  });
  it("holds the 5-try limit against parallel guesses", async () => {
    const w = fakeWorld([424242]);
    w.users.push({ id: "x", email: "hero@a.co", password: "old", confirmed: true });
    await w.svc.send("hero@a.co", "recovery", null);
    // 50 guesses at once, the right one among them near the end.
    const guesses = Array.from({ length: 50 }, (_, i) => (i === 40 ? "424242" : String(100000 + i)));
    const results = await Promise.all(guesses.map((g) => w.svc.verify("hero@a.co", "recovery", g, "attacker1")));
    expect(results.filter((r) => r.status === 200)).toHaveLength(0);
    expect(w.rows[0].attempts).toBe(5);
    expect(w.users[0].password).toBe("old");
  });
  it("stops sending once the whole app hits its daily cap", async () => {
    const w = fakeWorld();
    w.deps.dailyCap = 3;
    for (let i = 0; i < 3; i++) w.users.push({ id: `d${i}`, email: `d${i}@a.co`, password: "old", confirmed: true });
    w.users.push({ id: "d9", email: "d9@a.co", password: "old", confirmed: true });
    for (let i = 0; i < 3; i++) expect((await w.svc.send(`d${i}@a.co`, "recovery", `10.0.0.${i}`)).status).toBe(200);
    expect((await w.svc.send("d9@a.co", "recovery", "10.0.0.9")).status).toBe(503);
    expect(w.sent).toHaveLength(3);
  });
  it("expires codes after 10 minutes", async () => {
    const w = fakeWorld([313131]);
    w.users.push({ id: "x", email: "hero@a.co", password: "old", confirmed: true });
    await w.svc.send("hero@a.co", "recovery", null);
    w.tick(10 * 60 * 1000 + 1);
    expect((await w.svc.verify("hero@a.co", "recovery", "313131", "newpass1")).status).toBe(400);
  });
});

describe("email", () => {
  it("puts the code in the subject and body", () => {
    const m = buildCodeEmail("123456", "recovery");
    expect(m.subject).toBe("123456 is your Ember Chronicle code");
    expect(m.text).toContain("123456");
    expect(m.html).toContain("123456");
    expect(m.text).toMatch(/reset your password/);
    expect(buildCodeEmail("<b>1</b>", "signup").html).not.toContain("<b>1</b>");
  });
  it("reads the settings and calls Brevo", async () => {
    expect(mailConfigFromEnv({})).toBeNull();
    const cfg = mailConfigFromEnv({ BREVO_API_KEY: "k", EMAIL_FROM: "me@x.co" })!;
    expect(cfg.fromName).toBe("Ember Chronicle");
    let seen: { url: string; init: RequestInit } | null = null;
    const fakeFetch = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response("{}", { status: 201 }); }) as unknown as typeof fetch;
    await sendWithBrevo(cfg, "p@a.co", buildCodeEmail("123456", "signup"), fakeFetch);
    expect(seen!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((seen!.init.headers as Record<string, string>)["api-key"]).toBe("k");
    expect(JSON.parse(seen!.init.body as string).to).toEqual([{ email: "p@a.co" }]);
    const failing = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
    await expect(sendWithBrevo(cfg, "p@a.co", buildCodeEmail("1", "signup"), failing)).rejects.toThrow(/Brevo returned 401/);
  });
});

describe("accounts the platform confirmed but the app hasn't verified", () => {
  it("can ask for a sign-up code and verifying adds them to the verified list", async () => {
    const w = fakeWorld([222333]);
    // confirmed here means "on the app's verified list", which a fresh account isn't.
    w.users.push({ id: "auto", email: "fresh@a.co", password: "p", confirmed: false });
    expect((await w.svc.send("fresh@a.co", "signup", null)).status).toBe(200);
    expect(w.sent).toEqual([{ to: "fresh@a.co", code: "222333", purpose: "signup" }]);
    expect((await w.svc.verify("fresh@a.co", "signup", "000000", undefined)).status).toBe(400);
    expect(w.marked).toEqual([]);
    expect((await w.svc.verify("fresh@a.co", "signup", "222333", undefined)).status).toBe(200);
    expect(w.marked).toEqual(["auto"]);
  });
  it("a password-reset code also verifies the account", async () => {
    const w = fakeWorld([444555]);
    w.users.push({ id: "auto", email: "fresh@a.co", password: "p", confirmed: false });
    expect((await w.svc.send("fresh@a.co", "recovery", null)).status).toBe(200);
    expect((await w.svc.verify("fresh@a.co", "recovery", "444555", "newpass1")).status).toBe(200);
    expect(w.marked).toEqual(["auto"]);
  });
  it("doesn't touch the list for accounts that are already verified", async () => {
    const w = fakeWorld([777888]);
    w.users.push({ id: "old", email: "old@a.co", password: "p", confirmed: true });
    expect((await w.svc.send("old@a.co", "signup", null)).status).toBe(200);
    expect(w.sent).toHaveLength(0);
    await w.svc.send("old@a.co", "recovery", null);
    expect((await w.svc.verify("old@a.co", "recovery", "777888", "newpass1")).status).toBe(200);
    expect(w.marked).toEqual([]);
  });
});
