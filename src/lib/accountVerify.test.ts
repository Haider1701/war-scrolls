import { describe, expect, it } from "vitest";
import { accountIsVerified, decodeJwtPayload, gateFromCheck, sessionProvesEmail } from "./accountVerify";

function jwt(claims: unknown) {
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${enc({ alg: "HS256" })}.${enc(claims)}.sig`;
}

describe("decodeJwtPayload", () => {
  it("reads the claims", () => {
    expect(decodeJwtPayload(jwt({ sub: "u1", amr: [{ method: "otp" }] }))).toEqual({ sub: "u1", amr: [{ method: "otp" }] });
  });
  it("handles non-ASCII text", () => {
    expect(decodeJwtPayload(jwt({ name: "José ✨" }))?.["name"]).toBe("José ✨");
  });
  it("gives null for junk", () => {
    expect(decodeJwtPayload("nope")).toBeNull();
    expect(decodeJwtPayload("a.!!!.c")).toBeNull();
    expect(decodeJwtPayload(`x.${Buffer.from("[1,2]").toString("base64url")}.y`)).toBeNull();
  });
});

describe("sessionProvesEmail", () => {
  it("accepts sessions from an email link or code", () => {
    for (const method of ["otp", "magiclink", "recovery", "email/signup", "invite"]) {
      expect(sessionProvesEmail({ amr: [{ method, timestamp: 1 }] })).toBe(true);
    }
    expect(sessionProvesEmail({ amr: ["otp"] })).toBe(true);
  });
  it("refuses password and anonymous sessions", () => {
    expect(sessionProvesEmail({ amr: [{ method: "password", timestamp: 1 }] })).toBe(false);
    expect(sessionProvesEmail({ amr: [{ method: "anonymous" }] })).toBe(false);
    expect(sessionProvesEmail({})).toBe(false);
    expect(sessionProvesEmail(null)).toBe(false);
    expect(sessionProvesEmail({ amr: "otp" })).toBe(false);
  });
});

describe("gateFromCheck", () => {
  it("opens for verified accounts and asks unverified ones to verify", () => {
    expect(gateFromCheck(true, null)).toBe("open");
    expect(gateFromCheck(false, null)).toBe("verify");
  });
  it("stays open while the database update isn't applied", () => {
    expect(gateFromCheck(null, { message: "function public.is_verified_account() does not exist" })).toBe("open");
    expect(gateFromCheck(undefined, null)).toBe("open");
  });
});

describe("accountIsVerified (server routes)", () => {
  const client = (data: unknown, error: unknown = null) => ({ rpc: async (fn: string) => { expect(fn).toBe("is_verified_account"); return { data, error }; } });
  it("blocks only accounts the database says are unverified", async () => {
    expect(await accountIsVerified(client(true))).toBe(true);
    expect(await accountIsVerified(client(false))).toBe(false);
    expect(await accountIsVerified(client(null, { code: "PGRST202" }))).toBe(true);
    // Any other error (network, timeout) no longer opens the paid AI tools.
    expect(await accountIsVerified(client(null, { message: "Failed to fetch" }))).toBe(false);
    expect(await accountIsVerified(client(null, { code: "57014", message: "canceling statement due to statement timeout" }))).toBe(false);
  });
});
