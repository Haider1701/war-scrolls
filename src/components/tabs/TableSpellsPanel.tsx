import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import type { Spell, SpellMeta } from "@/lib/types";
import { fmtMod } from "@/lib/types";
import { useDiceRoller } from "@/components/DiceRoller";
import { groupSpellsForTable, needsConcentration, slotsAfterCast, slotsLeft, spellQuickFacts } from "@/lib/tableSpells";
import { ChevronDownIcon, ChevronUpIcon, DicesIcon, SparkleIcon, SparklesIcon } from "lucide-react";

const db = supabase as any;
const OPEN_KEY = "ember.table.spellsOpen";

/**
 * Spells panel for Table Mode, so players can see and cast their spells
 * without going back to the Spells page. Reads the same spells and slots
 * the Spells page uses; only slots and concentration change from here.
 */
export function TableSpellsPanel({ characterId, meta, onMetaChange, concentration, onConcentrate, readOnly, onNotice, onError }: {
  characterId: string;
  meta: SpellMeta | null;
  onMetaChange: (m: SpellMeta) => void;
  concentration: string | null;
  onConcentrate: (spellName: string, message: string) => void;
  readOnly: boolean;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [spells, setSpells] = useState<Spell[] | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState<boolean>(() => {
    try { return localStorage.getItem(OPEN_KEY) !== "0"; } catch { return true; }
  });
  const openRoll = useDiceRoller();

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await db.from("spells").select("*").eq("character_id", characterId).order("spell_level");
      if (!alive) return;
      if (error) { setSpells([]); onError("Your spells didn't load. Check your connection and reopen Table Mode."); return; }
      setSpells(data ?? []);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterId]);

  const named = useMemo(() => (spells ?? []).filter((s) => (s.name ?? "").trim()), [spells]);
  const groups = useMemo(() => groupSpellsForTable(spells ?? [], query), [spells, query]);

  function togglePanel() {
    const next = !panelOpen;
    setPanelOpen(next);
    try { localStorage.setItem(OPEN_KEY, next ? "1" : "0"); } catch { /* private mode */ }
  }

  async function cast(s: Spell) {
    if (readOnly || !meta) return;
    const used = slotsAfterCast(meta, s.spell_level);
    if (!used) {
      onNotice(`No level ${s.spell_level} slots left. Tap a higher slot under Spell slots to cast it at a higher level.`);
      return;
    }
    const prev = meta;
    onMetaChange({ ...meta, slots_used: used });
    const conc = needsConcentration(s.duration);
    let msg = `Cast ${s.name} with a level ${s.spell_level} slot.`;
    if (conc) {
      msg += concentration && concentration !== s.name ? ` Concentrating on it now, so ${concentration} ends.` : " Concentrating on it now.";
      onConcentrate(s.name, msg);
    } else {
      onNotice(msg);
    }
    const { error } = await db.from("spell_meta").update({ slots_used: used }).eq("character_id", characterId);
    if (error) { onMetaChange(prev); onError("That spell slot didn't save. Try again."); }
  }

  function concentrate(s: Spell) {
    if (readOnly) return;
    const msg = concentration && concentration !== s.name
      ? `Concentrating on ${s.name}, so ${concentration} ends.`
      : `Concentrating on ${s.name}.`;
    onConcentrate(s.name, msg);
  }

  const hasSlots = !!meta && Object.values(meta.slot_counts ?? {}).some((n) => (n ?? 0) > 0);
  // A character with no spells and no slots (a fighter, say) doesn't need this panel.
  if (spells !== null && named.length === 0 && !hasSlots) return null;

  const showDc = !!meta?.spellcasting_ability?.trim() && (meta?.spell_save_dc ?? 0) > 0;

  return (
    <section className="j-card space-y-3" aria-label="Spells">
      <button type="button" className="w-full flex items-center justify-between j-tap" onClick={togglePanel} aria-expanded={panelOpen}>
        <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Spells</span>
        <span className="text-sm">{spells === null ? "Loading…" : `${named.length} known`} {panelOpen ? <ChevronUpIcon aria-hidden="true" className="j-ico" /> : <ChevronDownIcon aria-hidden="true" className="j-ico" />}</span>
      </button>

      {panelOpen && (
        <>
          {showDc && meta && (
            <div className="flex items-center gap-3 flex-wrap">
              <div className="text-sm"><span className="text-[var(--color-muted)]">Save DC</span> <b className="j-h text-xl">{meta.spell_save_dc}</b></div>
              <button type="button" className="j-tap j-btn-ghost" onClick={() => openRoll({ kind: "die", label: "Spell attack", sides: 20, modifier: meta.spell_attack_bonus })}>
                <DicesIcon aria-hidden="true" className="j-ico" /> Spell attack {fmtMod(meta.spell_attack_bonus)}
              </button>
            </div>
          )}

          {named.length > 8 && (
            <label className="block">
              <span className="sr-only">Find a spell</span>
              <input className="j-input w-full j-tap" placeholder="Find a spell" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          )}

          {spells !== null && named.length === 0 && (
            <p className="text-sm text-[var(--color-muted)] italic">No spells yet. Add them on the Spells page and they'll show up here.</p>
          )}
          {named.length > 0 && groups.length === 0 && (
            <p className="text-sm text-[var(--color-muted)] italic">No spell matches "{query}".</p>
          )}

          {groups.map((g) => (
            <div key={g.level} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="j-h text-base">{g.level === 0 ? "✦ Cantrips" : `✦ Level ${g.level}`}</span>
                {g.level > 0 && meta && (
                  <span className={slotsLeft(meta, g.level) ? "text-[var(--color-muted)]" : "text-[var(--color-blood)]"}>
                    {slotsLeft(meta, g.level)} slot{slotsLeft(meta, g.level) === 1 ? "" : "s"} left
                  </span>
                )}
              </div>
              <ul className="space-y-1">
                {g.spells.map((s) => {
                  const open = openId === s.id;
                  const conc = needsConcentration(s.duration);
                  const active = concentration === s.name;
                  const facts = spellQuickFacts(s);
                  return (
                    <li key={s.id} className={`rounded border ${active ? "border-[var(--color-ember)]" : "border-[rgba(255,106,0,0.25)]"}`}>
                      <button type="button" className="w-full text-left j-tap py-2" onClick={() => setOpenId(open ? null : s.id)} aria-expanded={open}>
                        <div className="flex items-center gap-2">
                          <span className="flex-1 j-glow-text" style={{ fontFamily: "var(--font-uncial)", fontSize: "1.05rem" }}>{s.name}</span>
                          {conc && <span className="text-[10px] uppercase tracking-widest rounded border border-[var(--color-ember)] px-1" title="Needs concentration">{active ? <><SparkleIcon aria-hidden="true" className="j-ico" /> On</> : "Conc."}</span>}
                          {s.is_homebrew && s.gm_denied && <span className="text-[10px] text-[var(--color-blood)]">DM said no</span>}
                          <span className="text-xs text-[var(--color-muted)]">{open ? <ChevronUpIcon aria-hidden="true" className="j-ico" /> : <ChevronDownIcon aria-hidden="true" className="j-ico" />}</span>
                        </div>
                        {(s.school || facts) && (
                          <div className="text-xs text-[var(--color-muted)]">{[s.school, facts].filter(Boolean).join(" · ")}</div>
                        )}
                      </button>
                      {open && (
                        <div className="px-2 pb-3 space-y-2">
                          {s.components && <div className="text-xs"><b className="text-[var(--color-flame)]">Components:</b> {s.components}</div>}
                          {s.description
                            ? <p className="text-sm whitespace-pre-line" style={{ lineHeight: 1.55 }}>{s.description}</p>
                            : <p className="text-sm italic text-[var(--color-muted)]">No description written for this spell.</p>}
                          {s.upcast_note && <p className="text-sm italic text-[var(--color-flame)]">At higher levels: {s.upcast_note}</p>}
                          {(s.spell_level > 0 || (conc && !active)) && (
                            <div className="flex gap-2 flex-wrap">
                              {s.spell_level > 0 && (
                                <button type="button" className="j-tap j-btn" disabled={readOnly || !meta} onClick={() => cast(s)}>
                                  <SparklesIcon aria-hidden="true" className="j-ico" /> Cast (level {s.spell_level} slot)
                                </button>
                              )}
                              {conc && !active && (
                                <button type="button" className="j-tap j-btn-ghost" disabled={readOnly} onClick={() => concentrate(s)}><SparkleIcon aria-hidden="true" className="j-ico" /> Concentrate</button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
