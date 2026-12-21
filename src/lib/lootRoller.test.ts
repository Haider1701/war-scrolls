import { describe, expect, it } from "vitest";
import { crTier, rollLoot } from "./lootRoller";
import { purseInGp } from "./loot";

function seq(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe("loot roller", () => {
  it("puts CRs in the right band", () => {
    expect([0, 0.5, 4, 5, 10, 11, 16, 17, 30].map(crTier)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3]);
  });
  it("gives every creature some coin and more creatures mean more coin on average", () => {
    let one = 0,
      five = 0;
    for (let i = 1; i <= 200; i++) {
      one += purseInGp(rollLoot(2, "individual", 1, seq(i)).coins);
      five += purseInGp(rollLoot(2, "individual", 5, seq(i)).coins);
    }
    expect(one).toBeGreaterThan(0);
    expect(five).toBeGreaterThan(one * 2);
  });
  it("hoards at higher CR are worth more and always carry a magic item", () => {
    let low = 0,
      high = 0;
    for (let i = 1; i <= 100; i++) {
      const a = rollLoot(1, "hoard", 1, seq(i));
      const b = rollLoot(18, "hoard", 1, seq(i));
      expect(a.items.some((x) => x.notes.startsWith("Magic item"))).toBe(true);
      expect(b.items.some((x) => x.notes.startsWith("Magic item"))).toBe(true);
      low += purseInGp(a.coins);
      high += purseInGp(b.coins);
    }
    expect(high).toBeGreaterThan(low * 10);
  });
  it("never gives negative or broken numbers", () => {
    for (let i = 1; i <= 300; i++) {
      const r = rollLoot(i % 25, i % 2 ? "hoard" : "individual", (i % 7) + 1, seq(i));
      Object.values(r.coins).forEach((v) => {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      });
      r.items.forEach((x) => {
        expect(x.quantity).toBeGreaterThan(0);
        expect(x.name.length).toBeGreaterThan(0);
        expect(x.name.length).toBeLessThanOrEqual(120);
      });
    }
  });
  it("clamps silly creature counts", () => {
    expect(() => rollLoot(1, "individual", 10_000, seq(3))).not.toThrow();
    expect(() => rollLoot(Number.NaN, "individual", -4, seq(3))).not.toThrow();
  });
});
