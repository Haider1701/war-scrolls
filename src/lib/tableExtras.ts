// Pure helpers for group roll requests and the spotlight tracker.
import { abilityMod, SAVE_LIST, SKILL_LIST, type Abilities } from "./types";

export type RollKind = "skill" | "save" | "check";
export type RollTarget = { kind: RollKind; name: string; ability: keyof Abilities; emoji: string };

const ABILITY_NAMES: { name: string; ability: keyof Abilities; emoji: string }[] = [
  { name: "Strength", ability: "strength", emoji: "💪" },
  { name: "Dexterity", ability: "dexterity", emoji: "🏃" },
  { name: "Constitution", ability: "constitution", emoji: "❤️" },
  { name: "Intelligence", ability: "intelligence", emoji: "🧠" },
  { name: "Wisdom", ability: "wisdom", emoji: "🦉" },
  { name: "Charisma", ability: "charisma", emoji: "👑" },
];

/** Everything the DM can ask the party to roll. */
export const ROLL_TARGETS: RollTarget[] = [
  ...SKILL_LIST.map((s) => ({ kind: "skill" as const, ...s })),
  ...SAVE_LIST.map((s) => ({ kind: "save" as const, ...s })),
  ...ABILITY_NAMES.map((s) => ({ kind: "check" as const, ...s })),
];

export const targetKey = (t: Pick<RollTarget, "kind" | "name">) => `${t.kind}:${t.name}`;
export const findTarget = (kind: string, name: string) =>
  ROLL_TARGETS.find((t) => t.kind === kind && t.name === name) ?? null;

export function targetLabel(kind: string, name: string): string {
  if (kind === "save") return `${name} saving throw`;
  if (kind === "check") return `${name} check`;
  return `${name} check`;
}

/**
 * The same modifier the Stats tab shows: ability modifier, plus the proficiency bonus
 * when the character is proficient in that skill or save. Plain ability checks get none.
 */
export function modifierFor(
  kind: string,
  name: string,
  abilities: Partial<Abilities> | null,
  proficient: Record<string, boolean>,
  proficiencyBonus: number,
): number {
  const t = findTarget(kind, name);
  if (!t) return 0;
  const score = Number(abilities?.[t.ability] ?? 10);
  const mod = abilityMod(Number.isFinite(score) ? score : 10);
  if (kind === "check") return mod;
  return (
    mod +
    (proficient[`${kind}:${name}`] ? Math.max(0, Math.floor(Number(proficiencyBonus) || 0)) : 0)
  );
}

export type RollAnswer = {
  character_id: string;
  character_name: string;
  total: number;
  natural_roll: number;
  breakdown: string;
};

/** Sort answers highest first and mark who beat the DC (a natural 20 or 1 is shown, not auto pass/fail). */
export function scoreAnswers(
  answers: RollAnswer[],
  dc: number | null,
): (RollAnswer & { pass: boolean | null })[] {
  return [...answers]
    .sort((a, b) => b.total - a.total || a.character_name.localeCompare(b.character_name))
    .map((a) => ({ ...a, pass: dc == null ? null : a.total >= dc }));
}

// Spotlight tracker ----------------------------------------------------------------------------

export type Spotlight = {
  current: string | null;
  since: number | null;
  seconds: Record<string, number>;
  turns: Record<string, number>;
};
export const NEW_SPOTLIGHT: Spotlight = { current: null, since: null, seconds: {}, turns: {} };

export function sanitizeSpotlight(raw: unknown): Spotlight {
  if (!raw || typeof raw !== "object") return { ...NEW_SPOTLIGHT, seconds: {}, turns: {} };
  const o = raw as Record<string, unknown>;
  const nums = (v: unknown) => {
    const out: Record<string, number> = {};
    if (v && typeof v === "object")
      for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
        const x = Math.floor(Number(n));
        if (Number.isFinite(x) && x >= 0) out[k] = x;
      }
    return out;
  };
  const since = Number(o.since);
  return {
    current: typeof o.current === "string" ? o.current : null,
    since: typeof o.current === "string" && Number.isFinite(since) ? since : null,
    seconds: nums(o.seconds),
    turns: nums(o.turns),
  };
}

/** Close the running stretch into the totals. */
function settle(s: Spotlight, now: number): Spotlight {
  if (!s.current || s.since == null) return s;
  const add = Math.max(0, Math.round((now - s.since) / 1000));
  return {
    ...s,
    seconds: { ...s.seconds, [s.current]: (s.seconds[s.current] ?? 0) + add },
    since: now,
  };
}

/** Give the spotlight to someone (or null to pause). Tapping the same person again pauses. */
export function giveSpotlight(s: Spotlight, who: string | null, now: number): Spotlight {
  const done = settle(s, now);
  if (who === null || who === s.current) return { ...done, current: null, since: null };
  return {
    ...done,
    current: who,
    since: now,
    turns: { ...done.turns, [who]: (done.turns[who] ?? 0) + 1 },
  };
}

/** Seconds so far, counting the running stretch. */
export function spotlightSeconds(s: Spotlight, who: string, now: number): number {
  const base = s.seconds[who] ?? 0;
  return s.current === who && s.since != null
    ? base + Math.max(0, Math.round((now - s.since) / 1000))
    : base;
}

/** Who has had the least time so far (ties go to fewer turns). */
export function quietest(s: Spotlight, people: string[], now: number): string | null {
  if (!people.length) return null;
  return [...people].sort(
    (a, b) =>
      spotlightSeconds(s, a, now) - spotlightSeconds(s, b, now) ||
      (s.turns[a] ?? 0) - (s.turns[b] ?? 0),
  )[0];
}
