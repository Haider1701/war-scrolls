import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import type { Combatant, CombatSession } from "@/lib/combatTypes";
import { distinctNames } from "@/lib/names";
import { ArrowLeftIcon, ArrowRightIcon, DicesIcon, PlusIcon, SwordsIcon, Trash2Icon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;
const CONDITIONS = ["Blinded", "Charmed", "Frightened", "Grappled", "Poisoned", "Prone", "Restrained", "Stunned"];

type MemberOption = { player_user_id: string; player_name?: string; character_id: string | null; character?: Character };

export function CombatTracker({ campaignId, members }: { campaignId: string; members: MemberOption[] }) {
  const [session, setSession] = useState<CombatSession | null>(null);
  const memberLabels = distinctNames(members.filter((m) => m.character).map((m) => ({ key: m.character!.id, name: m.character!.name, player: m.player_name })));
  const [combatants, setCombatants] = useState<Combatant[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [hp, setHp] = useState(12);
  const [ac, setAc] = useState(13);
  const [initiativeMod, setInitiativeMod] = useState(2);

  // Loads can finish out of order (many changes arrive at once); only the newest one counts.
  const seqRef = useRef(0);
  const [actionError, setActionError] = useState("");
  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    const { data: sessions } = await db.from("combat_sessions").select("*").eq("campaign_id", campaignId).eq("is_active", true).order("created_at", { ascending: false }).limit(1);
    if (seq !== seqRef.current) return;
    const active = (sessions?.[0] as CombatSession) ?? null;
    if (!active) { setSession(null); setCombatants([]); setLoaded(true); return; }
    const { data } = await db.from("combat_combatants").select("*").eq("combat_session_id", active.id).order("turn_order");
    if (seq !== seqRef.current) return;
    setSession(active);
    setCombatants((data ?? []) as Combatant[]);
    setLoaded(true);
  }, [campaignId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`combat-dm-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "combat_sessions", filter: `campaign_id=eq.${campaignId}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "combat_combatants", filter: `campaign_id=eq.${campaignId}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [campaignId, load]);

  const selected = combatants.find((c) => c.id === selectedId) ?? null;
  const current = session && combatants.length ? combatants[Math.min(session.current_turn_index, combatants.length - 1)] : null;

  async function begin() {
    setActionError("");
    // Make the new fight first; only once it exists are the old ones closed, so a failed
    // save never leaves the table without its encounter.
    const { data: made, error } = await db.from("combat_sessions").insert({ campaign_id: campaignId, name: "New Encounter", is_active: true }).select("id").single();
    if (error || !made) { setActionError("Couldn't start the encounter. Try again."); return; }
    await db.from("combat_sessions").update({ is_active: false }).eq("campaign_id", campaignId).neq("id", made.id);
    load();
  }

  async function add(values: Partial<Combatant>) {
    if (!session) return;
    setActionError("");
    // Read the last place in line from the database: quick adds in a row would all see
    // the same list here and share a turn.
    const { data: last } = await db.from("combat_combatants").select("turn_order").eq("combat_session_id", session.id)
      .order("turn_order", { ascending: false }).limit(1);
    const turnOrder = Math.max(combatants.length, ((last?.[0]?.turn_order as number | undefined) ?? -1) + 1);
    const { error } = await db.from("combat_combatants").insert({
      combat_session_id: session.id, campaign_id: campaignId, name: values.name || "Combatant",
      combatant_type: values.combatant_type || "monster", character_id: values.character_id ?? null,
      player_user_id: values.player_user_id ?? null, hp_current: values.hp_current ?? hp,
      hp_max: values.hp_max ?? hp, ac: values.ac ?? ac, speed: values.speed ?? 30,
      initiative_modifier: values.initiative_modifier ?? initiativeMod, dex_score: values.dex_score ?? 10,
      initiative_roll: 0, turn_order: turnOrder,
    });
    if (error) setActionError("Couldn't add that combatant. Try again.");
    load();
  }

  async function rollAll() {
    if (rolling || combatants.length === 0) return;
    setRolling(true);
    try {
      const rolled = combatants.map((c) => ({ ...c, initiative_roll: Math.ceil(Math.random() * 20) + c.initiative_modifier }))
        .sort((a, b) => b.initiative_roll - a.initiative_roll || b.dex_score - a.dex_score);
      await Promise.all(rolled.map((c, index) => db.from("combat_combatants").update({ initiative_roll: c.initiative_roll, turn_order: index }).eq("id", c.id)));
      if (session) await db.from("combat_sessions").update({ current_turn_index: 0, round_number: 1 }).eq("id", session.id);
      await load();
    } finally { setRolling(false); }
  }

  async function nextTurn() {
    if (!session || combatants.length === 0) return;
    const n = combatants.length;
    const allDefeated = combatants.every((c) => c.is_defeated);
    let idx = Math.min(session.current_turn_index, n - 1);
    let round = session.round_number;
    // Move forward, skipping defeated combatants (unless everyone is down).
    for (let step = 0; step < n; step++) {
      idx += 1;
      if (idx >= n) { idx = 0; round += 1; }
      if (allDefeated || !combatants[idx].is_defeated) break;
    }
    await db.from("combat_sessions").update({ current_turn_index: idx, round_number: round }).eq("id", session.id);
    load();
  }

  async function removeCombatant(id: string) {
    if (!session) return;
    const removedIndex = combatants.findIndex((c) => c.id === id);
    const { error } = await db.from("combat_combatants").delete().eq("id", id);
    if (error) return;
    setSelectedId(null);
    const rest = combatants.filter((c) => c.id !== id);
    // Keep the turn on the same creature: shift the pointer back if someone before it was removed.
    let idx = session.current_turn_index;
    let round = session.round_number;
    if (removedIndex >= 0 && removedIndex < idx) idx -= 1;
    // The one acting was last in line: the turn passes to the top, which starts a new round.
    if (idx >= rest.length) { idx = 0; if (rest.length > 0 && removedIndex === session.current_turn_index) round += 1; }
    await Promise.all(rest.map((c, i) => c.turn_order === i ? null : db.from("combat_combatants").update({ turn_order: i }).eq("id", c.id)));
    if (idx !== session.current_turn_index || round !== session.round_number) await db.from("combat_sessions").update({ current_turn_index: idx, round_number: round }).eq("id", session.id);
    load();
  }

  const [hpToggleError, setHpToggleError] = useState("");
  async function toggleMonsterHp(show: boolean) {
    if (!session) return;
    setHpToggleError("");
    const { error } = await db.from("combat_sessions").update({ show_monster_hp: show }).eq("id", session.id);
    if (error) setHpToggleError("Couldn't change this yet. The database update for it hasn't been applied.");
    load();
  }

  async function patchCombatant(id: string, patch: Partial<Combatant>) {
    await db.from("combat_combatants").update(patch).eq("id", id);
    load();
  }

  if (!loaded) return <div className="py-16 text-center text-sm text-[var(--color-muted)]" role="status">Loading the encounter…</div>;

  if (!session) return (
    <div className="py-16 text-center">
      <div className="text-5xl mb-3"><SwordsIcon aria-hidden="true" className="j-ico" /></div><h3 className="j-h text-xl">The battlefield is quiet</h3>
      <p className="text-sm text-[var(--color-muted)] mt-2 mb-4">Begin an encounter to assemble initiative.</p>
      <button className="j-btn" onClick={begin}>Start Combat</button>
      {actionError && <p className="j-affliction text-sm mt-3" role="alert">{actionError}</p>}
    </div>
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div><div className="text-[10px] uppercase text-[var(--color-muted)]">Active encounter</div><h3 className="j-h text-xl">{session.name}</h3></div>
        <div className="flex-1" />
        <span className="j-card !py-1 !px-3 j-round-flash">Round {session.round_number}</span>
        <button className="j-btn j-btn-ghost !py-1.5" onClick={rollAll} disabled={rolling || combatants.length === 0} aria-busy={rolling}>{rolling ? <><DicesIcon aria-hidden="true" className="j-ico" /> Rolling…</> : <><DicesIcon aria-hidden="true" className="j-ico" /> Roll All</>}</button>
        <button className="j-btn !py-1.5" onClick={nextTurn}>Next Turn <ArrowRightIcon aria-hidden="true" className="j-ico" /></button>
        <button className="j-btn j-btn-ghost !py-1.5" onClick={async () => { if (!window.confirm("End this encounter? The turn order is cleared from the table.")) return; await db.from("combat_sessions").update({ is_active: false }).eq("id", session.id); setSelectedId(null); load(); }}>End</button>
      </div>
      <label className="flex items-center gap-2 text-xs text-[var(--color-muted)] min-h-[44px]">
        <input type="checkbox" className="h-5 w-5" checked={!!session.show_monster_hp} onChange={(e) => void toggleMonsterHp(e.target.checked)} />
        Show monster HP and AC to players
        {hpToggleError && <span className="text-[var(--color-blood)]">{hpToggleError}</span>}
      </label>
      {actionError && <div className="j-affliction text-sm" role="alert">{actionError}</div>}
      {current && <div className="j-turn-banner rounded-lg px-4 py-2 text-center"><b>{current.name}</b> is acting now</div>}
      <div className="grid lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,.8fr)] gap-4">
        <div className="space-y-2">
          {combatants.map((c, index) => <button key={c.id} className={`j-combat-row ${current?.id === c.id ? "is-current" : ""} ${selectedId === c.id ? "is-selected" : ""} ${c.is_defeated ? "is-defeated" : ""}`} aria-pressed={selectedId === c.id} onClick={() => setSelectedId((id) => id === c.id ? null : c.id)}>
            <span className="w-8 text-center j-glow-text text-lg">{c.initiative_roll || "—"}</span>
            <span className="min-w-0 flex-1"><span className="j-combat-name block truncate">{index + 1}. {c.name}</span><span className="block text-[10px] text-[var(--color-muted)]">AC {c.ac} · HP {c.hp_current}/{c.hp_max}{c.hp_temp ? ` +${c.hp_temp}` : ""}</span></span>
            <span className="text-xs text-[var(--color-muted)]">{c.combatant_type}</span>
          </button>)}
          {combatants.length === 0 && <div className="j-card text-center text-sm italic text-[var(--color-muted)]">Add combatants, then roll initiative.</div>}
        </div>
        <aside className="j-card space-y-3">
          {selected ? <>
            <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={() => setSelectedId(null)}><ArrowLeftIcon aria-hidden="true" className="j-ico" /> Add combatant</button>
            <div className="flex items-center"><h4 className="j-h flex-1">{selected.name}</h4><button className="j-btn j-btn-ghost !p-1.5 j-icon-btn" aria-label="Remove combatant" onClick={() => removeCombatant(selected.id)}><Trash2Icon aria-hidden="true" className="j-ico" /></button></div>
            <div className="grid grid-cols-3 gap-2">
              <NumberField label="HP" value={selected.hp_current} onChange={(v) => patchCombatant(selected.id, { hp_current: v, is_defeated: v <= 0 })} />
              <NumberField label="Temp" value={selected.hp_temp} onChange={(v) => patchCombatant(selected.id, { hp_temp: v })} />
              <NumberField label="AC" value={selected.ac} onChange={(v) => patchCombatant(selected.id, { ac: v })} />
            </div>
            <div><div className="text-[10px] uppercase text-[var(--color-muted)] mb-1">Conditions</div><div className="flex flex-wrap gap-1">{CONDITIONS.map((condition) => { const on = selected.status_conditions.includes(condition); return <button key={condition} className={`j-cond-pill ${on ? "j-glow-text" : "text-[var(--color-muted)]"}`} onClick={() => patchCombatant(selected.id, { status_conditions: on ? selected.status_conditions.filter((x) => x !== condition) : [...selected.status_conditions, condition] })}>{condition}</button>; })}</div></div>
            <button className="j-btn j-btn-ghost w-full" onClick={() => patchCombatant(selected.id, { is_defeated: !selected.is_defeated })}>{selected.is_defeated ? "Restore Combatant" : "Mark Defeated"}</button>
          </> : <>
            <h4 className="j-h">Add combatant</h4>
            <div className="space-y-1">{members.filter((m) => m.character && !combatants.some((c) => c.character_id === m.character_id)).map((m) => <button key={m.character_id} className="j-btn j-btn-ghost w-full text-left" onClick={() => { const c = m.character; if (!c) return; add({ name: c.name, combatant_type: "player", character_id: c.id, player_user_id: m.player_user_id, hp_current: c.hp_current, hp_max: c.hp_max, ac: c.armor_class, speed: c.speed, initiative_modifier: c.initiative ?? 0 }); }}><PlusIcon aria-hidden="true" className="j-ico" /> {(m.character && memberLabels[m.character.id]) || m.character?.name}</button>)}</div>
            <div className="border-t border-[rgba(255,106,0,.2)] pt-3 space-y-2"><input aria-label="Monster name" className="j-input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="Monster name, e.g. Goblin" /><div className="grid grid-cols-3 gap-2"><NumberField label="HP" value={hp} onChange={setHp} /><NumberField label="AC" value={ac} onChange={setAc} /><NumberField label="Init" value={initiativeMod} onChange={setInitiativeMod} /></div><button className="j-btn w-full" disabled={!name.trim()} onClick={() => { void add({ name: name.trim(), combatant_type: "monster" }); setName(""); }}>Add Monster</button></div>
          </>}
        </aside>
      </div>
    </section>
  );
}

/** Number box that only saves when you leave it or press Enter, and ignores an empty box. */
function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value ?? 0));
  const [editing, setEditing] = useState(false);
  // Follow outside changes (another device, a reload) only while the box isn't being typed in.
  useEffect(() => { if (!editing) setText(String(value ?? 0)); }, [value, editing]);
  const commit = () => {
    setEditing(false);
    const t = text.trim();
    const n = Number(t);
    if (t === "" || !Number.isFinite(n)) { setText(String(value ?? 0)); return; }
    if (n !== value) onChange(n);
  };
  return <label><span className="text-[9px] uppercase text-[var(--color-muted)]"><GlyphLabel text={label} /></span><input className="j-input w-full" type="number" value={text}
    onFocus={() => setEditing(true)}
    onChange={(e) => { setEditing(true); setText(e.target.value); }}
    onBlur={commit}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} /></label>;
}