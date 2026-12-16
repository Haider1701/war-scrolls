import { describe, expect, it } from "vitest";
import { parseSide } from "./side";

describe("parseSide", () => {
  it("only 'dm' opens the DM side", () => {
    expect(parseSide("dm")).toBe("dm");
    expect(parseSide("player")).toBe("player");
    expect(parseSide(null)).toBe("player");
    expect(parseSide("DM")).toBe("player");
  });
});
