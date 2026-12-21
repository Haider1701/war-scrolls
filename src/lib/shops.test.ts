import { describe, expect, it } from "vitest";
import { buyPrice, formatPrice, parsePrice, purseCp, sellPrice, SHOP_TEMPLATES } from "./shops";

describe("shops", () => {
  it("shows prices in coins", () => {
    expect(formatPrice(0)).toBe("free");
    expect(formatPrice(150)).toBe("1 gp 5 sp");
    expect(formatPrice(4)).toBe("4 cp");
  });
  it("reads prices the DM types", () => {
    expect(parsePrice("15 gp")).toBe(1500);
    expect(parsePrice("2.5gp")).toBe(250);
    expect(parsePrice("3 sp")).toBe(30);
    expect(parsePrice("1 pp")).toBe(1000);
    expect(parsePrice("12")).toBe(1200);
    expect(parsePrice("ten gold")).toBeNull();
    expect(parsePrice("-5")).toBeNull();
    expect(parsePrice("2 gp 5 sp")).toBe(250);
    expect(parsePrice("1 gp, 3 cp")).toBe(103);
    expect(parsePrice("2 5 sp")).toBeNull();
    expect(parsePrice("gp")).toBeNull();
    expect(parsePrice(formatPrice(12345))).toBe(12345);
  });
  it("matches the server's rounding", () => {
    expect(buyPrice(1, 150, 1)).toBe(2);
    expect(buyPrice(100, 100, 2)).toBe(200);
    expect(sellPrice(1, 50, 1)).toBe(0);
    expect(sellPrice(100, 50, 1)).toBe(50);
  });
  it("counts a purse", () => {
    expect(purseCp({ pp: 1, gp: 2, ep: 1, sp: 3, cp: 4 })).toBe(1284);
    expect(purseCp(null)).toBe(0);
  });
  it("has sane templates", () => {
    for (const t of SHOP_TEMPLATES)
      for (const i of t.items) {
        expect(i.name.length).toBeLessThanOrEqual(120);
        expect(i.price_cp).toBeGreaterThan(0);
      }
  });
});

import { payFromPurse } from "./shops";
describe("paying from a purse", () => {
  it("matches the server", () => {
    expect(payFromPurse({ cp: 0, sp: 0, ep: 0, gp: 10, pp: 0 }, 150)).toEqual({
      pp: 0,
      gp: 8,
      ep: 0,
      sp: 5,
      cp: 0,
    });
    expect(payFromPurse({ cp: 5, sp: 0, ep: 0, gp: 0, pp: 1 }, 1)).toEqual({
      pp: 1,
      gp: 0,
      ep: 0,
      sp: 0,
      cp: 4,
    });
    expect(payFromPurse({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 1 }, 1)).toEqual({
      pp: 0,
      gp: 9,
      ep: 0,
      sp: 9,
      cp: 9,
    });
    expect(payFromPurse({ cp: 0, sp: 0, ep: 0, gp: 1, pp: 0 }, 101)).toBeNull();
  });
});
