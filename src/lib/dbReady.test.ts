import { describe, expect, it } from "vitest";
import { isNotSetUp } from "./dbReady";

describe("isNotSetUp", () => {
  it("spots missing tables and columns", () => {
    expect(isNotSetUp({ code: "42P01" })).toBe(true);
    expect(
      isNotSetUp({ code: "PGRST205", message: "Could not find the table 'public.campaign_loot'" }),
    ).toBe(true);
    expect(isNotSetUp({ message: 'column "recipient_ids" does not exist' })).toBe(true);
    expect(
      isNotSetUp({ code: "42501", message: "new row violates row-level security policy" }),
    ).toBe(false);
    expect(isNotSetUp(null)).toBe(false);
  });
});
