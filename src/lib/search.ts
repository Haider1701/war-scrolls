/** Small client-side search over a character's journal and campaign pages. */

export type SearchKind =
  | "character"
  | "page"
  | "spell"
  | "npc"
  | "session"
  | "note"
  | "item"
  | "quest"
  | "lore"
  | "handout";

export type SearchRecord = {
  id: string;
  kind: SearchKind;
  title: string;
  body?: string | null;
  /** Journal tab or DM view to open when picked. */
  target: string;
};

export type SearchHit = SearchRecord & { score: number; snippet: string | null };

export const KIND_LABELS: Record<SearchKind, string> = {
  character: "Character",
  page: "Page",
  spell: "Spell",
  npc: "NPC",
  session: "Session",
  note: "Note",
  item: "Gear",
  quest: "Quest",
  lore: "Lore",
  handout: "Handout",
};

/** Lowercase and drop accents, so "Élan" matches "elan". */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function tokenize(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean);
}

/** A short piece of `text` around the first place `token` appears. */
export function makeSnippet(text: string, token: string, radius = 48): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = normalize(flat).indexOf(token);
  if (at === -1) return null;
  const start = Math.max(0, at - radius);
  const end = Math.min(flat.length, at + token.length + radius);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

function titleScore(title: string, token: string): number {
  // A whole word beats the start of a longer word: "fire" finds Fire Bolt before Fireball.
  const whole = title.split(/[^a-z0-9]+/).includes(token) ? 5 : 0;
  if (title.startsWith(token)) return 30 + whole;
  if (title.split(/[^a-z0-9]+/).some((w) => w.startsWith(token))) return 20;
  if (title.includes(token)) return 10;
  return 0;
}

/**
 * Every word of the query has to appear in the title or the text.
 * Title matches rank above text matches; shorter titles win ties.
 */
export function searchRecords(query: string, records: SearchRecord[], limit = 30): SearchHit[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const hits: SearchHit[] = [];
  for (const r of records) {
    const title = normalize(r.title || "");
    const body = normalize(r.body || "");
    let score = 0;
    let bodyToken: string | null = null;
    let ok = true;
    for (const t of tokens) {
      const ts = titleScore(title, t);
      if (ts) {
        score += ts;
        continue;
      }
      if (body.includes(t)) {
        score += 2;
        bodyToken ??= t;
        continue;
      }
      ok = false;
      break;
    }
    if (!ok) continue;
    const snippet = bodyToken && r.body ? makeSnippet(r.body, bodyToken) : null;
    hits.push({ ...r, score, snippet });
  }
  hits.sort(
    (a, b) =>
      b.score - a.score || a.title.length - b.title.length || a.title.localeCompare(b.title),
  );
  return hits.slice(0, limit);
}

/** Opens search on Ctrl+K or Cmd+K. */
export function isSearchShortcut(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">,
): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k";
}
