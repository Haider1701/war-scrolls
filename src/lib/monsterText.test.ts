import { describe, expect, it } from "vitest";
import { capFirst } from "./monsterText";

describe("capFirst", () => {
  it("capitalises a lower-case type", () => expect(capFirst("monstrosity")).toBe("Monstrosity"));
  it("leaves an already capitalised type alone", () =>
    expect(capFirst("Swarm of Tiny beasts")).toBe("Swarm of Tiny beasts"));
  it("handles empty and missing values", () => {
    expect(capFirst("")).toBe("");
    expect(capFirst(undefined)).toBe("");
  });
});
