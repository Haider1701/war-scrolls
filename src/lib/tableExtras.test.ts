import { describe, expect, it } from "vitest";
import {
  findTarget,
  giveSpotlight,
  modifierFor,
  NEW_SPOTLIGHT,
  quietest,
  ROLL_TARGETS,
  sanitizeSpotlight,
  scoreAnswers,
  spotlightSeconds,
  targetKey,
  targetLabel,
} from "./tableExtras";

const abilities = {
  strength: 8,
  dexterity: 16,
  constitution: 14,
  intelligence: 10,
  wisdom: 13,
  charisma: 12,
};

describe("roll targets", () => {
  it("has 18 skills, 6 saves and 6 checks with unique keys", () => {
    expect(ROLL_TARGETS.filter((t) => t.kind === "skill")).toHaveLength(18);
    expect(ROLL_TARGETS.filter((t) => t.kind === "save")).toHaveLength(6);
    expect(ROLL_TARGETS.filter((t) => t.kind === "check")).toHaveLength(6);
    expect(new Set(ROLL_TARGETS.map(targetKey)).size).toBe(30);
    expect(findTarget("skill", "Stealth")?.ability).toBe("dexterity");
    expect(findTarget("skill", "Flying")).toBeNull();
  });
  it("labels saves and checks", () => {
    expect(targetLabel("save", "Wisdom")).toBe("Wisdom saving throw");
    expect(targetLabel("skill", "Perception")).toBe("Perception check");
  });
  it("works out the modifier like the Stats tab", () => {
    expect(modifierFor("skill", "Stealth", abilities, { "skill:Stealth": true }, 2)).toBe(5);
    expect(modifierFor("skill", "Perception", abilities, {}, 2)).toBe(1);
    expect(modifierFor("save", "Strength", abilities, { "save:Strength": true }, 3)).toBe(2);
    expect(modifierFor("check", "Dexterity", abilities, { "check:Dexterity": true }, 3)).toBe(3);
    expect(modifierFor("skill", "Nope", abilities, {}, 2)).toBe(0);
    expect(modifierFor("skill", "Arcana", null, {}, 2)).toBe(0);
  });
  it("sorts answers and marks the DC", () => {
    const out = scoreAnswers(
      [
        { character_id: "a", character_name: "Aria", total: 12, natural_roll: 9, breakdown: "" },
        { character_id: "b", character_name: "Brom", total: 17, natural_roll: 15, breakdown: "" },
      ],
      15,
    );
    expect(out.map((a) => [a.character_name, a.pass])).toEqual([
      ["Brom", true],
      ["Aria", false],
    ]);
    expect(scoreAnswers(out, null)[0].pass).toBeNull();
  });
});

describe("spotlight", () => {
  it("counts time and turns, and pauses on a second tap", () => {
    let s = giveSpotlight(NEW_SPOTLIGHT, "a", 0);
    expect(s.turns.a).toBe(1);
    expect(spotlightSeconds(s, "a", 30_000)).toBe(30);
    s = giveSpotlight(s, "b", 60_000);
    expect(s.seconds.a).toBe(60);
    expect(s.current).toBe("b");
    s = giveSpotlight(s, "b", 90_000);
    expect(s.current).toBeNull();
    expect(s.seconds.b).toBe(30);
    expect(quietest(s, ["a", "b", "c"], 90_000)).toBe("c");
    expect(quietest(s, ["a", "b"], 90_000)).toBe("b");
    expect(quietest(s, [], 0)).toBeNull();
  });
  it("cleans stored values", () => {
    expect(sanitizeSpotlight(null)).toEqual(NEW_SPOTLIGHT);
    expect(sanitizeSpotlight({ current: 5, seconds: { a: -3, b: "12" }, turns: { a: 2 } })).toEqual(
      { current: null, since: null, seconds: { b: 12 }, turns: { a: 2 } },
    );
  });
});
