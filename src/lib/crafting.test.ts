import { describe, expect, it } from "vitest";
import {
  BUILT_IN_RECIPES,
  canCraft,
  checkMaterials,
  craftCheck,
  planConsume,
  sanitizeRecipe,
} from "./crafting";
import { clampHp, COMPANION_PRESETS } from "./companions";

const greater = BUILT_IN_RECIPES.find((r) => r.id === "greater-healing")!;

describe("crafting", () => {
  it("counts materials across stacks, ignoring case", () => {
    const inv = [
      { id: "a", name: "potion of healing", quantity: 1 },
      { id: "b", name: "Potion of Healing ", quantity: 2 },
    ];
    expect(checkMaterials(greater, inv)).toEqual([{ name: "Potion of Healing", need: 1, have: 3 }]);
  });
  it("says what's missing", () => {
    expect(canCraft(greater, [], 100000)).toEqual({
      ok: false,
      reason: "Missing 1 × Potion of Healing",
    });
    expect(canCraft(greater, [{ id: "a", name: "Potion of Healing", quantity: 1 }], 50).ok).toBe(
      false,
    );
    expect(canCraft(greater, [{ id: "a", name: "Potion of Healing", quantity: 1 }], 10000).ok).toBe(
      true,
    );
  });
  it("takes materials from the biggest stack first", () => {
    const plan = planConsume({ ...greater, materials: [{ name: "Potion of Healing", qty: 3 }] }, [
      { id: "a", name: "Potion of Healing", quantity: 1 },
      { id: "b", name: "Potion of Healing", quantity: 2 },
      { id: "c", name: "Potion of Healing", quantity: 5 },
    ]);
    expect(plan).toEqual([{ id: "c", take: 3, left: 2 }]);
  });
  it("checks the roll, and a 1 always fails", () => {
    expect(craftCheck(10, 3, 12)).toEqual({ total: 13, success: true });
    expect(craftCheck(1, 30, 5).success).toBe(false);
    expect(craftCheck(9, 2, 12).success).toBe(false);
  });
  it("cleans a home-made recipe", () => {
    const r = sanitizeRecipe({
      name: "  Fire bomb ",
      dc: 99,
      costCp: -4,
      materials: [
        { name: "Oil (flask)", qty: 0 },
        { name: "", qty: 2 },
      ],
    })!;
    expect(r).toMatchObject({
      name: "Fire bomb",
      dc: 30,
      costCp: 0,
      materials: [{ name: "Oil (flask)", qty: 1 }],
      custom: true,
    });
    expect(sanitizeRecipe({ name: "  " })).toBeNull();
  });
});

describe("companions", () => {
  it("keeps HP between 0 and max", () => {
    expect(clampHp(20, 13)).toBe(13);
    expect(clampHp(-3, 13)).toBe(0);
    expect(clampHp(5, 0)).toBe(1);
  });
  it("presets fit the database limits", () => {
    for (const p of COMPANION_PRESETS) {
      expect(p.creature.length).toBeLessThanOrEqual(80);
      expect(p.ac).toBeGreaterThanOrEqual(0);
      expect(p.hp).toBeGreaterThanOrEqual(1);
      expect(p.speed.length).toBeLessThanOrEqual(60);
      expect((p.attack ?? "").length).toBeLessThanOrEqual(200);
    }
  });
});
