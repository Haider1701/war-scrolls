import { RULES } from "./rulesData";

/** One thing the rules lookup can show: a rule, a condition, a spell or an item. */
export type LookupKind = "rule" | "condition" | "spell" | "item";
export type LookupEntry = {
  id: string;
  kind: LookupKind;
  title: string;
  sub?: string;
  text: string;
};

export function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ruleEntries(conditions: Record<string, string>): LookupEntry[] {
  return [
    ...RULES.map((r) => ({
      id: `rule-${r.id}`,
      kind: "rule" as const,
      title: r.title,
      sub: r.group,
      text: r.text + (r.tags?.length ? ` (${r.tags.join(", ")})` : ""),
    })),
    ...Object.entries(conditions).map(([name, text]) => ({
      id: `cond-${name.toLowerCase()}`,
      kind: "condition" as const,
      title: name,
      sub: "Condition",
      text,
    })),
  ];
}

/**
 * Rank entries for a query: a title that starts with it first, then a title
 * that contains every word, then text that contains every word.
 */
export function searchLookup(
  entries: LookupEntry[],
  query: string,
  kind: LookupKind | "all" = "all",
  limit = 40,
): LookupEntry[] {
  const q = normalizeQuery(query);
  const pool = kind === "all" ? entries : entries.filter((e) => e.kind === kind);
  if (!q) return kind === "all" ? [] : pool.slice(0, limit);
  const words = q.split(" ");
  const scored: { e: LookupEntry; s: number }[] = [];
  for (const e of pool) {
    const t = normalizeQuery(e.title);
    const body = normalizeQuery(`${e.sub ?? ""} ${e.text}`);
    let s = 0;
    if (t === q) s = 100;
    else if (t.startsWith(q)) s = 80;
    else if (words.every((w) => t.includes(w))) s = 60;
    else if (words.every((w) => t.includes(w) || body.includes(w)))
      s = 20 + words.filter((w) => t.includes(w)).length * 5;
    if (s > 0) scored.push({ e, s: s + (e.kind === "rule" || e.kind === "condition" ? 2 : 0) });
  }
  scored.sort((a, b) => b.s - a.s || a.e.title.localeCompare(b.e.title));
  return scored.slice(0, limit).map((x) => x.e);
}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Open5e weapon, armor and magic item rows into lookup entries. Unknown fields are skipped. */
export function itemEntry(raw: Raw, source: "weapon" | "armor" | "magic"): LookupEntry | null {
  const name = str(raw.name).trim();
  if (!name) return null;
  const slug = str(raw.slug) || normalizeQuery(name).replace(/ /g, "-");
  if (source === "weapon") {
    const props = Array.isArray(raw.properties)
      ? (raw.properties as unknown[]).map(str).filter(Boolean).join(", ")
      : "";
    const dmg = [str(raw.damage_dice), str(raw.damage_type)].filter(Boolean).join(" ");
    return {
      id: `item-w-${slug}`,
      kind: "item",
      title: name,
      sub: str(raw.category) || "Weapon",
      text: [
        dmg && `Damage ${dmg}.`,
        props && `Properties: ${props}.`,
        str(raw.cost) && `Cost ${str(raw.cost)}.`,
        str(raw.weight) && `Weight ${str(raw.weight)}.`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  if (source === "armor") {
    return {
      id: `item-a-${slug}`,
      kind: "item",
      title: name,
      sub: str(raw.category) || "Armor",
      text: [
        str(raw.ac_string) && `AC ${str(raw.ac_string)}.`,
        str(raw.strength_requirement) && `Needs Strength ${str(raw.strength_requirement)}.`,
        raw.stealth_disadvantage === true ? "Disadvantage on Stealth." : "",
        str(raw.cost) && `Cost ${str(raw.cost)}.`,
        str(raw.weight) && `Weight ${str(raw.weight)}.`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  const sub = [str(raw.type), str(raw.rarity), raw.requires_attunement ? "attunement" : ""]
    .filter(Boolean)
    .join(" · ");
  return {
    id: `item-m-${slug}`,
    kind: "item",
    title: name,
    sub: sub || "Magic item",
    text: str(raw.desc).slice(0, 1500),
  };
}

let itemCache: LookupEntry[] | null = null;
let itemLoading: Promise<LookupEntry[]> | null = null;

/** SRD weapons, armor and magic items from Open5e, cached for the visit. */
export async function loadItems(fetcher: typeof fetch = fetch): Promise<LookupEntry[]> {
  if (itemCache) return itemCache;
  if (itemLoading) return itemLoading;
  itemLoading = (async () => {
    const sources: [string, "weapon" | "armor" | "magic"][] = [
      ["https://api.open5e.com/v1/weapons/?limit=200", "weapon"],
      ["https://api.open5e.com/v1/armor/?limit=100", "armor"],
      ["https://api.open5e.com/v1/magicitems/?limit=500&document__slug=wotc-srd", "magic"],
    ];
    const out: LookupEntry[] = [];
    await Promise.all(
      sources.map(async ([first, kind]) => {
        let url: string | null = first;
        let pages = 0;
        while (url && pages < 5) {
          pages++;
          const r: Response = await fetcher(url);
          if (!r.ok) break;
          const j = (await r.json()) as { results?: Raw[]; next?: string | null };
          for (const raw of j.results ?? []) {
            const e = itemEntry(raw, kind);
            if (e) out.push(e);
          }
          url =
            typeof j.next === "string" && j.next.startsWith("https://api.open5e.com/")
              ? j.next
              : null;
        }
      }),
    );
    const seen = new Set<string>();
    itemCache = out.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
    itemLoading = null;
    return itemCache;
  })().catch((err) => {
    itemLoading = null;
    throw err;
  });
  return itemLoading;
}
