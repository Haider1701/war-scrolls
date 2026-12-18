/**
 * Names that tell people apart. A character's name is shown alone, unless
 * another character in the same list has that name; then the player's name
 * is added in brackets: "Sir Johnathen (p1)".
 */
export type NamedEntry = { key: string; name: string; player?: string | null };

const norm = (s: string) => s.trim().toLowerCase();

export function distinctNames(entries: NamedEntry[]): Record<string, string> {
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(norm(e.name), (counts.get(norm(e.name)) ?? 0) + 1);
  const out: Record<string, string> = {};
  for (const e of entries) {
    const player = e.player?.trim();
    const clash = (counts.get(norm(e.name)) ?? 0) > 1;
    out[e.key] = clash && player ? `${e.name.trim()} (${player})` : e.name;
  }
  return out;
}
