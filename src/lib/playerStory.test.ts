import { describe, expect, it } from "vitest";
import {
  bondKind,
  bondStrength,
  clampExhaustion,
  exhaustionEffects,
  hitDiceBack,
  longRestPatch,
  sanitizeReminders,
  sanitizeTimers,
  stepProgress,
  summarizeVotes,
  tickRound,
} from "./playerStory";

describe("exhaustion", () => {
  it("clamps to 0..6", () => {
    expect(clampExhaustion(-2)).toBe(0);
    expect(clampExhaustion(9)).toBe(6);
    expect(clampExhaustion("x")).toBe(0);
    expect(clampExhaustion(3.7)).toBe(3);
  });
  it("lists effects up to the level", () => {
    expect(exhaustionEffects(0)).toEqual([]);
    expect(exhaustionEffects(2)).toEqual(["Disadvantage on ability checks.", "Speed halved."]);
    expect(exhaustionEffects(6)).toHaveLength(6);
  });
});

describe("condition timers", () => {
  it("keeps only active conditions and cleans values", () => {
    const t = sanitizeTimers(
      { Poisoned: { rounds: "3", note: " ghoul " }, Prone: { rounds: null }, Gone: { rounds: 2 } },
      ["Poisoned", "Prone"],
    );
    expect(t).toEqual({ Poisoned: { rounds: 3, note: "ghoul" }, Prone: { rounds: null } });
    expect(sanitizeTimers(null, ["Poisoned"])).toEqual({});
    expect(sanitizeTimers([], ["Poisoned"])).toEqual({});
    expect(sanitizeTimers({ Poisoned: { rounds: 0 } }, ["Poisoned"]).Poisoned.rounds).toBe(1);
  });
  it("ticks a round and ends conditions at zero", () => {
    const r = tickRound(
      { Poisoned: { rounds: 1 }, Frightened: { rounds: 3 }, Prone: { rounds: null } },
      ["Poisoned", "Frightened", "Prone", "Blinded"],
    );
    expect(r.ended).toEqual(["Poisoned"]);
    expect(r.conditions).toEqual(["Frightened", "Prone", "Blinded"]);
    expect(r.timers).toEqual({ Frightened: { rounds: 2 }, Prone: { rounds: null } });
  });
});

describe("long rest", () => {
  it("gives back half the level in hit dice, at least one", () => {
    expect(hitDiceBack(1, 1)).toBe(0);
    expect(hitDiceBack(5, 4)).toBe(2);
    expect(hitDiceBack(10, 3)).toBe(0);
    expect(hitDiceBack(3, 0)).toBe(0);
  });
  it("builds the patch", () => {
    expect(longRestPatch({ hp_max: 22, hit_dice_used: 3, exhaustion_level: 2 }, 4)).toEqual({
      hp_current: 22,
      temp_hp: 0,
      death_save_successes: 0,
      death_save_failures: 0,
      hit_dice_used: 1,
      exhaustion_level: 1,
    });
    expect(longRestPatch({}, 1).exhaustion_level).toBe(0);
  });
});

describe("reminders", () => {
  it("cleans, dedupes and caps", () => {
    expect(sanitizeReminders([" Water ", "water", "", null, "Spells"])).toEqual([
      "Water",
      "Spells",
    ]);
    expect(sanitizeReminders("nope")).toEqual([]);
    expect(sanitizeReminders(Array.from({ length: 30 }, (_, i) => `r${i}`))).toHaveLength(20);
  });
});

describe("bonds and goals", () => {
  it("names bond kinds and strength", () => {
    expect(bondKind("rival").icon).toBe("⚔️");
    expect(bondKind("weird").id).toBe("other");
    expect(bondStrength(-3)).toBe("Bitter");
    expect(bondStrength(0)).toBe("Neutral");
    expect(bondStrength(9)).toBe("Unbreakable");
  });
  it("steps progress within 0..100", () => {
    expect(stepProgress(90, 25)).toBe(100);
    expect(stepProgress(10, -25)).toBe(0);
    expect(stepProgress(50, 25)).toBe(75);
  });
});

describe("recap votes", () => {
  it("averages stars and counts MVPs", () => {
    const s = summarizeVotes([
      { voter_id: "a", stars: 5, mvp_user_id: "x" },
      { voter_id: "b", stars: 4, mvp_user_id: "y" },
      { voter_id: "c", stars: 4, mvp_user_id: "x" },
    ]);
    expect(s.count).toBe(3);
    expect(s.average).toBe(4.3);
    expect(s.mvp).toEqual([
      { userId: "x", count: 2 },
      { userId: "y", count: 1 },
    ]);
    expect(summarizeVotes([]).average).toBe(0);
  });
});
