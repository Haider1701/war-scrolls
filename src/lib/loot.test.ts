import { describe, expect, it } from "vitest";
import {
  addCoins,
  spendCoins,
  payFromPurse,
  formatCoins,
  fromCp,
  lootValue,
  purseInGp,
  splitPurse,
  EMPTY_PURSE,
} from "./loot";

describe("loot", () => {
  it("values the purse", () => {
    expect(purseInGp({ cp: 5, sp: 3, ep: 2, gp: 10, pp: 1 })).toBe(21.35);
  });
  it("adds and refuses to go negative", () => {
    expect(addCoins({ ...EMPTY_PURSE, gp: 5 }, { gp: -5, sp: 3 })).toEqual({
      ...EMPTY_PURSE,
      sp: 3,
    });
    expect(addCoins({ ...EMPTY_PURSE, gp: 5 }, { gp: -6 })).toBeNull();
  });
  it("splits fairly and keeps the leftover", () => {
    const r = splitPurse({ ...EMPTY_PURSE, gp: 100 }, 3)!;
    expect(r.share).toEqual({ ...EMPTY_PURSE, gp: 33, sp: 3, cp: 3 });
    expect(r.leftover).toEqual({ ...EMPTY_PURSE, cp: 1 });
    expect(splitPurse(EMPTY_PURSE, 0)).toBeNull();
  });
  it("makes change", () => {
    expect(fromCp(1234)).toEqual({ cp: 4, sp: 3, ep: 0, gp: 2, pp: 1 });
    expect(formatCoins(EMPTY_PURSE)).toBe("0 gp");
    expect(formatCoins({ ...EMPTY_PURSE, gp: 3, cp: 2 })).toBe("3 gp, 2 cp");
  });
  it("totals loot", () => {
    expect(
      lootValue([
        { quantity: 3, value_gp: 50, holder_character_id: null },
        { quantity: 1, value_gp: 12.5, holder_character_id: "c1" },
        { quantity: 2, value_gp: null, holder_character_id: null },
      ]),
    ).toEqual({ stash: 150, held: 12.5, total: 162.5 });
  });
});

describe("spendCoins", () => {
  const purse = (c: Partial<typeof EMPTY_PURSE>) => ({ ...EMPTY_PURSE, ...c });
  it("takes the exact coins when the purse has them", () => {
    expect(spendCoins(purse({ gp: 5, cp: 30 }), { gp: 2 })).toEqual(purse({ gp: 3, cp: 30 }));
  });
  it("makes change when the exact coins aren't there", () => {
    // The live bug: 1400 cp couldn't pay 2 gp.
    expect(spendCoins(purse({ cp: 1400 }), { gp: 2 })).toEqual(purse({ cp: 1200 }));
    const out = spendCoins(purse({ pp: 1 }), { sp: 5 })!;
    expect(out).not.toBeNull();
    expect(out.pp * 1000 + out.gp * 100 + out.ep * 50 + out.sp * 10 + out.cp).toBe(950);
  });
  it("refuses when the purse is worth too little", () => {
    expect(spendCoins(purse({ gp: 1 }), { gp: 2 })).toBeNull();
  });
  it("is the same payFromPurse the shops use", async () => {
    const shops = await import("./shops");
    expect(shops.payFromPurse).toBe(payFromPurse);
  });
});
