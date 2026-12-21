import { describe, expect, it } from "vitest";
import { cleanPlayerName, playerWithCharacter, PLAYER_NAME_MAX } from "./playerName";

describe("cleanPlayerName", () => {
  it("trims and joins spaces", () =>
    expect(cleanPlayerName("  Haider   Ali \n")).toBe("Haider Ali"));
  it("drops control characters", () => expect(cleanPlayerName("Hai\u0000der")).toBe("Hai der"));
  it("caps the length", () =>
    expect(cleanPlayerName("x".repeat(100))).toHaveLength(PLAYER_NAME_MAX));
  it("returns empty for nothing useful", () => {
    expect(cleanPlayerName("   ")).toBe("");
    expect(cleanPlayerName(42)).toBe("");
    expect(cleanPlayerName(null)).toBe("");
  });
});

describe("playerWithCharacter", () => {
  it("puts the player first", () =>
    expect(playerWithCharacter("Haider", "Elara")).toBe("Haider (as Elara)"));
  it("shows the player alone without a character", () => {
    expect(playerWithCharacter("Haider", null)).toBe("Haider");
    expect(playerWithCharacter("Haider", "  ")).toBe("Haider");
  });
  it("never shows an empty name", () =>
    expect(playerWithCharacter("", "Elara")).toBe("Unknown player (as Elara)"));
});
