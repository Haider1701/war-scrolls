import type { Spell } from "./types";

/**
 * One short line for a closed spell card: casting time, range and duration, in
 * that order, leaving out the ones the player hasn't filled in.
 * "1 action · 60 feet · Instantaneous"
 */
export function spellSummary(s: Pick<Spell, "casting_time" | "range" | "duration">): string {
  return [s.casting_time, s.range, s.duration]
    .map((v) => (v ?? "").trim())
    .filter(Boolean)
    .join(" · ");
}

/** Opens or closes one spell card, leaving the others as they are. */
export function toggleOpen(open: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(open);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
