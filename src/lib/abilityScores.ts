// Ability score limits, in one place, so the create wizard, the sheet and imports agree
// with the database check in 0019_ability_score_limits.sql.
//
// New characters pick their base scores one of four ways:
//  - standard: the standard set 15, 14, 13, 12, 10, 8, each used once
//  - pointbuy: every score 8 to 15, costing up to 27 points
//  - rolled: the app rolls 4d6 and drops the lowest die, six times; each roll used once
//  - manual: typed in, 3 to 18 (for tables where the DM lets players roll real dice)
// After racial bonuses a new character's scores stop at 20.
// On a sheet, a player's scores stop at 20 until level 20; only the DM can set higher ones
// (magic items, epic boons). NPCs can go to 30.

import { ABILITY_KEYS, STANDARD_ARRAY, type AbilityKey } from "./characterRules";
import { rollDie } from "./dice";

export type Scores = Record<AbilityKey, number>;
export type ScoreMethod = "standard" | "pointbuy" | "rolled" | "manual";

export const SCORE_FLOOR = 1;
export const SCORE_CEILING = 30;
export const PLAYER_SCORE_CAP = 20;
export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_MIN = 8;
export const POINT_BUY_MAX = 15;
export const MANUAL_MIN = 3;
export const MANUAL_MAX = 18;

/** Point cost of one score in point buy: 8 costs 0, 13 costs 5, 14 costs 7, 15 costs 9. */
export const POINT_BUY_COST: Record<number, number> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};

export const METHOD_LABELS: Record<ScoreMethod, string> = {
  standard: "Standard set",
  pointbuy: "Point buy",
  rolled: "Roll all 6",
  manual: "Type my own",
};

/** Lowest and highest base score a method allows. */
export function methodRange(method: ScoreMethod): { min: number; max: number } {
  switch (method) {
    case "pointbuy":
      return { min: POINT_BUY_MIN, max: POINT_BUY_MAX };
    case "standard":
      return { min: 8, max: 15 };
    case "rolled":
      return { min: 3, max: 18 };
    case "manual":
      return { min: MANUAL_MIN, max: MANUAL_MAX };
  }
}

/** Keep a number inside [min, max]; anything that isn't a number becomes the fallback. */
export function clampInt(n: unknown, min: number, max: number, fallback = min): number {
  const v = typeof n === "number" ? n : parseInt(String(n ?? ""), 10);
  if (!Number.isFinite(v)) return Math.max(min, Math.min(max, fallback));
  return Math.max(min, Math.min(max, Math.trunc(v)));
}

export function pointBuyCost(scores: Scores): number {
  return ABILITY_KEYS.reduce((sum, k) => sum + (POINT_BUY_COST[scores[k]] ?? 99), 0);
}

export function pointsLeft(scores: Scores): number {
  return POINT_BUY_BUDGET - pointBuyCost(scores);
}

/** Can this score go up by one in point buy without passing 15 or the 27-point budget? */
export function canRaisePointBuy(scores: Scores, k: AbilityKey): boolean {
  const v = scores[k];
  if (v >= POINT_BUY_MAX) return false;
  const extra = (POINT_BUY_COST[v + 1] ?? 99) - (POINT_BUY_COST[v] ?? 0);
  return extra <= pointsLeft(scores);
}

export const POINT_BUY_START: Scores = {
  strength: 8,
  dexterity: 8,
  constitution: 8,
  intelligence: 8,
  wisdom: 8,
  charisma: 8,
};

/** Is `values` the same list of numbers as `pool`, in any order? */
export function usesPoolOnce(values: number[], pool: readonly number[]): boolean {
  if (values.length !== pool.length) return false;
  const a = [...values].sort((x, y) => x - y);
  const b = [...pool].sort((x, y) => x - y);
  return a.every((v, i) => v === b[i]);
}

/** Does this set of base scores follow the method's rules? `rolls` is the six rolled totals. */
export function isValidBase(
  method: ScoreMethod,
  scores: Scores,
  rolls?: readonly number[],
): boolean {
  const values = ABILITY_KEYS.map((k) => scores[k]);
  if (values.some((v) => !Number.isInteger(v))) return false;
  switch (method) {
    case "standard":
      return usesPoolOnce(values, STANDARD_ARRAY);
    case "pointbuy":
      return (
        values.every((v) => v >= POINT_BUY_MIN && v <= POINT_BUY_MAX) &&
        pointBuyCost(scores) <= POINT_BUY_BUDGET
      );
    case "rolled":
      return !!rolls && rolls.length === 6 && usesPoolOnce(values, rolls);
    case "manual":
      return values.every((v) => v >= MANUAL_MIN && v <= MANUAL_MAX);
  }
}

/** Force any set of scores into the method's range (used before saving, as a last guard). */
export function clampBase(method: ScoreMethod, scores: Scores): Scores {
  const { min, max } = methodRange(method);
  const out = { ...scores };
  for (const k of ABILITY_KEYS) out[k] = clampInt(scores[k], min, max, 10);
  return out;
}

/**
 * Put a value on one ability and keep each value of a fixed pool (standard set or rolls)
 * used once: the ability that had this value takes the old one.
 */
export function assignFromPool(scores: Scores, k: AbilityKey, value: number): Scores {
  const out = { ...scores };
  const other = ABILITY_KEYS.find((o) => o !== k && out[o] === value);
  if (other) out[other] = out[k];
  out[k] = value;
  return out;
}

/** Spread a pool over the abilities in the given order (best value first). */
export function spreadPool(
  pool: readonly number[],
  order: readonly AbilityKey[] = ABILITY_KEYS,
): Scores {
  const sorted = [...pool].sort((a, b) => b - a);
  const keys = [...order, ...ABILITY_KEYS.filter((k) => !order.includes(k))];
  const out = { ...POINT_BUY_START };
  keys.slice(0, 6).forEach((k, i) => {
    out[k] = sorted[i];
  });
  return out;
}

export type AbilityRoll = { dice: number[]; dropped: number; total: number };

/** 4d6, drop the lowest. `die` is swappable for tests. */
export function rollAbility(die: () => number = () => rollDie(6)): AbilityRoll {
  const dice = [die(), die(), die(), die()];
  const dropped = dice.indexOf(Math.min(...dice));
  const total = dice.reduce((s, d, i) => (i === dropped ? s : s + d), 0);
  return { dice, dropped, total };
}

export function rollSixAbilities(die?: () => number): AbilityRoll[] {
  return Array.from({ length: 6 }, () => rollAbility(die));
}

/** Character level from its class strings, the same way the database reads them ("Cleric 3" -> 3). */
export function classStringLevel(s: string | null | undefined): number {
  const t = (s ?? "").trim();
  if (!t) return 0;
  const m = t.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : 1;
}

/** Highest score a character's owner can set on the sheet. */
export function sheetScoreCap(opts: {
  isNpc: boolean;
  classLevel?: string | null;
  classLevel2?: string | null;
}): number {
  if (opts.isNpc) return SCORE_CEILING;
  const level = classStringLevel(opts.classLevel) + classStringLevel(opts.classLevel2);
  return level >= 20 ? SCORE_CEILING : PLAYER_SCORE_CAP;
}

/** Bring a whole row of scores inside 1..cap, e.g. before restoring a backup or importing a PDF. */
export function limitScores<T extends Partial<Record<AbilityKey, unknown>>>(
  row: T,
  cap: number,
): T {
  const out: Record<string, unknown> = { ...row };
  for (const k of ABILITY_KEYS) {
    if (row[k] === undefined || row[k] === null) continue;
    out[k] = clampInt(row[k], SCORE_FLOOR, cap, 10);
  }
  return out as T;
}

/**
 * What a score box does with one keystroke: keep digits only (two at most), snap anything
 * over the top to the top right away, and save a value once it is in range.
 * Below-range drafts ("1" on the way to "14") are kept until the box loses focus.
 */
export function scoreKeystroke(
  raw: string,
  min: number,
  max: number,
): { draft: string; commit: number | null } {
  const digits = raw.replace(/\D/g, "").slice(0, 2);
  if (digits === "") return { draft: "", commit: null };
  const n = parseInt(digits, 10);
  if (n > max) return { draft: String(max), commit: max };
  return { draft: digits, commit: n >= min ? n : null };
}

// ---- Quick stats on the sheet ----------------------------------------------------------
// Players who made a character before the wizard had these methods (or typed their scores
// in by hand) can fill all six at once from the sheet: roll all six, or the standard set.

/** The sheet's quick-stats helper sets starting scores, so it stops once score increases begin (level 4). */
export const QUICK_STATS_MAX_LEVEL = 3;

export function canUseQuickStats(opts: {
  isNpc: boolean;
  classLevel?: string | null;
  classLevel2?: string | null;
}): boolean {
  if (opts.isNpc) return false;
  const level = classStringLevel(opts.classLevel) + classStringLevel(opts.classLevel2);
  return level <= QUICK_STATS_MAX_LEVEL;
}

/** Base scores plus racial bonuses, each kept inside 1..cap. */
export function withBonuses(
  base: Scores,
  bonus: Partial<Scores>,
  cap: number = PLAYER_SCORE_CAP,
): Scores {
  const out = { ...base };
  for (const k of ABILITY_KEYS)
    out[k] = clampInt((base[k] ?? 10) + (bonus[k] ?? 0), SCORE_FLOOR, cap, 10);
  return out;
}

/** Where the sheet keeps one character's single set of rolls on this device. */
export const quickRollsKey = (characterId: string) => `ember:quick-stat-rolls:${characterId}`;

/** Read saved rolls back; anything that isn't six real 4d6 rolls counts as no rolls. */
export function parseSavedRolls(raw: string | null | undefined): AbilityRoll[] | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(data) || data.length !== 6) return null;
  const out: AbilityRoll[] = [];
  for (const r of data) {
    const dice = (r as AbilityRoll)?.dice;
    if (
      !Array.isArray(dice) ||
      dice.length !== 4 ||
      !dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)
    )
      return null;
    // Work the dropped die and total out again rather than trusting what was stored.
    const dropped = dice.indexOf(Math.min(...dice));
    out.push({
      dice: [...dice],
      dropped,
      total: dice.reduce((s, d, i) => (i === dropped ? s : s + d), 0),
    });
  }
  return out;
}
