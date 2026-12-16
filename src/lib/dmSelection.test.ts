import { describe, expect, it } from "vitest";
import { pickCampaignAfterLoad } from "./dmSelection";

describe("pickCampaignAfterLoad", () => {
  it("keeps the open campaign", () => {
    expect(pickCampaignAfterLoad("b", ["a", "b"], false)).toBe("b");
  });
  it("opens the first campaign when nothing is open", () => {
    expect(pickCampaignAfterLoad(null, ["a", "b"], false)).toBe("a");
  });
  it("stays on the New campaign form or the list when the DM chose that", () => {
    expect(pickCampaignAfterLoad(null, ["a", "b"], true)).toBeNull();
  });
  it("falls back when the open campaign was deleted", () => {
    expect(pickCampaignAfterLoad("gone", ["a"], false)).toBe("a");
    expect(pickCampaignAfterLoad("gone", ["a"], true)).toBeNull();
  });
  it("shows nothing when there are no campaigns", () => {
    expect(pickCampaignAfterLoad(null, [], false)).toBeNull();
  });
});
