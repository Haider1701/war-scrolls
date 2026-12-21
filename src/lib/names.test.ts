import { describe, expect, it } from "vitest";
import { distinctNames } from "./names";

describe("distinctNames", () => {
  it("keeps unique names as they are", () => {
    expect(distinctNames([
      { key: "a", name: "Brak", player: "sara" },
      { key: "b", name: "Lyra", player: "omar" },
    ])).toEqual({ a: "Brak", b: "Lyra" });
  });

  it("adds the player when two characters share a name", () => {
    expect(distinctNames([
      { key: "a", name: "Sir Johnathen", player: "p1" },
      { key: "b", name: "Sir Johnathen", player: "p2" },
      { key: "c", name: "Lyra", player: "p3" },
    ])).toEqual({ a: "Sir Johnathen (p1)", b: "Sir Johnathen (p2)", c: "Lyra" });
  });

  it("matches names regardless of case and spaces", () => {
    const out = distinctNames([
      { key: "a", name: "Brak ", player: "sara" },
      { key: "b", name: "brak", player: "omar" },
    ]);
    expect(out.a).toBe("Brak (sara)");
    expect(out.b).toBe("brak (omar)");
  });

  it("leaves the name alone when the player is unknown", () => {
    expect(distinctNames([
      { key: "a", name: "Brak", player: null },
      { key: "b", name: "Brak" },
    ])).toEqual({ a: "Brak", b: "Brak" });
  });
});
