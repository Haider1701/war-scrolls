// Round 3 helpers: conditions, travel days, replaying moves, saved moments.
// Pure functions only, so they can be tested without a browser.

import type { Pt } from "./battleMap";

export const CONDITIONS = [
  { id: "blinded", label: "Blinded", icon: "🙈" },
  { id: "charmed", label: "Charmed", icon: "💕" },
  { id: "deafened", label: "Deafened", icon: "🙉" },
  { id: "frightened", label: "Frightened", icon: "😱" },
  { id: "grappled", label: "Grappled", icon: "🤼" },
  { id: "incapacitated", label: "Incapacitated", icon: "💫" },
  { id: "invisible", label: "Invisible", icon: "👻" },
  { id: "paralyzed", label: "Paralyzed", icon: "⚡" },
  { id: "petrified", label: "Petrified", icon: "🗿" },
  { id: "poisoned", label: "Poisoned", icon: "🤢" },
  { id: "prone", label: "Prone", icon: "🛌" },
  { id: "restrained", label: "Restrained", icon: "⛓️" },
  { id: "stunned", label: "Stunned", icon: "😵" },
  { id: "unconscious", label: "Unconscious", icon: "💤" },
  { id: "exhausted", label: "Exhausted", icon: "😩" },
  { id: "concentrating", label: "Concentrating", icon: "🧠" },
  { id: "blessed", label: "Blessed", icon: "✨" },
  { id: "hasted", label: "Hasted", icon: "💨" },
  { id: "raging", label: "Raging", icon: "😡" },
  { id: "hidden", label: "Hiding", icon: "🫥" },
] as const;

export type ConditionId = (typeof CONDITIONS)[number]["id"];
export const MAX_CONDITIONS = 8;

export function conditionInfo(id: string) {
  return CONDITIONS.find((c) => c.id === id) ?? null;
}

/** Add or remove a condition, keeping at most 8 and only known ones. */
export function toggleCondition(list: readonly string[], id: string): string[] {
  const known = list.filter((c) => conditionInfo(c));
  if (known.includes(id)) return known.filter((c) => c !== id);
  if (!conditionInfo(id) || known.length >= MAX_CONDITIONS) return known;
  return [...known, id];
}

/** "30 ft up", "10 ft down", or "" on the ground. */
export function elevationLabel(ft: number | null | undefined) {
  if (!ft) return "";
  return ft > 0 ? `${ft} ft up` : `${-ft} ft down`;
}

// ---------------------------------------------------------------- travel maps

export type Unit = "ft" | "mi";

/** Travel pace from the Player's Handbook: miles in a day of travel. */
export const PACES = [
  { id: "fast", label: "Fast", miles: 30, note: "−5 to noticing things" },
  { id: "normal", label: "Normal", miles: 24, note: "" },
  { id: "slow", label: "Slow", miles: 18, note: "can sneak" },
] as const;

export function routeLength(points: Pt[], unitsPerCell: number) {
  let cells = 0;
  for (let i = 1; i < points.length; i++)
    cells += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return cells * unitsPerCell;
}

export function formatDistance(n: number, unit: Unit) {
  if (unit === "mi") {
    const v = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
    return `${v} ${v === 1 ? "mile" : "miles"}`;
  }
  return `${Math.round(n)} ft`;
}

/** Days of travel, rounded to the half day. */
export function travelDays(miles: number, perDay: number) {
  if (miles <= 0) return 0;
  return Math.max(0.5, Math.ceil((miles / perDay) * 2) / 2);
}

export function formatDays(d: number) {
  if (d === 0) return "no time";
  if (d === 0.5) return "half a day";
  return `${d} ${d === 1 ? "day" : "days"}`;
}

/** One line for a route: "48 miles: 2 days normal, 1.5 fast, 3 slow". */
export function describeRoute(miles: number) {
  const [fast, normal, slow] = PACES.map((p) => travelDays(miles, p.miles));
  return `${formatDistance(miles, "mi")}: ${formatDays(normal)} at normal pace (fast ${formatDays(fast)}, slow ${formatDays(slow)})`;
}

// ---------------------------------------------------------------- replay

export type Move = {
  id: number;
  token_id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  round: number | null;
  at: string;
};

/**
 * Where every token stood after the first `step` moves, working back from where
 * they stand now. step = moves.length is now; step = 0 is before the first move.
 */
export function positionsAt<T extends { id: string; x: number; y: number }>(
  tokens: T[],
  moves: Move[],
  step: number,
): T[] {
  const pos = new Map(tokens.map((t) => [t.id, { x: t.x, y: t.y }]));
  for (let i = moves.length - 1; i >= Math.max(0, step); i--) {
    const m = moves[i];
    if (pos.has(m.token_id)) pos.set(m.token_id, { x: m.x0, y: m.y0 });
  }
  return tokens.map((t) => {
    const p = pos.get(t.id)!;
    return p.x === t.x && p.y === t.y ? t : { ...t, ...p };
  });
}

/** "Round 2, move 5 of 31" style text for the replay slider. */
export function replayLabel(moves: Move[], step: number) {
  if (!moves.length) return "No moves yet";
  if (step <= 0) return "Before the first move";
  const m = moves[Math.min(step, moves.length) - 1];
  const where = m.round != null ? `Round ${m.round}, move` : "Move";
  return `${where} ${step} of ${moves.length}`;
}

// ---------------------------------------------------------------- saved moments

export type SnapToken = { id: string; x: number; y: number; hidden: boolean };
export type SnapFeature = { id: string; state: string | null; revealed: boolean };

export function snapshotTokens(
  tokens: { id: string; x: number; y: number; hidden?: boolean }[],
): SnapToken[] {
  return tokens.map((t) => ({ id: t.id, x: t.x, y: t.y, hidden: !!t.hidden }));
}

export function snapshotFeatures(
  features: { id: string; kind: string; state: string | null; revealed?: boolean }[],
): SnapFeature[] {
  return features
    .filter((f) => f.kind !== "wall")
    .map((f) => ({ id: f.id, state: f.state, revealed: !!f.revealed }));
}

/** What restoring a moment would change: only tokens and features that still exist and moved. */
export function snapshotChanges(
  saved: { tokens: SnapToken[]; features: SnapFeature[] },
  now: {
    tokens: { id: string; x: number; y: number; hidden?: boolean }[];
    features: { id: string; state: string | null; revealed?: boolean }[];
  },
) {
  const tokens: SnapToken[] = [];
  for (const s of saved.tokens) {
    const t = now.tokens.find((x) => x.id === s.id);
    if (t && (t.x !== s.x || t.y !== s.y || !!t.hidden !== s.hidden)) tokens.push(s);
  }
  const features: SnapFeature[] = [];
  for (const s of saved.features) {
    const f = now.features.find((x) => x.id === s.id);
    if (f && (f.state !== s.state || !!f.revealed !== s.revealed)) features.push(s);
  }
  return { tokens, features };
}
