import { describe, expect, it } from "vitest";
import { rollD20, rollFormula, rollWithMode } from "./dice";

describe("rollD20", () => {
  it("normal roll reports the die it picked", () => {
    for (let i = 0; i < 200; i++) {
      const r = rollD20("normal");
      expect(r.picked).toBe(r.a);
      expect(r.picked).toBeGreaterThanOrEqual(1);
      expect(r.picked).toBeLessThanOrEqual(20);
    }
  });
  it("advantage keeps the higher die, disadvantage the lower", () => {
    for (let i = 0; i < 200; i++) {
      const adv = rollD20("adv");
      expect(adv.picked).toBe(Math.max(adv.a, adv.b ?? 0));
      const dis = rollD20("dis");
      expect(dis.picked).toBe(Math.min(dis.a, dis.b ?? 99));
    }
  });
});

describe("rollFormula", () => {
  it("rejects junk", () => expect(rollFormula("2d6+abc")).toBeNull());
  it("adds a flat modifier", () => {
    const r = rollFormula("1d4+3");
    expect(r?.modifier).toBe(3);
    expect(r!.total).toBeGreaterThanOrEqual(4);
    expect(r!.total).toBeLessThanOrEqual(7);
  });
  it("rollWithMode total includes the modifier", () => {
    const r = rollWithMode(8, 2);
    expect(r.total).toBe(r.picked + 2);
  });
});

describe("advantage only doubles the d20", () => {
  it("rolls the d6 once in 1d20+1d6 with advantage", () => {
    for (let i = 0; i < 50; i++) {
      const r = rollFormula("1d20+1d6", "adv")!;
      expect(r.breakdown).toMatch(/1d6\(\d\)/);
      expect(r.breakdown).toMatch(/\[ADV\]/);
    }
  });
  it("keeps the mode for a formula with no d20", () => {
    const r = rollFormula("2d6", "adv")!;
    expect(r.breakdown).toMatch(/\[ADV\]/);
  });
});
