import { describe, expect, it } from "vitest";
import {
  classLevelOrOne,
  levelUpSkillModifier,
  recalcSkillModifier,
  recalcSpellNumbers,
  setClassLevel,
} from "./levelUpMath";
import { profBonusForLevel } from "./types";

describe("level up recalculation", () => {
  it("proficiency rises to +3 at level 5", () => expect(profBonusForLevel(5)).toBe(3));
  it("proficient skill adds prof", () => expect(recalcSkillModifier(16, true, 3)).toBe(6));
  it("non-proficient skill is ability mod only", () =>
    expect(recalcSkillModifier(16, false, 3)).toBe(3));
  it("spell DC and attack", () => expect(recalcSpellNumbers(18, 3)).toEqual({ dc: 15, attack: 7 }));
});

describe("level up keeps skill bonuses", () => {
  const base = { oldScore: 14, newScore: 14, oldProf: 2, newProf: 3 };
  it("plain proficient skill gains the new bonus", () =>
    expect(levelUpSkillModifier({ ...base, oldModifier: 4, proficient: true })).toBe(5));
  it("expertise keeps double proficiency", () =>
    expect(levelUpSkillModifier({ ...base, oldModifier: 6, proficient: true })).toBe(8));
  it("custom bonus on a non-proficient skill is kept", () =>
    expect(levelUpSkillModifier({ ...base, oldModifier: 3, proficient: false })).toBe(3));
  it("ability increase flows through", () =>
    expect(levelUpSkillModifier({ ...base, newScore: 16, oldModifier: 4, proficient: true })).toBe(
      6,
    ));
});

describe("class strings with no number", () => {
  it("count as level 1", () => expect(classLevelOrOne("Wizard", 0)).toBe(1));
  it("no class is level 0", () => expect(classLevelOrOne("", 0)).toBe(0));
  it("bump a bare class to 2", () => expect(setClassLevel("Wizard", 2)).toBe("Wizard 2"));
  it("bump a numbered class", () => expect(setClassLevel("War Cleric 3", 4)).toBe("War Cleric 4"));
});
