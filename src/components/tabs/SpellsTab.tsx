import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type { Spell, SpellMeta } from "@/lib/types";
import { abilityMod, profBonusForLevel, totalLevel } from "@/lib/types";
import { loadSpells, searchSpells, type ApiSpell } from "@/lib/spellSearch";
import { SpellCardModal } from "@/components/SpellCardModal";
import { HelpTip } from "@/components/HelpTip";
import type { HelpKey } from "@/lib/fieldHelp";
import { ChevronDownIcon, LayersIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { spellSummary, toggleOpen } from "@/lib/spellCards";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

const ABILITY_KEYS: Record<string, string> = {
  INT: "intelligence", WIS: "wisdom", CHA: "charisma",
  STR: "strength", DEX: "dexterity", CON: "constitution",
};
function abilityKeyFor(label: string): string | null {
  if (!label) return null;
  const up = label.trim().slice(0, 3).toUpperCase();
  return ABILITY_KEYS[up] ?? null;
}

const SCHOOLS = ["Abjuration","Conjuration","Divination","Enchantment","Evocation","Illusion","Necromancy","Transmutation"];

export function SpellsTab({ characterId, readOnly }: { characterId: string; readOnly: boolean }) {
  const [meta, setMeta] = useState<SpellMeta | null>(null);
  const [spells, setSpells] = useState<Spell[]>([]);
  const [adding, setAdding] = useState<number | null>(null);
  const [abilities, setAbilities] = useState<any>(null);
  const [profBonus, setProfBonus] = useState<number>(2);
  const [cardsOpen, setCardsOpen] = useState(false);
  // Spells show as short cards; these are the ones opened with a tap.
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    (async () => {
      const [m, s, a, c] = await Promise.all([
        db.from("spell_meta").select("*").eq("character_id", characterId).maybeSingle(),
        db.from("spells").select("*").eq("character_id", characterId).order("spell_level"),
        db.from("ability_scores").select("*").eq("character_id", characterId).maybeSingle(),
        db.from("characters").select("class_level,class_level_2,proficiency_bonus").eq("id", characterId).maybeSingle(),
      ]);
      setMeta(m.data);
      setSpells(s.data ?? []);
      setAbilities(a.data ?? null);
      const lvl = totalLevel(c.data ?? { class_level: "", class_level_2: "" });
      setProfBonus(lvl > 0 ? profBonusForLevel(lvl) : (c.data?.proficiency_bonus ?? 2));
    })();
  }, [characterId]);

  // Derived spell DC / Atk bonus
  const abilityKey = abilityKeyFor(meta?.spellcasting_ability ?? "");
  const abilityScore = abilityKey && abilities ? abilities[abilityKey] ?? 10 : 10;
  const abilityModNum = abilityMod(abilityScore);
  const derivedDC = 8 + profBonus + abilityModNum;
  const derivedAtk = profBonus + abilityModNum;

  // Keep the saved DC / attack bonus in step with the ability and proficiency, but only
  // while they hold the worked-out numbers (or a starting default). A number the player
  // set for an item bonus or a feature stays. Never in a read-only view.
  const prevDerived = useRef<{ dc: number; atk: number } | null>(null);
  useEffect(() => {
    if (!meta || !abilityKey || readOnly || !abilities) return;
    const prev = prevDerived.current;
    const dcAuto = [13, 8].includes(meta.spell_save_dc) || meta.spell_save_dc === prev?.dc;
    const atkAuto = [5, 0].includes(meta.spell_attack_bonus) || meta.spell_attack_bonus === prev?.atk;
    prevDerived.current = { dc: derivedDC, atk: derivedAtk };
    const patch: Partial<SpellMeta> = {};
    if (dcAuto && meta.spell_save_dc !== derivedDC) patch.spell_save_dc = derivedDC;
    if (atkAuto && meta.spell_attack_bonus !== derivedAtk) patch.spell_attack_bonus = derivedAtk;
    if (Object.keys(patch).length) {
      setMeta({ ...meta, ...patch });
      void db.from("spell_meta").update(patch).eq("character_id", characterId).then(({ error }: { error: unknown }) => {
        if (error) console.warn("Couldn't save the worked-out spell numbers", error);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derivedDC, derivedAtk, abilityKey, readOnly, abilities]);

  async function updateMeta(patch: Partial<SpellMeta>) {
    if (!meta) return;
    const next = { ...meta, ...patch };
    setMeta(next);
    await db.from("spell_meta").update(patch).eq("character_id", characterId);
  }

  async function toggleSlot(level: number, idx: number) {
    if (!meta || readOnly) return;
    const used = { ...meta.slots_used };
    const cur = used[String(level)] ?? 0;
    used[String(level)] = idx < cur ? idx : idx + 1;
    if (used[String(level)] > (meta.slot_counts[String(level)] ?? 0)) used[String(level)] = 0;
    updateMeta({ slots_used: used });
  }

  async function addSpell(level: number) {
    const { data } = await db.from("spells").insert({
      character_id: characterId, spell_level: level, name: "New Spell",
    }).select().single();
    if (data) {
      setSpells([...spells, data]);
      setAdding(null);
      // A new spell opens straight away so its details can be filled in.
      setOpenIds((cur) => new Set(cur).add(data.id));
    }
  }
  async function updateSpell(s: Spell, patch: Partial<Spell>) {
    setSpells(spells.map((x) => x.id === s.id ? { ...x, ...patch } : x));
    await db.from("spells").update(patch).eq("id", s.id);
  }
  async function removeSpell(id: string) {
    setSpells(spells.filter((s) => s.id !== id));
    await db.from("spells").delete().eq("id", id);
  }

  if (!meta) return <div className="text-[var(--color-muted)] italic p-6">Kindling…</div>;

  const grouped: Record<number, Spell[]> = {};
  spells.forEach((s) => { (grouped[s.spell_level] ||= []).push(s); });
  const levels = Array.from(new Set([0, ...Object.keys(grouped).map(Number)])).sort((a,b) => a-b);

  return (
    <div className="j-fade space-y-6">
      <div className="flex justify-end">
        <button className="j-btn" onClick={() => setCardsOpen(true)}><LayersIcon aria-hidden="true" className="j-ico" /> Print Spell Cards</button>
      </div>
      {cardsOpen && <SpellCardModal characterId={characterId} spells={spells} onClose={() => setCardsOpen(false)} />}
      <div className="j-card grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetaField label="Ability" help="spell_ability" value={meta.spellcasting_ability} readOnly={readOnly}
          onChange={(v) => updateMeta({ spellcasting_ability: v })} />
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5">Save DC <HelpTip k="spell_dc" /></div>
          <div className="j-h text-2xl">{abilityKey ? derivedDC : "—"}</div>
          <div className="text-[10px] italic text-[var(--color-muted)]">8 + prof + mod</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5">Atk Bonus <HelpTip k="spell_attack" /></div>
          <div className="j-h text-2xl">{abilityKey ? (derivedAtk >= 0 ? `+${derivedAtk}` : derivedAtk) : "—"}</div>
          <div className="text-[10px] italic text-[var(--color-muted)]">prof + mod</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5">Slot Setup <HelpTip k="spell_slots" /></div>
          <div className="text-xs text-[var(--color-muted)]">Edit max in tracker below</div>
        </div>
      </div>

      {levels.map((lvl) => {
        const max = meta.slot_counts[String(lvl)] ?? 0;
        const used = meta.slots_used[String(lvl)] ?? 0;
        return (
          <div key={lvl}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="j-h flex items-center gap-2" style={{ fontSize: "1.05rem" }}>
                {lvl === 0 ? "✦ Cantrips" : `✦ Level ${lvl}`}
                <HelpTip k={lvl === 0 ? "cantrip" : "spell_slots"} />
              </h3>
              <div className="flex items-center gap-3">
                {lvl > 0 && (
                  <>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[var(--color-muted)]">Slots</span>
                      {!readOnly && (
                        <input aria-label={`Level ${lvl} spell slots`} type="number" className="j-num !w-12" value={max}
                          onChange={(e) => updateMeta({ slot_counts: { ...meta.slot_counts, [String(lvl)]: parseInt(e.target.value) || 0 } })} />
                      )}
                    </div>
                    <div className="flex gap-1">
                      {Array.from({ length: max }, (_, i) => (
                        <div key={i} className={`j-slot ${i < used ? "used" : ""}`} onClick={() => toggleSlot(lvl, i)} />
                      ))}
                    </div>
                  </>
                )}
                {!readOnly && <button className="j-btn" onClick={() => addSpell(lvl)}><PlusIcon aria-hidden="true" className="j-ico" /> Spell</button>}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3 items-start">
              {(grouped[lvl] ?? []).map((s) => (
                <SpellEntry
                  key={s.id}
                  spell={s}
                  readOnly={readOnly}
                  open={openIds.has(s.id)}
                  onToggle={() => setOpenIds((cur) => toggleOpen(cur, s.id))}
                  onChange={(patch) => updateSpell(s, patch)}
                  onRemove={() => removeSpell(s.id)}
                />
              ))}
              {(grouped[lvl] ?? []).length === 0 && (
                <div className="text-[var(--color-muted)] italic">No spells at this level</div>
              )}
            </div>
            {lvl < 9 && <div className="j-divider" />}
          </div>
        );
      })}
      {!readOnly && (
        <button className="j-btn" onClick={() => addSpell((levels[levels.length-1] ?? 0) + 1)}><PlusIcon aria-hidden="true" className="j-ico" /> Next Level</button>
      )}
    </div>
  );
}

/**
 * One spell as a short card: name, school and a line with casting time, range and
 * duration. Tapping it opens the full spell, or the edit form when the sheet can be changed.
 */
function SpellEntry({ spell: s, readOnly, open, onToggle, onChange, onRemove }: {
  spell: Spell;
  readOnly: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Spell>) => void;
  onRemove: () => void;
}) {
  const bodyId = `spell-body-${s.id}`;
  const summary = spellSummary(s);
  return (
    <div className={`j-card !p-0 overflow-hidden ${open ? "md:col-span-2" : ""}`}>
      <button
        type="button"
        className="j-tap w-full text-left flex items-start gap-2 px-4 py-3"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <span className="min-w-0 flex-1">
          <span className="block j-glow-text truncate" style={{ fontFamily: "var(--font-uncial)", fontSize: "1.05rem" }}>
            {s.name?.trim() || "Unnamed spell"}
          </span>
          {(s.school || summary) && (
            <span className="block text-xs text-[var(--color-muted)] truncate">
              {s.school && <em>{s.school}</em>}
              {s.school && summary && " · "}
              {summary}
            </span>
          )}
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={`j-ico shrink-0 mt-1 text-[var(--color-muted)] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div id={bodyId} className="px-4 pb-4 border-t border-[rgba(255,106,0,0.15)] pt-3">
          {readOnly ? (
            <>
              <div className="text-xs grid grid-cols-2 gap-x-3 gap-y-2 mb-3">
                <SpellFact label="Casting time" value={s.casting_time} />
                <SpellFact label="Range" value={s.range} />
                <SpellFact label="Components" value={s.components} />
                <SpellFact label="Duration" value={s.duration} />
              </div>
              {s.description && <div style={{ fontSize: "0.95rem", lineHeight: 1.6 }}>{s.description}</div>}
              {s.upcast_note && <div className="italic text-[var(--color-flame)] text-sm mt-2"><em>At higher levels:</em> {s.upcast_note}</div>}
            </>
          ) : (
            <div className="space-y-2">
              <SpellInput label="Spell name" value={s.name} onChange={(v) => onChange({ name: v })} big />
              <label className="block">
                <span className={SPELL_LABEL}>School</span>
                <select className="j-input w-full italic text-sm bg-[var(--color-coal)]" value={s.school} onChange={(e) => onChange({ school: e.target.value })}>
                  <option value="">(school)</option>
                  {SCHOOLS.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <SpellInput label="Casting time" placeholder="1 action" value={s.casting_time} onChange={(v) => onChange({ casting_time: v })} />
                <SpellInput label="Range" placeholder="60 feet" value={s.range} onChange={(v) => onChange({ range: v })} />
                <SpellInput label="Components" placeholder="V, S, M" value={s.components} onChange={(v) => onChange({ components: v })} />
                <SpellInput label="Duration" placeholder="Instantaneous" value={s.duration} onChange={(v) => onChange({ duration: v })} />
              </div>
              <label className="block">
                <span className={SPELL_LABEL}>Description</span>
                <textarea className="j-textarea w-full" rows={3} style={{ fontSize: "0.95rem" }}
                  value={s.description} onChange={(e) => onChange({ description: e.target.value })} />
              </label>
              <SpellInput label="At higher levels (optional)" value={s.upcast_note} onChange={(v) => onChange({ upcast_note: v })} italic />
              <div className="flex justify-end pt-1">
                <button type="button" className="j-btn j-btn-ghost !py-1 !px-2 text-xs text-[var(--color-blood)]" onClick={onRemove}>
                  <Trash2Icon aria-hidden="true" className="j-ico" /> Remove spell
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const SPELL_LABEL = "block text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-0.5";

function SpellInput({ label, value, onChange, placeholder, big, italic }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; big?: boolean; italic?: boolean;
}) {
  return (
    <label className="block min-w-0">
      <span className={SPELL_LABEL}>{label}</span>
      <input
        className={`j-input w-full ${big ? "j-glow-text" : ""} ${italic ? "italic" : ""}`}
        style={big ? { fontFamily: "var(--font-uncial)" } : undefined}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function SpellFact({ label, value }: { label: string; value: string }) {
  if (!value?.trim()) return null;
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">{label}</div>
      <div className="text-[var(--color-ink)]">{value}</div>
    </div>
  );
}

function MetaField({ label, value, onChange, readOnly, help }: { label: string; value: string; onChange: (v: string) => void; readOnly: boolean; help?: HelpKey }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5"><GlyphLabel text={label} />{help && <HelpTip k={help} />}</div>
      {readOnly ? <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)" }}>{value}</div> :
        <input aria-label={label} className="j-input" value={value} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}
function MetaNum({ label, value, onChange, readOnly }: { label: string; value: number; onChange: (v: number) => void; readOnly: boolean }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1"><GlyphLabel text={label} /></div>
      {readOnly ? <div className="j-h text-2xl">{value}</div> :
        <input aria-label={label} type="number" className="j-num text-lg" value={value} onChange={(e) => onChange(parseInt(e.target.value) || 0)} />}
    </div>
  );
}
