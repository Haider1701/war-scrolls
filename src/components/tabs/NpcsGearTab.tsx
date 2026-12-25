import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import type { Currency, Equipment, NPC, Session } from "@/lib/types";
import { MAX_ATTUNED, RARITIES, attunedCount, canAttune, carryingCapacity, loadLevel, totalWeight } from "@/lib/inventory";
import { RelationshipWeb, REL_TYPES, REL_COLOR, type RelType } from "../RelationshipWeb";
import { BackpackIcon, BugIcon, ChevronDownIcon, ChevronRightIcon, ClipboardIcon, CoinsIcon, PlusIcon, ScaleIcon, SparklesIcon, UsersIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;
const DISP: NPC["disposition"][] = ["ally","neutral","hostile","missing"];

type GroupMode = "all" | "by_session";

export function NpcsGearTab({ characterId, readOnly }: { characterId: string; readOnly: boolean }) {
  const [npcs, setNpcs] = useState<NPC[]>([]);
  const [gear, setGear] = useState<Equipment[]>([]);
  const [coin, setCoin] = useState<Currency | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [group, setGroup] = useState<GroupMode>("all");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [viewMode, setViewMode] = useState<"list" | "web">("list");
  const [rels, setRels] = useState<Record<string, RelType>>({});
  const [strength, setStrength] = useState(10);
  // weight / rarity / attunement columns come from migration 0009
  const [invCols, setInvCols] = useState(false);
  const [gearError, setGearError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [n, g, c, s, r] = await Promise.all([
        db.from("npcs").select("*").eq("character_id", characterId),
        db.from("equipment").select("*").eq("character_id", characterId),
        db.from("currency").select("*").eq("character_id", characterId).maybeSingle(),
        db.from("sessions").select("*").eq("character_id", characterId).order("session_number"),
        db.from("npc_relationships").select("npc_id,relationship_type").eq("character_id", characterId),
      ]);
      const [probe, ab] = await Promise.all([
        db.from("equipment").select("weight").limit(1),
        db.from("ability_scores").select("strength").eq("character_id", characterId).maybeSingle(),
      ]);
      setInvCols(!probe.error);
      setStrength(ab.data?.strength ?? 10);
      setRels(Object.fromEntries((r.data ?? []).map((x: any) => [x.npc_id, x.relationship_type])));
      setNpcs(n.data ?? []);
      setGear(g.data ?? []);
      setCoin(c.data ?? { character_id: characterId, cp:0, sp:0, ep:0, gp:0, pp:0 });
      setSessions(s.data ?? []);
    })();
  }, [characterId]);

  async function addNpc() {
    const { data } = await db.from("npcs").insert({ character_id: characterId, name: "Unknown", role: "", description: "", disposition: "neutral", emoji_icon: "👤" }).select().single();
    if (data) setNpcs([...npcs, data]);
  }
  async function updateNpc(n: NPC, patch: Partial<NPC>) {
    setNpcs(npcs.map((x) => x.id === n.id ? { ...x, ...patch } : x));
    await db.from("npcs").update(patch).eq("id", n.id);
  }
  async function setRel(npcId: string, t: RelType) {
    setRels((r) => ({ ...r, [npcId]: t }));
    await db.from("npc_relationships").upsert({ character_id: characterId, npc_id: npcId, relationship_type: t }, { onConflict: "npc_id" });
  }
  async function removeNpc(id: string) {
    setNpcs(npcs.filter((n) => n.id !== id));
    await db.from("npcs").delete().eq("id", id);
  }

  async function addGear() {
    const { data } = await db.from("equipment").insert({ character_id: characterId, name: "Item", emoji_icon: "⚔️", quantity: 1 }).select().single();
    if (data) setGear([...gear, data]);
  }
  async function updateGear(g: Equipment, patch: Partial<Equipment>) {
    if (patch.attuned && !canAttune(gear, g.id)) {
      setGearError(`You can be attuned to at most ${MAX_ATTUNED} items. Un-attune one first.`);
      return;
    }
    setGearError(null);
    setGear(gear.map((x) => x.id === g.id ? { ...x, ...patch } : x));
    const { error } = await db.from("equipment").update(patch).eq("id", g.id);
    if (error) {
      setGear(gear);
      setGearError(/attuned/i.test(error.message ?? "") ? `You can be attuned to at most ${MAX_ATTUNED} items.` : "That change didn't save. Try again.");
    }
  }
  async function removeGear(id: string) {
    setGear(gear.filter((g) => g.id !== id));
    await db.from("equipment").delete().eq("id", id);
  }

  async function setCoinField(k: keyof Currency, v: number) {
    if (!coin) return;
    const next = { ...coin, [k]: v };
    setCoin(next);
    await db.from("currency").update({ [k]: v }).eq("character_id", characterId);
  }

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; sessionId: string | null; items: NPC[] }>();
    for (const s of sessions) {
      map.set(s.id, { label: `Session ${s.session_number}${s.title ? " — " + s.title : ""}`, sessionId: s.id, items: [] });
    }
    map.set("__unassigned__", { label: "Unassigned", sessionId: null, items: [] });
    for (const n of npcs) {
      const key = n.session_id && map.has(n.session_id) ? n.session_id : "__unassigned__";
      map.get(key)!.items.push(n);
    }
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [npcs, sessions]);

  const renderNpcCard = (n: NPC) => (
    <div key={n.id} className="j-card flex gap-3">
      {readOnly ? <div className="text-4xl"><Glyph g={n.emoji_icon} /></div> :
        <input aria-label={`Icon for ${n.name || "this NPC"}`} className="text-4xl w-12 text-center bg-transparent outline-none" value={n.emoji_icon} maxLength={4}
          onChange={(e) => updateNpc(n, { emoji_icon: e.target.value })} />}
      <div className="flex-1 min-w-0">
        <div className="flex justify-between gap-2">
          {readOnly ? <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)" }}>{n.name}</div> :
            <input aria-label="NPC name" className="j-input j-glow-text" style={{ fontFamily: "var(--font-uncial)" }} value={n.name} onChange={(e) => updateNpc(n, { name: e.target.value })} />}
          {readOnly ? (
            <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded disposition-${n.disposition}`}>{n.disposition}</span>
          ) : (
            <select aria-label={`How ${n.name || "this NPC"} feels about you`} className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded disposition-${n.disposition} bg-[var(--color-coal)]`}
              value={n.disposition} onChange={(e) => updateNpc(n, { disposition: e.target.value as any })}>
              {DISP.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
        </div>
        {readOnly ? <div className="italic text-sm text-[var(--color-muted)]">{n.role}</div> :
          <input aria-label={`Role of ${n.name || "this NPC"}`} className="j-input italic text-sm" placeholder="role" value={n.role} onChange={(e) => updateNpc(n, { role: e.target.value })} />}
        {readOnly ? <div className="text-sm mt-1">{n.description}</div> :
          <textarea aria-label={`Description of ${n.name || "this NPC"}`} className="bg-transparent w-full outline-none resize-none text-sm mt-1" rows={2}
            placeholder="description" value={n.description} onChange={(e) => updateNpc(n, { description: e.target.value })} />}
        {!readOnly && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Session</span>
            <select aria-label={`Session where you met ${n.name || "this NPC"}`}
              className="bg-[var(--color-coal)] text-xs rounded px-2 py-1 outline-none border border-[var(--color-ember)]/30"
              value={n.session_id ?? ""}
              onChange={(e) => updateNpc(n, { session_id: e.target.value || null })}
            >
              <option value="">— none —</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  Session {s.session_number}{s.title ? " — " + s.title : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Relationship to Character</span>
          {readOnly ? (
            <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded" style={{ border: `1px solid ${REL_COLOR[rels[n.id] ?? "unknown"]}`, color: REL_COLOR[rels[n.id] ?? "unknown"] }}>{rels[n.id] ?? "unknown"}</span>
          ) : (
            <select aria-label={`Your relationship with ${n.name || "this NPC"}`} className="bg-[var(--color-coal)] text-xs rounded px-2 py-1 outline-none border" style={{ borderColor: REL_COLOR[rels[n.id] ?? "unknown"] }}
              value={rels[n.id] ?? "unknown"} onChange={(e) => setRel(n.id, e.target.value as RelType)}>
              {REL_TYPES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
            </select>
          )}
        </div>
        {readOnly && n.session_id && (
          <div className="mt-2 text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
            {sessions.find((s) => s.id === n.session_id)?.title || `Session ${sessions.find((s) => s.id === n.session_id)?.session_number ?? ""}`}
          </div>
        )}
      </div>
      {!readOnly && <button className="text-[var(--color-blood)] text-xs self-start" onClick={() => removeNpc(n.id)} aria-label="Remove NPC" title="Remove NPC"><XIcon aria-hidden="true" className="j-ico" /></button>}
    </div>
  );

  return (
    <div className="j-fade space-y-8">
      <div>
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="j-h text-xl"><UsersIcon aria-hidden="true" className="j-ico" /> Allies & Adversaries</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex rounded overflow-hidden border border-[var(--color-ember)]/30 text-[10px] uppercase tracking-widest">
              <button className={`px-2 py-1 ${viewMode === "list" ? "bg-[var(--color-ember)]/30 text-[var(--color-flame)]" : "text-[var(--color-muted)]"}`} onClick={() => setViewMode("list")}><ClipboardIcon aria-hidden="true" className="j-ico" /> List View</button>
              <button className={`px-2 py-1 ${viewMode === "web" ? "bg-[var(--color-ember)]/30 text-[var(--color-flame)]" : "text-[var(--color-muted)]"}`} onClick={() => setViewMode("web")}><BugIcon aria-hidden="true" className="j-ico" /> Relationship Web</button>
            </div>
            {viewMode === "list" && <div className="flex rounded overflow-hidden border border-[var(--color-ember)]/30 text-[10px] uppercase tracking-widest">
              <button
                className={`px-2 py-1 ${group === "all" ? "bg-[var(--color-ember)]/30 text-[var(--color-flame)]" : "text-[var(--color-muted)]"}`}
                onClick={() => setGroup("all")}
              >All</button>
              <button
                className={`px-2 py-1 ${group === "by_session" ? "bg-[var(--color-ember)]/30 text-[var(--color-flame)]" : "text-[var(--color-muted)]"}`}
                onClick={() => setGroup("by_session")}
              >By Session</button>
            </div>}
            {!readOnly && <button className="j-btn" onClick={addNpc}><PlusIcon aria-hidden="true" className="j-ico" /> NPC</button>}
          </div>
        </div>

        {viewMode === "web" ? (
          <RelationshipWeb characterId={characterId} npcs={npcs} rels={rels} />
        ) : group === "all" ? (
          <div className="grid md:grid-cols-2 gap-3">
            {npcs.length === 0 && <div className="text-[var(--color-muted)] italic">No souls recorded.</div>}
            {npcs.map(renderNpcCard)}
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.length === 0 && <div className="text-[var(--color-muted)] italic">No souls recorded.</div>}
            {grouped.map((g) => {
              const key = g.sessionId ?? "__unassigned__";
              const open = openGroups[key] !== false;
              return (
                <div key={key} className="j-card !p-3">
                  <button
                    className="w-full flex items-center justify-between text-left"
                    onClick={() => setOpenGroups({ ...openGroups, [key]: !open })}
                  >
                    <span className="j-glow-text" style={{ fontFamily: "var(--font-uncial)" }}>
                      {open ? <ChevronDownIcon aria-hidden="true" className="j-ico" /> : <ChevronRightIcon aria-hidden="true" className="j-ico" />} <GlyphLabel text={g.label} />
                    </span>
                    <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
                      {g.items.length} {g.items.length === 1 ? "soul" : "souls"}
                    </span>
                  </button>
                  {open && (
                    <div className="grid md:grid-cols-2 gap-3 mt-3">
                      {g.items.map(renderNpcCard)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="j-h text-xl"><BackpackIcon aria-hidden="true" className="j-ico" /> Equipment</h3>
          {!readOnly && <button className="j-btn" onClick={addGear}><PlusIcon aria-hidden="true" className="j-ico" /> Item</button>}
        </div>
        {invCols && (() => {
          const w = totalWeight(gear);
          const cap = carryingCapacity(strength);
          const load = loadLevel(w, cap);
          return (
            <div className="flex flex-wrap gap-4 text-sm mb-3" aria-live="polite">
              <span className={load === "over" ? "text-[var(--color-blood)]" : load === "heavy" ? "text-[var(--color-flame)]" : ""}>
                <ScaleIcon aria-hidden="true" className="j-ico" /> {w} / {cap} lb{load === "over" ? " · over your carrying capacity" : load === "heavy" ? " · heavy load" : ""}
              </span>
              <span><SparklesIcon aria-hidden="true" className="j-ico" /> Attuned {attunedCount(gear)} / {MAX_ATTUNED}</span>
            </div>
          );
        })()}
        {gearError && <p role="alert" className="text-sm text-[var(--color-blood)] mb-2">{gearError}</p>}
        <div className="grid md:grid-cols-2 gap-2">
          {gear.length === 0 && <div className="text-[var(--color-muted)] italic">Your pack is empty.{readOnly ? "" : " Tap + Item to add gear."}</div>}
          {gear.map((g) => (
            <div key={g.id} className="j-card py-2 space-y-2">
              <div className="flex items-center gap-2">
                {readOnly ? <span className="text-2xl"><Glyph g={g.emoji_icon} /></span> :
                  <input aria-label="Icon" className="text-2xl w-10 text-center bg-transparent outline-none" value={g.emoji_icon} maxLength={4} onChange={(e) => updateGear(g, { emoji_icon: e.target.value })} />}
                {readOnly ? <span className="flex-1">{g.name}{g.attuned ? <> <SparklesIcon aria-hidden="true" className="j-ico" /></> : ""}</span> :
                  <input aria-label="Item name" className="j-input flex-1" value={g.name} onChange={(e) => updateGear(g, { name: e.target.value })} />}
                {readOnly ? <span className="text-[var(--color-flame)] font-mono">×{g.quantity}</span> :
                  <input aria-label="Quantity" type="number" min={0} className="j-num !w-14" value={g.quantity} onChange={(e) => updateGear(g, { quantity: Math.max(0, parseInt(e.target.value) || 0) })} />}
                {!readOnly && <button className="text-[var(--color-blood)] text-xs j-tap" aria-label={`Remove ${g.name}`} onClick={() => removeGear(g.id)}><XIcon aria-hidden="true" className="j-ico" /></button>}
              </div>
              {invCols && (
                <div className="flex items-center gap-3 flex-wrap text-xs text-[var(--color-muted)]">
                  <label className="flex items-center gap-1">Weight
                    {readOnly ? <span>{g.weight ?? 0} lb</span> :
                      <><input type="number" min={0} step="0.1" inputMode="decimal" className="j-num !w-16" value={g.weight ?? 0}
                        onChange={(e) => updateGear(g, { weight: Math.min(10000, Math.max(0, parseFloat(e.target.value) || 0)) })} /> lb</>}
                  </label>
                  <label className="flex items-center gap-1">Rarity
                    {readOnly ? <span className="capitalize">{g.rarity || "none"}</span> :
                      <select className="j-input !w-auto capitalize" value={g.rarity ?? ""} onChange={(e) => updateGear(g, { rarity: e.target.value })}>
                        {RARITIES.map((r) => <option key={r} value={r}>{r || "none"}</option>)}
                      </select>}
                  </label>
                  {!readOnly && (
                    <label className="flex items-center gap-1 j-tap">
                      <input type="checkbox" checked={!!g.requires_attunement} onChange={(e) => updateGear(g, e.target.checked ? { requires_attunement: true } : { requires_attunement: false, attuned: false })} />
                      Needs attunement
                    </label>
                  )}
                  {g.requires_attunement && (
                    readOnly ? <span>{g.attuned ? "Attuned" : "Not attuned"}</span> :
                    <button type="button" className={`j-cond-pill j-tap ${g.attuned ? "j-glow-text" : ""}`} aria-pressed={!!g.attuned}
                      onClick={() => updateGear(g, { attuned: !g.attuned })}>{g.attuned ? <><SparklesIcon aria-hidden="true" className="j-ico" /> Attuned</> : "Attune"}</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="j-h text-xl mb-3"><CoinsIcon aria-hidden="true" className="j-ico" /> Coin Purse</h3>
        <div className="flex gap-3 flex-wrap">
          {(["cp","sp","ep","gp","pp"] as const).map((k) => (
            <div key={k} className="flex flex-col items-center gap-1">
              <div className={`coin ${k}`} title={({cp:"Copper",sp:"Silver",ep:"Electrum",gp:"Gold",pp:"Platinum"})[k]}>
                <div className="uppercase">{k}</div>
              </div>
              {readOnly ? <div className="j-glow-text">{coin?.[k] ?? 0}</div> :
                <input aria-label={({cp:"Copper",sp:"Silver",ep:"Electrum",gp:"Gold",pp:"Platinum"})[k] + " pieces"} type="number" className="j-num" value={coin?.[k] ?? 0} onChange={(e) => setCoinField(k, parseInt(e.target.value) || 0)} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
