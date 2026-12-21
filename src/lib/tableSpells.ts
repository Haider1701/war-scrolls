import type { Spell, SpellMeta } from "@/lib/types";

/** One level's worth of spells for the Table Mode spells panel. */
export type SpellGroup = { level: number; spells: Spell[] };

/** Group named spells by level (cantrips first), names A to Z inside each level. */
export function groupSpellsForTable(spells: Spell[], query = ""): SpellGroup[] {
  const q = query.trim().toLowerCase();
  const byLevel = new Map<number, Spell[]>();
  for (const s of spells) {
    const name = (s.name ?? "").trim();
    if (!name) continue;
    if (q && !name.toLowerCase().includes(q) && !(s.school ?? "").toLowerCase().includes(q))
      continue;
    const lvl = Math.max(0, Math.min(9, Number(s.spell_level) || 0));
    byLevel.set(lvl, [...(byLevel.get(lvl) ?? []), s]);
  }
  return [...byLevel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, list]) => ({
      level,
      spells: [...list].sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

/** True when the spell's duration says it needs concentration. */
export function needsConcentration(duration: string | null | undefined): boolean {
  return /concentration/i.test(duration ?? "");
}

/** Slots still free at one level. */
export function slotsLeft(
  meta: Pick<SpellMeta, "slot_counts" | "slots_used"> | null,
  level: number,
): number {
  if (!meta || level <= 0) return 0;
  const max = Math.max(0, Math.floor(meta.slot_counts?.[String(level)] ?? 0));
  const used = Math.max(0, Math.floor(meta.slots_used?.[String(level)] ?? 0));
  return Math.max(0, max - Math.min(max, used));
}

/**
 * Casting a levelled spell uses one slot of its own level. Returns the new
 * slots_used map, or null when that level has no free slot (the player can
 * still tap a higher slot by hand to upcast).
 */
export function slotsAfterCast(
  meta: Pick<SpellMeta, "slot_counts" | "slots_used">,
  level: number,
): Record<string, number> | null {
  if (level <= 0 || slotsLeft(meta, level) <= 0) return null;
  const key = String(level);
  return { ...meta.slots_used, [key]: Math.max(0, Math.floor(meta.slots_used?.[key] ?? 0)) + 1 };
}

/** Short line for a spell row: casting time, range and duration. */
export function spellQuickFacts(s: Pick<Spell, "casting_time" | "range" | "duration">): string {
  return [s.casting_time, s.range, s.duration]
    .map((x) => (x ?? "").trim())
    .filter(Boolean)
    .join(" · ");
}
