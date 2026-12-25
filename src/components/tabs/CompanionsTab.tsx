import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { clampHp, COMPANION_PRESETS, KIND_LABEL, type CompanionKind } from "@/lib/companions";
import { BackpackIcon, PawPrintIcon, PlusIcon, SwordsIcon, Trash2Icon, XIcon } from "lucide-react";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Companion = { id: string; character_id: string; kind: CompanionKind; name: string; creature: string | null; emoji: string | null; ac: number; hp: number; hp_max: number; speed: string | null; carry_lb: number | null; attack: string | null; notes: string | null; is_active: boolean };

/** Mounts, pets, familiars and hirelings, each with their own HP to track. */
export function CompanionsTab({ characterId, readOnly }: { characterId: string; readOnly?: boolean }) {
  const [rows, setRows] = useState<Companion[]>([]);
  const [notReady, setNotReady] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    const { data, error: e } = await db.from("character_companions").select("*").eq("character_id", characterId).order("sort_order").order("created_at");
    if (isNotSetUp(e)) { setNotReady(true); return; }
    if (e) { setError(friendlyError(e, "load your companions")); return; }
    setNotReady(false); setRows((data ?? []) as Companion[]);
  }, [characterId]);
  useEffect(() => { void load(); }, [load]);

  async function patch(c: Companion, change: Partial<Companion>) {
    setRows((list) => list.map((x) => (x.id === c.id ? { ...x, ...change } : x)));
    const { error: e } = await db.from("character_companions").update({ ...change, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (e) { setError(friendlyError(e, "save that")); void load(); }
  }
  async function remove(c: Companion) {
    if (!window.confirm(`Let ${c.name} go? This removes them from your sheet.`)) return;
    const { error: e } = await db.from("character_companions").delete().eq("id", c.id);
    if (e) setError(friendlyError(e, "remove that")); else void load();
  }

  if (notReady) return <section className="space-y-3"><h3 className="j-h text-xl"><PawPrintIcon aria-hidden="true" className="j-ico" /> Companions</h3><div className="j-card text-sm text-[var(--color-muted)]">{NOT_SET_UP}</div></section>;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl"><PawPrintIcon aria-hidden="true" className="j-ico" /> Companions & Mounts</h3><p className="text-xs text-[var(--color-muted)]">Your horse, familiar, pet or hireling, with their own hit points. Your DM sees them when you share your sheet.</p></div>
      {!readOnly && <button className="j-btn" onClick={() => setAdding(true)}><PlusIcon aria-hidden="true" className="j-ico" /> Add</button>}
    </div>
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {rows.length === 0 ? <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">No companions yet. Add a horse, a familiar or a loyal hound.</div> :
      <div className="grid gap-3 sm:grid-cols-2">{rows.map((c) => <article key={c.id} className={`j-card space-y-2 ${c.is_active ? "" : "opacity-60"}`}>
        <div className="flex items-start gap-2">
          <div className="text-3xl leading-none" aria-hidden>{c.emoji || <PawPrintIcon aria-hidden="true" className="j-ico" />}</div>
          <div className="flex-1 min-w-0"><div className="j-h text-lg break-words">{c.name}</div><div className="text-xs text-[var(--color-muted)]">{KIND_LABEL[c.kind]}{c.creature ? ` · ${c.creature}` : ""}{c.is_active ? "" : " · resting at camp"}</div></div>
          {!readOnly && <button className="j-btn j-btn-ghost !py-1 !px-2 j-icon-btn" onClick={() => void remove(c)} aria-label={`Remove ${c.name}`}><Trash2Icon aria-hidden="true" className="j-ico" /></button>}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="j-card !py-1"><div className="j-h text-lg">{c.ac}</div>AC</div>
          <div className="j-card !py-1"><div className={`j-h text-lg ${c.hp === 0 ? "text-[var(--color-blood)]" : ""}`}>{c.hp}/{c.hp_max}</div>HP</div>
          <div className="j-card !py-1"><div className="j-h text-sm">{c.speed || "—"}</div>Speed</div>
        </div>
        {!readOnly && <div className="flex flex-wrap gap-1">
          {[-5, -1].map((d) => <button key={d} className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={() => void patch(c, { hp: clampHp(c.hp + d, c.hp_max) })}>{d} HP</button>)}
          {[1, 5].map((d) => <button key={d} className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={() => void patch(c, { hp: clampHp(c.hp + d, c.hp_max) })}>+{d} HP</button>)}
          <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={() => void patch(c, { hp: c.hp_max })}>Full</button>
          <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs ml-auto" onClick={() => void patch(c, { is_active: !c.is_active })}>{c.is_active ? "Leave at camp" : "Bring along"}</button>
        </div>}
        {(c.attack || c.carry_lb) && <div className="text-xs">{c.attack && <div><SwordsIcon aria-hidden="true" className="j-ico" /> {c.attack}</div>}{c.carry_lb ? <div><BackpackIcon aria-hidden="true" className="j-ico" /> Carries up to {c.carry_lb} lb</div> : null}</div>}
        {readOnly ? (c.notes && <p className="text-sm whitespace-pre-wrap">{c.notes}</p>) :
          <textarea aria-label="Notes: tricks, personality, saddlebags" className="j-textarea text-sm" rows={2} maxLength={2000} defaultValue={c.notes ?? ""} placeholder="Notes: tricks, personality, saddlebags…" onBlur={(e) => { if (e.target.value !== (c.notes ?? "")) void patch(c, { notes: e.target.value.slice(0, 2000) || null }); }} />}
      </article>)}</div>}
    {adding && <AddCompanion characterId={characterId} count={rows.length} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); void load(); }} />}
  </section>;
}

function AddCompanion({ characterId, count, onClose, onAdded }: { characterId: string; count: number; onClose: () => void; onAdded: () => void }) {
  const [preset, setPreset] = useState(0);
  const p = COMPANION_PRESETS[preset];
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CompanionKind>(p.kind);
  const [custom, setCustom] = useState(false);
  const [ac, setAc] = useState(String(p.ac));
  const [hp, setHp] = useState(String(p.hp));
  const [speed, setSpeed] = useState(p.speed);
  const [creature, setCreature] = useState(p.creature);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function pick(i: number) {
    const q = COMPANION_PRESETS[i];
    setPreset(i); setKind(q.kind); setAc(String(q.ac)); setHp(String(q.hp)); setSpeed(q.speed); setCreature(q.creature); setCustom(false);
  }
  async function save() {
    if (!name.trim()) return;
    setBusy(true); setError("");
    const max = Math.max(1, Math.min(2000, Math.trunc(Number(hp) || 1)));
    const { error: e } = await db.from("character_companions").insert({
      character_id: characterId, kind, name: name.trim().slice(0, 80), creature: creature.trim().slice(0, 80) || null,
      emoji: custom ? "🐾" : p.emoji, ac: Math.max(0, Math.min(40, Math.trunc(Number(ac) || 10))), hp: max, hp_max: max,
      speed: speed.trim().slice(0, 60) || null, carry_lb: custom ? null : p.carry_lb ?? null, attack: custom ? null : p.attack ?? null, sort_order: count,
    });
    setBusy(false);
    if (e) setError(friendlyError(e, "add that companion")); else onAdded();
  }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Add a companion">
    <div className="j-page w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">Add a companion</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <label className="block text-xs text-[var(--color-muted)]">Creature<select className="j-input mt-1" value={custom ? "custom" : String(preset)} onChange={(e) => (e.target.value === "custom" ? setCustom(true) : pick(Number(e.target.value)))}>
        {COMPANION_PRESETS.map((q, i) => <option key={q.creature} value={i}>{stripEmoji(q.emoji)} {q.creature} ({KIND_LABEL[q.kind]})</option>)}
        <option value="custom">Something else…</option>
      </select></label>
      <label className="block text-xs text-[var(--color-muted)]">Name<input className="j-input mt-1" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Clover" autoFocus /></label>
      {custom && <label className="block text-xs text-[var(--color-muted)]">What it is<input className="j-input mt-1" value={creature} maxLength={80} onChange={(e) => setCreature(e.target.value)} /></label>}
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-[var(--color-muted)]">Kind<select className="j-input mt-1" value={kind} onChange={(e) => setKind(e.target.value as CompanionKind)}>{(Object.keys(KIND_LABEL) as CompanionKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
        <label className="text-xs text-[var(--color-muted)]">AC<input inputMode="numeric" className="j-input mt-1" value={ac} onChange={(e) => setAc(e.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
        <label className="text-xs text-[var(--color-muted)]">Max HP<input inputMode="numeric" className="j-input mt-1" value={hp} onChange={(e) => setHp(e.target.value.replace(/\D/g, "").slice(0, 4))} /></label>
      </div>
      <label className="block text-xs text-[var(--color-muted)]">Speed<input className="j-input mt-1" value={speed} maxLength={60} onChange={(e) => setSpeed(e.target.value)} /></label>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? "Adding…" : "Add"}</button></div>
    </div>
  </div>;
}
