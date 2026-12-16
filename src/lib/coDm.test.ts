import { describe, expect, it } from "vitest";
import { codeTimeLeft, isCampaignCode, normalizeCampaignCode } from "./coDm";

describe("co-DM codes", () => {
  it("cleans up what people type", () => {
    expect(normalizeCampaignCode(" ab3d-ef7h ")).toBe("AB3DEF7H");
    expect(normalizeCampaignCode("ab3d ef7h 99")).toBe("AB3DEF7H");
    expect(isCampaignCode("AB3DEF7H")).toBe(true);
    expect(isCampaignCode("AB3DEF7")).toBe(false);
    expect(isCampaignCode("")).toBe(false);
  });
  it("says how long a code still works", () => {
    const now = Date.UTC(2026, 11, 17, 0, 0, 0);
    expect(codeTimeLeft(null, now)).toBeNull();
    expect(codeTimeLeft(new Date(now - 1000).toISOString(), now)).toBeNull();
    expect(codeTimeLeft(new Date(now + 7 * 86_400_000).toISOString(), now)).toBe("7 days");
    expect(codeTimeLeft(new Date(now + 5 * 3_600_000).toISOString(), now)).toBe("5 hours");
    expect(codeTimeLeft(new Date(now + 3_600_000).toISOString(), now)).toBe("1 hour");
    expect(codeTimeLeft(new Date(now + 90_000).toISOString(), now)).toBe("1 minute");
    expect(codeTimeLeft("not a date", now)).toBeNull();
  });
});
