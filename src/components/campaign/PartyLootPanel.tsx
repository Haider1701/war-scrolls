import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import { addCoins, COIN_KEYS, EMPTY_PURSE, formatCoins, lootValue, purseInGp, spendCoins, splitPurse, type Coins } from "@/lib/loot";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { friendlyError } from "@/lib/friendlyError";
import { distinctNames } from "@/lib/names";
import { useCampaignNames } from "./SessionScheduler";
import { LootRollerDialog } from "./LootRollerDialog";
import { CoinsIcon, DicesIcon, PlusIcon, ScrollTextIcon, Trash2Icon, XIcon } from "lucide-react";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Loot = { id: string; campaign_id: string; name: string; quantity: number; value_gp: number | null; notes: string | null; holder_character_id: string | null; holder_name: string | null; created_at: string };
type LogRow = { id: string; actor_name: string; message: string; created_at: string };
/** name is the character's own name; label adds the player when two characters share a name. */
type PartyMember = { character_id: string; name: string; label: string };

/** Shared party loot and gold: one stash for the whole table, with a log of who took what. */
export function PartyLootPanel({ campaignId, userId, isDm, campaignName }: { campaignId: string; userId: string; isDm: boolean; campaignName?: string }) {
  const [items, setItems] = useState<Loot[]>([]);
  const [purse, setPurse] = useState<Coins | null>(null);
  const [log, setLog] = useState<LogRow[]>([]);
  const [party, setParty] = useState<PartyMember[]>([]);
  const [error, setError] = useState("");
  const [notReady, setNotReady] = useState(false);
  const [adding, setAdding] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [filter, setFilter] = useState<"all" | "stash" | "held">("all");

  const load = useCallback(async () => {
    const [l, p, g, pv] = await Promise.all([
      db.from("campaign_loot").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: true }),
      db.from("campaign_party_purse").select("*").eq("campaign_id", campaignId).maybeSingle(),
      db.from("campaign_loot_log").select("id,actor_name,message,created_at").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(30),
      db.rpc("campaign_party_list", { _campaign_id: campaignId }),
    ]);
    if (isNotSetUp(l.error) || isNotSetUp(p.error)) { setNotReady(true); return; }
    if (l.error || p.error) { setError(friendlyError(l.error ?? p.error, "load the party loot")); return; }
    setNotReady(false); setError("");
    setItems((l.data ?? []) as Loot[]);
    setPurse(p.data ? { cp: Number(p.data.cp), sp: Number(p.data.sp), ep: Number(p.data.ep), gp: Number(p.data.gp), pp: Number(p.data.pp) } : { ...EMPTY_PURSE });
    setLog((g.data ?? []) as LogRow[]);
    const rows = ((pv.data ?? []) as any[]).filter((m) => m.character_id);
    const labels = distinctNames(rows.map((m) => ({ key: m.character_id, name: m.character_name, player: m.player_name })));
    setParty(rows.map((m) => ({ character_id: m.character_id, name: m.character_name, label: labels[m.character_id] ?? m.character_name })));
  }, [campaignId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`loot-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_loot", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_party_purse", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [campaignId, load]);

  async function giveTo(item: Loot, characterId: string) {
    const member = party.find((m) => m.character_id === characterId) ?? null;
    const { error: e } = await db.from("campaign_loot").update({ holder_character_id: member?.character_id ?? null, holder_name: member?.name ?? null }).eq("id", item.id);
    if (e) setError(friendlyError(e, "hand that out")); else void load();
  }
  async function changeQty(item: Loot, delta: number) {
    const quantity = Math.max(0, item.quantity + delta);
    const { error: e } = await db.from("campaign_loot").update({ quantity }).eq("id", item.id);
    if (e) setError(friendlyError(e, "change the amount")); else void load();
  }
  async function remove(item: Loot) {
    if (!window.confirm(`Remove “${item.name}” from the party loot?`)) return;
    const { error: e } = await db.from("campaign_loot").delete().eq("id", item.id);
    if (e) setError(friendlyError(e, "remove that")); else void load();
  }
  async function savePurse(next: Coins): Promise<boolean> {
    // Make sure the purse row exists, then change it. (No upsert: the log would count it twice.)
    const { data: existing } = await db.from("campaign_party_purse").select("campaign_id").eq("campaign_id", campaignId).maybeSingle();
    const result = existing
      ? await db.from("campaign_party_purse").update(next).eq("campaign_id", campaignId)
      : await db.from("campaign_party_purse").insert({ campaign_id: campaignId, ...next });
    if (result.error) { setError(friendlyError(result.error, "update the purse")); return false; }
    setError(""); void load(); return true;
  }
  /** Add rolled coins to what's in the purse right now (read fresh, so nobody's change is lost). */
  async function addRolledCoins(coins: Coins): Promise<boolean> {
    const { data } = await db.from("campaign_party_purse").select("*").eq("campaign_id", campaignId).maybeSingle();
    const now: Coins = data ? { cp: Number(data.cp), sp: Number(data.sp), ep: Number(data.ep), gp: Number(data.gp), pp: Number(data.pp) } : { ...EMPTY_PURSE };
    const next = addCoins(now, coins);
    return next ? savePurse(next) : false;
  }

  const value = useMemo(() => lootValue(items), [items]);
  const shown = items.filter((i) => filter === "all" || (filter === "stash" ? !i.holder_character_id : !!i.holder_character_id));

  if (notReady) return <section className="space-y-3"><h3 className="j-h text-xl"><CoinsIcon aria-hidden="true" className="j-ico" /> Party Loot</h3><div className="j-card text-sm text-[var(--color-muted)]">{NOT_SET_UP}</div></section>;

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl"><CoinsIcon aria-hidden="true" className="j-ico" /> {campaignName ? `${campaignName}: ` : ""}Party Loot</h3><p className="text-xs text-[var(--color-muted)]">One stash for the whole party. Everyone can add, take and share. Every change is logged.</p></div>
      {isDm && <button className="j-btn j-btn-ghost" onClick={() => setRolling(true)}><DicesIcon aria-hidden="true" className="j-ico" /> Roll loot</button>}
      <button className="j-btn" onClick={() => setAdding(true)}><PlusIcon aria-hidden="true" className="j-ico" /> Add loot</button>
    </div>
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {purse && <PurseCard purse={purse} partySize={party.length} onSave={savePurse} />}
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {(["all", "stash", "held"] as const).map((f) => <button key={f} className={`j-btn !py-1 !px-3 ${filter === f ? "" : "j-btn-ghost"}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? `All (${items.length})` : f === "stash" ? "In the stash" : "Handed out"}</button>)}
      <span className="ml-auto text-[var(--color-muted)]">Items worth {value.total} gp · stash {value.stash} gp</span>
    </div>
    {shown.length === 0 ? <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">{items.length ? "Nothing here." : "No loot yet. Add the treasure you find."}</div> :
      <ul className="space-y-2">{shown.map((item) => <li key={item.id} className="j-card !py-2 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[10rem]">
          <div className="font-semibold break-words">{item.name} <span className="text-[var(--color-muted)] font-normal">×{item.quantity}</span></div>
          <div className="text-xs text-[var(--color-muted)]">{item.value_gp != null ? `${item.value_gp} gp each · ` : ""}{item.holder_name ? <>Held by <b>{party.find((m) => m.character_id === item.holder_character_id)?.label ?? item.holder_name}</b></> : "In the party stash"}{item.notes ? ` · ${item.notes}` : ""}</div>
        </div>
        <div className="flex items-center gap-1">
          <button className="j-btn j-btn-ghost !py-1 !px-2" aria-label={`One fewer ${item.name}`} onClick={() => void changeQty(item, -1)} disabled={item.quantity <= 0}>−</button>
          <button className="j-btn j-btn-ghost !py-1 !px-2" aria-label={`One more ${item.name}`} onClick={() => void changeQty(item, 1)}><PlusIcon aria-hidden="true" className="j-ico" /></button>
        </div>
        <select className="j-input !w-auto !py-1 text-xs" aria-label={`Who has ${item.name}`} value={item.holder_character_id ?? ""} onChange={(e) => void giveTo(item, e.target.value)}>
          <option value="">Party stash</option>
          {party.map((m) => <option key={m.character_id} value={m.character_id}>{stripEmoji(m.label)}</option>)}
        </select>
        <button className="j-btn j-btn-ghost !py-1 !px-2 j-icon-btn" aria-label={`Remove ${item.name}`} onClick={() => void remove(item)}><Trash2Icon aria-hidden="true" className="j-ico" /></button>
      </li>)}</ul>}
    {log.length > 0 && <details className="j-card"><summary className="cursor-pointer text-sm j-h"><ScrollTextIcon aria-hidden="true" className="j-ico" /> Who took what ({log.length})</summary>
      <ul className="mt-2 space-y-1 text-xs">{log.map((row) => <li key={row.id}><span className="text-[var(--color-muted)]">{new Date(row.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span> · <b>{row.actor_name}</b> {row.message}</li>)}</ul>
      {isDm && <button className="j-btn j-btn-ghost !py-1 text-xs mt-2" onClick={async () => { if (!window.confirm("Clear the whole loot log?")) return; await db.from("campaign_loot_log").delete().eq("campaign_id", campaignId); void load(); }}>Clear log</button>}
    </details>}
    {rolling && <LootRollerDialog campaignId={campaignId} userId={userId} onAddCoins={addRolledCoins} onClose={() => setRolling(false)} onAdded={() => { setRolling(false); void load(); }} />}
    {adding && <AddLootDialog campaignId={campaignId} userId={userId} party={party} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); void load(); }} />}
  </section>;
}

function PurseCard({ purse, partySize, onSave }: { purse: Coins; partySize: number; onSave: (c: Coins) => unknown }) {
  const [delta, setDelta] = useState<Record<keyof Coins, string>>({ cp: "", sp: "", ep: "", gp: "", pp: "" });
  const [msg, setMsg] = useState("");
  const parsed = Object.fromEntries(COIN_KEYS.map((k) => [k, Math.trunc(Number(delta[k]) || 0)])) as Coins;
  const any = COIN_KEYS.some((k) => parsed[k] !== 0);
  function apply(sign: 1 | -1) {
    // Spending makes change (1400 cp can pay 2 gp); adding just adds.
    const next = sign === 1 ? addCoins(purse, parsed) : spendCoins(purse, parsed);
    if (!next) { setMsg("The purse doesn't have that much."); return; }
    setMsg(""); setDelta({ cp: "", sp: "", ep: "", gp: "", pp: "" }); onSave(next);
  }
  const split = partySize > 0 ? splitPurse(purse, partySize) : null;
  return <div className="j-card space-y-2">
    <div className="flex flex-wrap items-baseline gap-2"><span className="j-h text-lg"><CoinsIcon aria-hidden="true" className="j-ico" /> Party purse</span><span className="j-glow-text">{formatCoins(purse)}</span><span className="text-xs text-[var(--color-muted)]">({purseInGp(purse)} gp in all)</span></div>
    <div className="flex flex-wrap items-end gap-2">
      {COIN_KEYS.map((k) => <label key={k} className="text-[10px] uppercase text-[var(--color-muted)]">{k}<input inputMode="numeric" className="j-input !w-16 !py-1 mt-0.5" value={delta[k]} onChange={(e) => setDelta((x) => ({ ...x, [k]: e.target.value.replace(/[^\d]/g, "").slice(0, 9) }))} /></label>)}
      <button className="j-btn !py-1 text-xs" disabled={!any} onClick={() => apply(1)}><PlusIcon aria-hidden="true" className="j-ico" /> Add</button>
      <button className="j-btn j-btn-ghost !py-1 text-xs" disabled={!any} onClick={() => apply(-1)}>− Spend</button>
    </div>
    {msg && <div className="text-xs text-[var(--color-blood)]" role="alert">{msg}</div>}
    {split && purseInGp(purse) > 0 && <div className="text-xs text-[var(--color-muted)]">Split between {partySize}: <b>{formatCoins(split.share)}</b> each{purseInGp(split.leftover) > 0 ? `, ${formatCoins(split.leftover)} left over` : ""}.</div>}
  </div>;
}

function AddLootDialog({ campaignId, userId, party, onClose, onAdded }: { campaignId: string; userId: string; party: PartyMember[]; onClose: () => void; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [value, setValue] = useState("");
  const [notes, setNotes] = useState("");
  const [holder, setHolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!name.trim()) return;
    setBusy(true); setError("");
    const member = party.find((m) => m.character_id === holder) ?? null;
    const v = value.trim() === "" ? null : Number(value);
    const { error: e } = await db.from("campaign_loot").insert({
      campaign_id: campaignId, name: name.trim().slice(0, 120), quantity: Math.min(100000, Math.max(1, Math.trunc(Number(qty) || 1))),
      value_gp: v != null && Number.isFinite(v) && v >= 0 ? v : null, notes: notes.trim().slice(0, 1000) || null,
      holder_character_id: member?.character_id ?? null, holder_name: member?.name ?? null, added_by: userId,
    });
    setBusy(false);
    if (e) setError(friendlyError(e, "add that")); else onAdded();
  }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Add loot">
    <div className="j-page w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">Add loot</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <label className="block text-xs text-[var(--color-muted)]">Item<input className="j-input mt-1" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Potion of Healing" autoFocus /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-[var(--color-muted)]">How many<input inputMode="numeric" className="j-input mt-1" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} /></label>
        <label className="text-xs text-[var(--color-muted)]">Value each (gp, optional)<input inputMode="decimal" className="j-input mt-1" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, "").slice(0, 12))} /></label>
      </div>
      <label className="block text-xs text-[var(--color-muted)]">Who gets it<select className="j-input mt-1" value={holder} onChange={(e) => setHolder(e.target.value)}><option value="">Party stash</option>{party.map((m) => <option key={m.character_id} value={m.character_id}>{stripEmoji(m.label)}</option>)}</select></label>
      <label className="block text-xs text-[var(--color-muted)]">Notes (optional)<textarea className="j-textarea mt-1" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Found in the goblin chief's chest" /></label>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? "Adding…" : "Add"}</button></div>
    </div>
  </div>;
}

export function PlayerPartyLoot({ campaignIds, userId }: { campaignIds: string[]; userId: string }) {
  const names = useCampaignNames(campaignIds);
  return <div className="space-y-8">{campaignIds.map((id) => <PartyLootPanel key={id} campaignId={id} userId={userId} isDm={false} campaignName={campaignIds.length > 1 ? names[id] : undefined} />)}</div>;
}
