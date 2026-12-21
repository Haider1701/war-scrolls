import { describe, expect, test } from "vitest";
import {
  applyDamage,
  applyHealing,
  applyTempHp,
  concentrationDC,
  damageAtZero,
  rollDeathSave,
  toggleSlot,
} from "./tableMath";

describe("applyDamage", () => {
  test("temp HP soaks damage first", () => {
    expect(applyDamage({ hp: 20, temp: 5, max: 20 }, 8)).toMatchObject({
      hp: 17,
      temp: 0,
      overflow: 0,
    });
    expect(applyDamage({ hp: 20, temp: 5, max: 20 }, 3)).toMatchObject({ hp: 20, temp: 2 });
  });
  test("HP stops at 0 and reports dropping", () => {
    const r = applyDamage({ hp: 4, temp: 0, max: 20 }, 10);
    expect(r).toMatchObject({ hp: 0, overflow: 6, droppedToZero: true, instantDeath: false });
  });
  test("massive damage is instant death", () => {
    expect(applyDamage({ hp: 5, temp: 0, max: 12 }, 17).instantDeath).toBe(true);
    expect(applyDamage({ hp: 5, temp: 0, max: 12 }, 16).instantDeath).toBe(false);
  });
  test("bad input is treated as 0", () => {
    expect(applyDamage({ hp: 10, temp: 0, max: 10 }, -5).hp).toBe(10);
    expect(applyDamage({ hp: 10, temp: 0, max: 10 }, NaN).hp).toBe(10);
  });
});

describe("healing and temp HP", () => {
  test("healing caps at max", () => {
    expect(applyHealing({ hp: 8, temp: 3, max: 10 }, 5)).toEqual({ hp: 10, temp: 3, max: 10 });
  });
  test("temp HP keeps the higher value", () => {
    expect(applyTempHp(5, 3)).toBe(5);
    expect(applyTempHp(2, 7)).toBe(7);
  });
});

describe("concentrationDC", () => {
  test("DC is 10 or half damage", () => {
    expect(concentrationDC(4)).toBe(10);
    expect(concentrationDC(21)).toBe(10);
    expect(concentrationDC(22)).toBe(11);
    expect(concentrationDC(45)).toBe(22);
    expect(concentrationDC(200)).toBe(30);
  });
});

describe("death saves", () => {
  test("10+ succeeds, below fails, nat 1 counts twice", () => {
    expect(rollDeathSave({ successes: 0, failures: 0 }, 10)).toMatchObject({
      successes: 1,
      failures: 0,
      outcome: null,
    });
    expect(rollDeathSave({ successes: 0, failures: 0 }, 9)).toMatchObject({ failures: 1 });
    expect(rollDeathSave({ successes: 0, failures: 1 }, 1)).toMatchObject({
      failures: 3,
      outcome: "dead",
    });
  });
  test("nat 20 revives and clears", () => {
    expect(rollDeathSave({ successes: 1, failures: 2 }, 20)).toEqual({
      successes: 0,
      failures: 0,
      outcome: "revived",
    });
  });
  test("three successes stabilise", () => {
    expect(rollDeathSave({ successes: 2, failures: 1 }, 15).outcome).toBe("stable");
  });
  test("damage at 0 adds failures", () => {
    expect(damageAtZero({ successes: 1, failures: 0 })).toMatchObject({
      failures: 1,
      outcome: null,
    });
    expect(damageAtZero({ successes: 1, failures: 1 }, true)).toMatchObject({
      failures: 3,
      outcome: "dead",
    });
  });
});

describe("toggleSlot", () => {
  test("tapping pips uses and frees slots", () => {
    expect(toggleSlot(0, 3, 0)).toBe(1);
    expect(toggleSlot(1, 3, 2)).toBe(3);
    expect(toggleSlot(3, 3, 1)).toBe(1);
    expect(toggleSlot(5, 3, 0)).toBe(0);
  });
});
