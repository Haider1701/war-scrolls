import { describe, expect, test } from "vitest";
import { campaignErrorMessage, makeJoinCode } from "./dmAccess";

describe("makeJoinCode", () => {
  test("is 6 characters with no look-alike letters", () => {
    for (let i = 0; i < 200; i++) {
      const code = makeJoinCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    }
  });
  test("uses the random source given", () => {
    expect(makeJoinCode(() => 0)).toBe("AAAAAA");
    expect(makeJoinCode(() => 0.9999)).toBe("999999");
  });
});

describe("campaignErrorMessage", () => {
  test("offline", () => {
    expect(campaignErrorMessage({ message: "TypeError: Failed to fetch" })).toContain("offline");
  });
  test("permission", () => {
    expect(
      campaignErrorMessage({ message: "new row violates row-level security policy" }),
    ).toContain("Sign in again");
  });
  test("other errors stay friendly and never echo the raw message", () => {
    const m = campaignErrorMessage({
      message: "duplicate key value violates unique constraint campaigns_pkey",
    });
    expect(m).toBe("The campaign couldn't be saved. Please try again.");
  });
  test("empty error", () => {
    expect(campaignErrorMessage(null)).toBe("The campaign couldn't be saved. Please try again.");
  });
});
