import { describe, expect, it } from "vitest";
import { spellSummary, toggleOpen } from "./spellCards";

describe("spellSummary", () => {
  it("joins casting time, range and duration", () => {
    expect(spellSummary({ casting_time: "1 action", range: "60 feet", duration: "Instantaneous" }))
      .toBe("1 action · 60 feet · Instantaneous");
  });
  it("skips empty and blank fields", () => {
    expect(spellSummary({ casting_time: "1 bonus action", range: "  ", duration: "" })).toBe("1 bonus action");
    expect(spellSummary({ casting_time: "", range: "", duration: "" })).toBe("");
  });
  it("copes with missing values from old rows", () => {
    expect(spellSummary({ casting_time: null as unknown as string, range: "Self", duration: undefined as unknown as string }))
      .toBe("Self");
  });
});

describe("toggleOpen", () => {
  it("opens a closed card and closes an open one", () => {
    const a = toggleOpen(new Set(), "x");
    expect([...a]).toEqual(["x"]);
    const b = toggleOpen(a, "x");
    expect(b.size).toBe(0);
  });
  it("does not change the set it was given", () => {
    const start = new Set(["y"]);
    toggleOpen(start, "x");
    expect([...start]).toEqual(["y"]);
  });
});
