import { useEffect, useMemo, useState } from "react";
import { CONDITIONS } from "@/components/party/PartyDashboard";
import { loadSpells } from "@/lib/spellSearch";
import {
  loadItems,
  ruleEntries,
  searchLookup,
  type LookupEntry,
  type LookupKind,
} from "@/lib/rulesSearch";
import { BookOpenIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const KINDS: { id: LookupKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "rule", label: "Rules" },
  { id: "condition", label: "Conditions" },
  { id: "spell", label: "Spells" },
  { id: "item", label: "Items" },
];
const BADGE: Record<LookupKind, string> = {
  rule: "Rule",
  condition: "Condition",
  spell: "Spell",
  item: "Item",
};

function levelText(n: number) {
  return n === 0 ? "Cantrip" : `Level ${n}`;
}

/** Quick search of the rules, conditions, SRD spells and SRD items. */
export function RulesLookup({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState<LookupKind | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [spells, setSpells] = useState<LookupEntry[] | null>(null);
  const [items, setItems] = useState<LookupEntry[] | null>(null);
  const [failed, setFailed] = useState<{ spell?: boolean; item?: boolean }>({});
  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const base = useMemo(() => ruleEntries(CONDITIONS), []);
  const wantsOnline = query.trim().length >= 2 || kind === "spell" || kind === "item";

  useEffect(() => {
    if (!wantsOnline) return;
    let alive = true;
    if (spells === null && (kind === "all" || kind === "spell")) {
      loadSpells()
        .then((list) => {
          if (alive)
            setSpells(
              list.map((s) => ({
                id: `spell-${s.slug}`,
                kind: "spell" as const,
                title: s.name,
                sub: `${levelText(s.level_int)} ${s.school}`.trim(),
                text: [
                  `${s.casting_time} · ${s.range} · ${s.components}${s.material ? ` (${s.material})` : ""} · ${s.duration}.`,
                  s.desc,
                  s.higher_level ? `At higher levels: ${s.higher_level}` : "",
                ]
                  .filter(Boolean)
                  .join("\n\n"),
              })),
            );
        })
        .catch(() => {
          if (alive) {
            setSpells([]);
            setFailed((f) => ({ ...f, spell: true }));
          }
        });
    }
    if (items === null && (kind === "all" || kind === "item")) {
      loadItems()
        .then((list) => {
          if (alive) setItems(list);
        })
        .catch(() => {
          if (alive) {
            setItems([]);
            setFailed((f) => ({ ...f, item: true }));
          }
        });
    }
    return () => {
      alive = false;
    };
  }, [wantsOnline, kind, spells, items]);

  const all = useMemo(() => [...base, ...(spells ?? []), ...(items ?? [])], [base, spells, items]);
  const hits = useMemo(() => searchLookup(all, query, kind), [all, query, kind]);
  const loading =
    wantsOnline &&
    ((kind !== "item" && kind !== "rule" && kind !== "condition" && spells === null) ||
      ((kind === "all" || kind === "item") && items === null));

  return (
    <section className="space-y-3 j-fade" aria-label="Rules lookup">
      <h2 className="j-h text-2xl"><BookOpenIcon aria-hidden="true" className="j-ico" /> Rules Lookup</h2>
      <input
        className="j-input w-full j-tap"
        type="search"
        autoFocus
        placeholder="Search rules, conditions, spells, items… e.g. grapple, prone, fireball, longsword"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(null);
        }}
        aria-label="Search the rules"
      />
      <div className="flex gap-1 flex-wrap" role="tablist" aria-label="What to search">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            aria-selected={kind === k.id}
            onClick={() => {
              setKind(k.id);
              setOpen(null);
            }}
            className={`j-btn !py-1 text-xs ${kind === k.id ? "" : "j-btn-ghost"}`}
          >
            <GlyphLabel text={k.label} />
          </button>
        ))}
      </div>
      {loading && (
        <p className="text-xs italic text-[var(--color-muted)]">Fetching spells and items…</p>
      )}
      {(failed.spell || failed.item) && (
        <p className="text-xs text-[var(--color-muted)]">
          Couldn't reach the online{" "}
          {failed.spell && failed.item ? "spell and item" : failed.spell ? "spell" : "item"} list.
          Rules and conditions still work offline.
        </p>
      )}
      {!query.trim() && kind === "all" ? (
        <div className="j-card text-sm text-[var(--color-muted)] space-y-1">
          <p>
            Type a word to search. Rules and conditions work offline; spells and items come from the
            free SRD list online.
          </p>
          <p>
            Try:{" "}
            <button className="underline" onClick={() => setQuery("opportunity")}>
              opportunity
            </button>
            ,{" "}
            <button className="underline" onClick={() => setQuery("cover")}>
              cover
            </button>
            ,{" "}
            <button className="underline" onClick={() => setQuery("death")}>
              death saves
            </button>
            ,{" "}
            <button className="underline" onClick={() => setQuery("exhaustion")}>
              exhaustion
            </button>
            .
          </p>
        </div>
      ) : hits.length === 0 && !loading ? (
        <div className="j-card text-center text-sm italic text-[var(--color-muted)] py-6">
          Nothing found for "{query}". Try a shorter word.
        </div>
      ) : (
        <ul className="space-y-2">
          {hits.map((h) => {
            const isOpen = open === h.id || hits.length === 1;
            return (
              <li key={h.id} className="j-card !p-0">
                <button
                  type="button"
                  className="w-full text-left px-3 py-2 flex items-center gap-2"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : h.id)}
                >
                  <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] w-24 shrink-0">
                    {BADGE[h.kind]}
                  </span>
                  <span className="flex-1 min-w-0">
                    <b className="j-glow-text">{h.title}</b>
                    {h.sub && <span className="text-xs text-[var(--color-muted)]"> · {h.sub}</span>}
                  </span>
                  <span aria-hidden>{isOpen ? <ChevronUpIcon aria-hidden="true" className="j-ico" /> : <ChevronDownIcon aria-hidden="true" className="j-ico" />}</span>
                </button>
                {isOpen ? (
                  <div className="px-3 pb-3 text-sm whitespace-pre-line">
                    {h.text || "No description."}
                  </div>
                ) : (
                  <div className="px-3 pb-2 text-xs text-[var(--color-muted)] line-clamp-1">
                    {h.text}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[10px] text-[var(--color-muted)]">
        Spells and items: System Reference Document 5.1, CC-BY-4.0, via Open5e.
      </p>
    </section>
  );
}
