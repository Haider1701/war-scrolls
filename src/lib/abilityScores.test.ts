import { describe, expect, it } from "vitest";
import {
  POINT_BUY_START, assignFromPool, canRaisePointBuy, clampBase, clampInt, classStringLevel, isValidBase, limitScores,
  pointBuyCost, pointsLeft, rollAbility, rollSixAbilities, scoreKeystroke, sheetScoreCap, spreadPool, type Scores,
} from "./abilityScores";
import { STANDARD_ARRAY } from "./characterRules";

const all = (v: number): Scores => ({ strength: v, dexterity: v, constitution: v, intelligence: v, wisdom: v, charisma: v });

describe("score box keystrokes", () => {
  it("can't reach 30 by typing 3 then 0", () => {
    expect(scoreKeystroke("3", 3, 18)).toEqual({ draft: "3", commit: 3 });
    expect(scoreKeystroke("30", 3, 18)).toEqual({ draft: "18", commit: 18 });
    expect(scoreKeystroke("30", 1, 20)).toEqual({ draft: "20", commit: 20 });
  });
  it("lets a low first digit through on the way to a real score", () => {
    expect(scoreKeystroke("1", 3, 18)).toEqual({ draft: "1", commit: null });
    expect(scoreKeystroke("14", 3, 18)).toEqual({ draft: "14", commit: 14 });
  });
  it("drops non-digits, signs and extra digits", () => {
    expect(scoreKeystroke("-5", 1, 20)).toEqual({ draft: "5", commit: 5 });
    expect(scoreKeystroke("1e5", 1, 20)).toEqual({ draft: "15", commit: 15 });
    expect(scoreKeystroke("999", 1, 30)).toEqual({ draft: "30", commit: 30 });
    expect(scoreKeystroke("", 1, 20)).toEqual({ draft: "", commit: null });
  });
  it("clampInt handles junk", () => {
    expect(clampInt("abc", 3, 18, 10)).toBe(10);
    expect(clampInt(30, 3, 18)).toBe(18);
    expect(clampInt(0, 3, 18)).toBe(3);
    expect(clampInt(12.7, 3, 18)).toBe(12);
  });
});

describe("point buy", () => {
  it("costs follow the 27-point rules", () => {
    expect(pointBuyCost(POINT_BUY_START)).toBe(0);
    expect(pointBuyCost({ strength: 15, dexterity: 15, constitution: 15, intelligence: 8, wisdom: 8, charisma: 8 })).toBe(27);
    expect(pointsLeft({ ...POINT_BUY_START, strength: 14 })).toBe(20);
  });
  it("won't raise past 15 or past the budget", () => {
    const maxed = { strength: 15, dexterity: 15, constitution: 15, intelligence: 8, wisdom: 8, charisma: 8 };
    expect(canRaisePointBuy(maxed, "strength")).toBe(false);
    expect(canRaisePointBuy(maxed, "wisdom")).toBe(false);
    expect(canRaisePointBuy(POINT_BUY_START, "wisdom")).toBe(true);
  });
  it("rejects scores outside 8-15 or over budget", () => {
    expect(isValidBase("pointbuy", all(30))).toBe(false);
    expect(isValidBase("pointbuy", all(15))).toBe(false);
    expect(isValidBase("pointbuy", { ...POINT_BUY_START, strength: 7 })).toBe(false);
    expect(isValidBase("pointbuy", { strength: 15, dexterity: 15, constitution: 15, intelligence: 8, wisdom: 8, charisma: 8 })).toBe(true);
  });
});

describe("standard set and rolls", () => {
  it("standard set must use each number once", () => {
    expect(isValidBase("standard", spreadPool(STANDARD_ARRAY))).toBe(true);
    expect(isValidBase("standard", all(30))).toBe(false);
    expect(isValidBase("standard", { ...spreadPool(STANDARD_ARRAY), charisma: 15 })).toBe(false);
  });
  it("swapping keeps every value used once", () => {
    const s = spreadPool(STANDARD_ARRAY);
    const next = assignFromPool(s, "charisma", 15);
    expect(next.charisma).toBe(15);
    expect(next.strength).toBe(s.charisma);
    expect(isValidBase("standard", next)).toBe(true);
  });
  it("4d6 drops the lowest die", () => {
    const seq = [1, 6, 4, 3];
    let i = 0;
    const r = rollAbility(() => seq[i++]);
    expect(r.total).toBe(13);
    expect(r.dice[r.dropped]).toBe(1);
  });
  it("rolled totals stay 3-18 and must be the rolls", () => {
    const rolls = rollSixAbilities().map((r) => r.total);
    rolls.forEach((t) => { expect(t).toBeGreaterThanOrEqual(3); expect(t).toBeLessThanOrEqual(18); });
    const s = spreadPool(rolls);
    expect(isValidBase("rolled", s, rolls)).toBe(true);
    expect(isValidBase("rolled", all(18), [10, 10, 10, 10, 10, 10])).toBe(false);
    expect(isValidBase("rolled", s)).toBe(false);
  });
  it("typed scores are 3-18", () => {
    expect(isValidBase("manual", all(18))).toBe(true);
    expect(isValidBase("manual", all(30))).toBe(false);
    expect(clampBase("manual", all(30))).toEqual(all(18));
  });
});

describe("sheet limits (same as the database)", () => {
  it("reads levels like the database", () => {
    expect(classStringLevel("War Cleric 3")).toBe(3);
    expect(classStringLevel("Wizard")).toBe(1);
    expect(classStringLevel("")).toBe(0);
  });
  it("players stop at 20 below level 20, NPCs and level 20 at 30", () => {
    expect(sheetScoreCap({ isNpc: false, classLevel: "Paladin 3" })).toBe(20);
    expect(sheetScoreCap({ isNpc: false, classLevel: "Fighter 12", classLevel2: "Rogue 8" })).toBe(30);
    expect(sheetScoreCap({ isNpc: true })).toBe(30);
  });
  it("limitScores brings a backup inside the limits and leaves other fields alone", () => {
    const out = limitScores({ strength: 30, charisma: 115, wisdom: 0, id: "x" } as Record<string, unknown>, 20);
    expect(out).toEqual({ strength: 20, charisma: 20, wisdom: 1, id: "x" });
  });
});
