// Pure helpers for the player story tools: condition timers, exhaustion, rests,
// goals, bonds and recap votes. No database calls here, so they are easy to test.

/** 5e exhaustion levels (each level includes the ones before it). */
export const EXHAUSTION_EFFECTS: string[] = [
  "No exhaustion.",
  "Disadvantage on ability checks.",
  "Speed halved.",
  "Disadvantage on attack rolls and saving throws.",
  "Hit point maximum halved.",
  "Speed reduced to 0.",
  "Death.",
];

export const clampExhaustion = (n: unknown): number => {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) ? Math.max(0, Math.min(6, v)) : 0;
};

/** Every effect that applies at this exhaustion level, lowest first. */
export function exhaustionEffects(level: number): string[] {
  const l = clampExhaustion(level);
  return l === 0 ? [] : EXHAUSTION_EFFECTS.slice(1, l + 1);
}

/** How long a condition lasts. rounds = null means "until removed". */
export type ConditionTimer = { rounds: number | null; note?: string };
export type ConditionTimers = Record<string, ConditionTimer>;

/** Clean what is stored, keep only conditions that are still on. */
export function sanitizeTimers(raw: unknown, active: string[]): ConditionTimers {
  const out: ConditionTimers = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const c of active) {
    const t = src[c];
    if (!t || typeof t !== "object") continue;
    const r = (t as { rounds?: unknown }).rounds;
    const rounds =
      r === null || r === undefined || r === ""
        ? null
        : Math.max(1, Math.min(999, Math.trunc(Number(r)) || 1));
    const note = String((t as { note?: unknown }).note ?? "")
      .trim()
      .slice(0, 80);
    out[c] = note ? { rounds, note } : { rounds };
  }
  return out;
}

/**
 * One round passes: every timed condition loses a round. Conditions that reach 0
 * are returned in `ended` and dropped from both the timers and the condition list.
 */
export function tickRound(
  timers: ConditionTimers,
  conditions: string[],
): { timers: ConditionTimers; conditions: string[]; ended: string[] } {
  const next: ConditionTimers = {};
  const ended: string[] = [];
  for (const c of conditions) {
    const t = timers[c];
    if (!t) continue;
    if (t.rounds === null) {
      next[c] = t;
      continue;
    }
    const left = t.rounds - 1;
    if (left <= 0) ended.push(c);
    else next[c] = { ...t, rounds: left };
  }
  return { timers: next, conditions: conditions.filter((c) => !ended.includes(c)), ended };
}

/** Hit dice a long rest gives back: half the character's level, at least one. */
export function hitDiceBack(level: number, used: number): number {
  const l = Math.max(1, Math.trunc(Number(level) || 1));
  const u = Math.max(0, Math.trunc(Number(used) || 0));
  return Math.max(0, u - Math.max(1, Math.floor(l / 2)));
}

export type RestCharacter = {
  hp_max?: number | null;
  hit_dice_used?: number | null;
  exhaustion_level?: number | null;
};

/** Changes a long rest makes on the characters row. */
export function longRestPatch(c: RestCharacter, level: number) {
  return {
    hp_current: Math.max(0, Number(c.hp_max) || 0),
    temp_hp: 0,
    death_save_successes: 0,
    death_save_failures: 0,
    hit_dice_used: hitDiceBack(level, Number(c.hit_dice_used) || 0),
    exhaustion_level: Math.max(0, clampExhaustion(c.exhaustion_level) - 1),
  };
}

/** What a long rest does, said plainly, for the reminder list. */
export const LONG_REST_STEPS = [
  "Hit points back to full, temporary HP gone",
  "Half your hit dice come back (at least one)",
  "All spell slots come back",
  "Class features that refill on a short or long rest come back",
  "One level of exhaustion goes away (if you ate and drank)",
  "Death saves reset",
];
export const DEFAULT_REMINDERS = [
  "Prepare spells for tomorrow",
  "Eat a ration and drink water",
  "Pick who keeps watch",
];

/** Clean a reminder list: trimmed, no blanks or repeats, 20 at most, 80 characters each. */
export function sanitizeReminders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const t = String(r ?? "")
      .trim()
      .slice(0, 80);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= 20) break;
  }
  return out;
}

export const GOAL_KINDS = [
  { id: "short", label: "Short-term" },
  { id: "long", label: "Long-term" },
  { id: "secret", label: "Secret" },
] as const;
export type GoalKind = (typeof GOAL_KINDS)[number]["id"];

export const BOND_KINDS: { id: string; label: string; icon: string }[] = [
  { id: "friend", label: "Friend", icon: "🤝" },
  { id: "ally", label: "Ally", icon: "🛡️" },
  { id: "family", label: "Family", icon: "🏠" },
  { id: "mentor", label: "Mentor", icon: "📖" },
  { id: "student", label: "Student", icon: "🎓" },
  { id: "love", label: "Love", icon: "❤️" },
  { id: "rival", label: "Rival", icon: "⚔️" },
  { id: "distrust", label: "Distrust", icon: "👁️" },
  { id: "debt", label: "Owes / owed", icon: "🪙" },
  { id: "other", label: "Other", icon: "✳️" },
];
export const bondKind = (id: string) =>
  BOND_KINDS.find((k) => k.id === id) ?? BOND_KINDS[BOND_KINDS.length - 1];

/** -3..3 to words. */
export function bondStrength(n: number): string {
  const v = Math.max(-3, Math.min(3, Math.trunc(Number(n) || 0)));
  return ["Bitter", "Cold", "Uneasy", "Neutral", "Warm", "Close", "Unbreakable"][v + 3];
}

export type RecapVote = {
  voter_id: string;
  stars: number;
  mvp_user_id: string | null;
  comment?: string;
};

/** Average stars (one decimal) and MVP counts, most votes first. */
export function summarizeVotes(votes: RecapVote[]) {
  const good = votes.filter((v) => v.stars >= 1 && v.stars <= 5);
  const average = good.length
    ? Math.round((good.reduce((s, v) => s + v.stars, 0) / good.length) * 10) / 10
    : 0;
  const counts = new Map<string, number>();
  for (const v of good)
    if (v.mvp_user_id) counts.set(v.mvp_user_id, (counts.get(v.mvp_user_id) ?? 0) + 1);
  const mvp = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([userId, count]) => ({ userId, count }));
  return { count: good.length, average, mvp };
}

/** Move a goal's progress by a step, kept within 0..100. */
export const stepProgress = (p: number, step: number) =>
  Math.max(0, Math.min(100, Math.round((Number(p) || 0) + step)));
