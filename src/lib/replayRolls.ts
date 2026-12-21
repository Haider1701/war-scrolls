// Dice rolls shown alongside the battle-map replay: which rolls happened around each move.
import type { Move } from "./battleStory";

export type ReplayRoll = {
  id: string;
  roller_name: string;
  label: string;
  total: number;
  crit: "hit" | "miss" | null;
  damage_total: number | null;
  visibility: "party" | "dm";
  created_at: string;
};

/** Rolls made up to this many minutes before the first move still count as part of the fight. */
export const LEAD_MINUTES = 10;

const t = (s: string) => new Date(s).getTime();

/** The time window to load rolls for: a little before the first move up to the last move (or now). */
export function rollWindow(moves: Move[], now = Date.now()): { from: string; to: string } | null {
  if (!moves.length) return null;
  const first = t(moves[0].at);
  const last = t(moves[moves.length - 1].at);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  return {
    from: new Date(first - LEAD_MINUTES * 60_000).toISOString(),
    to: new Date(Math.max(last, now)).toISOString(),
  };
}

/**
 * Rolls that belong to replay step `step` (1 = the first move): those made after the
 * previous move and up to this one. Step 1 also takes rolls from the minutes before
 * the first move (initiative, opening attacks). Step 0 has none.
 */
export function rollsAtStep(rolls: ReplayRoll[], moves: Move[], step: number): ReplayRoll[] {
  if (step <= 0 || !moves.length) return [];
  const i = Math.min(step, moves.length) - 1;
  const end = t(moves[i].at);
  const start = i === 0 ? end - LEAD_MINUTES * 60_000 : t(moves[i - 1].at);
  return rolls
    .filter((r) => {
      const at = t(r.created_at);
      return at > start && at <= end;
    })
    .sort((a, b) => t(a.created_at) - t(b.created_at));
}

/** Rolls made after the last move: shown when the replay reaches the end. */
export function rollsAfterLastMove(rolls: ReplayRoll[], moves: Move[]): ReplayRoll[] {
  if (!moves.length) return [];
  const end = t(moves[moves.length - 1].at);
  return rolls
    .filter((r) => t(r.created_at) > end)
    .sort((a, b) => t(a.created_at) - t(b.created_at));
}

/** One line for a roll: "Aria · Longsword attack: 18 (crit!) · 11 damage". */
export function rollLine(r: ReplayRoll): string {
  const crit = r.crit === "hit" ? " (natural 20)" : r.crit === "miss" ? " (natural 1)" : "";
  const dmg = r.damage_total != null ? ` · ${r.damage_total} damage` : "";
  return `${r.roller_name} · ${r.label}: ${r.total}${crit}${dmg}`;
}
