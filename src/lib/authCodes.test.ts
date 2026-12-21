import { afterEach, describe, expect, it } from "vitest";
import {
  codeErrorMessage,
  isCompleteCode,
  isEmailNotConfirmed,
  isRateLimited,
  normalizeCode,
  waitSecondsFrom,
} from "./authCodes";

const setOnline = (v: boolean) =>
  Object.defineProperty(globalThis, "navigator", { value: { onLine: v }, configurable: true });

describe("normalizeCode", () => {
  it("keeps digits only, up to 8", () => {
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("Code: 12-34-56")).toBe("123456");
    expect(normalizeCode("1234567890")).toBe("12345678");
    expect(normalizeCode("abc")).toBe("");
  });
});

describe("isCompleteCode", () => {
  it("accepts 6 to 8 digits", () => {
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("123456")).toBe(true);
    expect(isCompleteCode("12345678")).toBe(true);
    expect(isCompleteCode("123456789")).toBe(false);
    expect(isCompleteCode("12345a")).toBe(false);
  });
});

describe("auth error helpers", () => {
  afterEach(() => setOnline(true));
  it("spots rate limits and the wait time", () => {
    const e = {
      status: 429,
      code: "over_email_send_rate_limit",
      message: "For security purposes, you can only request this after 42 seconds.",
    };
    expect(isRateLimited(e)).toBe(true);
    expect(waitSecondsFrom(e)).toBe(42);
    expect(codeErrorMessage(e, "send")).toBe("Too many tries. Wait 42 seconds and try again.");
    expect(waitSecondsFrom({ message: "nope" })).toBeNull();
  });
  it("spots an unconfirmed email", () => {
    expect(
      isEmailNotConfirmed({ code: "email_not_confirmed", message: "Email not confirmed" }),
    ).toBe(true);
    expect(isEmailNotConfirmed({ message: "Invalid login credentials" })).toBe(false);
  });
  it("explains a wrong or expired code", () => {
    setOnline(true);
    expect(
      codeErrorMessage({
        status: 403,
        code: "otp_expired",
        message: "Token has expired or is invalid",
      }),
    ).toMatch(/wrong or has expired/);
  });
  it("explains network trouble and being offline", () => {
    setOnline(true);
    expect(codeErrorMessage(new TypeError("Failed to fetch"))).toMatch(/Couldn't reach the server/);
    setOnline(false);
    expect(codeErrorMessage({ message: "anything" })).toMatch(/offline/);
  });
  it("falls back to a plain message", () => {
    setOnline(true);
    expect(codeErrorMessage({ message: "weird internal thing" }, "send")).toBe(
      "Couldn't send the email. Try again in a moment.",
    );
    expect(codeErrorMessage(null)).toBe("Couldn't check that code. Try again in a moment.");
  });
});
