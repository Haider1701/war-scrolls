import { describe, expect, test } from "vitest";
import {
  canAttune,
  carryingCapacity,
  loadLevel,
  regainResource,
  restResources,
  sanitizeResources,
  spendResource,
  totalWeight,
} from "./inventory";

describe("class resources", () => {
  const list = sanitizeResources([
    { id: "a", name: "Channel Divinity", max: 1, used: 0, reset: "short" },
    { id: "b", name: "Rage", max: 3, used: 2, reset: "long" },
  ]);
  test("spend and regain stay inside 0..max", () => {
    expect(spendResource(spendResource(list, "a"), "a")[0].used).toBe(1);
    expect(regainResource(list, "a")[0].used).toBe(0);
    expect(spendResource(list, "b")[1].used).toBe(3);
  });
  test("short rest refills only short-rest resources", () => {
    const spent = spendResource(list, "a");
    expect(restResources(spent, "short").map((r) => r.used)).toEqual([0, 2]);
    expect(restResources(spent, "long").map((r) => r.used)).toEqual([0, 0]);
  });
  test("bad stored data is cleaned", () => {
    expect(sanitizeResources({ not: "a list" })).toEqual([]);
    expect(
      sanitizeResources([null, 3, { name: "X".repeat(99), max: 500, used: -4, reset: "weird" }]),
    ).toEqual([{ id: "r2", name: "X".repeat(40), max: 99, used: 0, reset: "long" }]);
  });
});

describe("inventory", () => {
  const items = [
    { id: "1", quantity: 1, weight: 65, attuned: false },
    { id: "2", quantity: 20, weight: 0.05, attuned: false },
    { id: "3", quantity: 1, weight: null, attuned: true },
    { id: "4", quantity: 1, weight: 1, attuned: true },
    { id: "5", quantity: 1, weight: 0, attuned: true },
  ];
  test("weight sums quantity times weight", () => {
    expect(totalWeight(items)).toBe(67);
  });
  test("capacity and load", () => {
    expect(carryingCapacity(10)).toBe(150);
    expect(loadLevel(67, 150)).toBe("light");
    expect(loadLevel(100, 150)).toBe("heavy");
    expect(loadLevel(151, 150)).toBe("over");
  });
  test("attunement limit of 3", () => {
    expect(canAttune(items, "1")).toBe(false);
    expect(canAttune(items, "3")).toBe(true);
    expect(canAttune(items.slice(0, 4), "1")).toBe(true);
  });
});
