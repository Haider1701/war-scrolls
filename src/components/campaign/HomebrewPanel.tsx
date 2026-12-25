import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import { abilityMod, defaultData, KIND_LABELS, normalizeData, RARITIES, SCHOOLS, SIZES, summaryLine, toCombatantRow, toLootRow, toSpellRow, validateHomebrew, type HomebrewEntry, type HomebrewKind } from "@/lib/homebrew";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { friendlyError } from "@/lib/friendlyError";
import { useCampaignNames } from "./SessionScheduler";
import { CheckIcon, CoinsIcon, EyeIcon, FlaskConicalIcon, LockIcon, PlusIcon, SwordsIcon, Trash2Icon, XIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;
const KINDS: HomebrewKind[] = ["item", "spell", "monster"];

function useHomebrew(campaignIds: string[], onlyShared: boolean) {
  const [entries, setEntries] = useState<HomebrewEntry[]>([]);
  const [error, setError] = useState("");
  const [notReady, setNotReady] = useState(false);
  const key = campaignIds.join(",");
  const load = useCallback(async () => {
    if (!campaignIds.length) { setEntries([]); return; }
    let q = db.from("campaign_homebrew").select("*").in("campaign_id", campaignIds).order("kind").order("name");
    if (onlyShared) q = q.eq("visible_to_players", true);
    const { data, error: e } = await q;
    if (isNotSetUp(e)) { setNotReady(true); return; }
    if (e) { setError(friendlyError(e, "load homebrew")); return; }
    setNotReady(false); setError(""); setEntries((data ?? []) as HomebrewEntry[]);
  }, [key, onlyShared]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!campaignIds.length) return;
    const ch = supabase.channel(`homebrew-${crypto.randomUUID()}`).on("postgres_changes", { event: "*", schema: "public", table: "campaign_homebrew" }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [key, load]);
  return { entries, error, setError, notReady, load };
}

function KindFilter({ kind, setKind, entries }: { kind: HomebrewKind | "all"; setKind: (k: HomebrewKind | "all") => void; entries: HomebrewEntry[] }) {
  return <div className="flex flex-wrap gap-2 text-xs">
    <button className={`j-btn !py-1 !px-3 ${kind === "all" ? "" : "j-btn-ghost"}`} aria-pressed={kind === "all"} onClick={() => setKind("all")}>All ({entries.length})</button>
    {KINDS.map((k) => <button key={k} className={`j-btn !py-1 !px-3 ${kind === k ? "" : "j-btn-ghost"}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABELS[k]} ({entries.filter((e) => e.kind === k).length})</button>)}
  </div>;
}

/** The DM's homebrew workshop: make items, spells and monsters, share them, and use them in play. */
export function DmHomebrewPanel({ campaignId, userId }: { campaignId: string; userId: string }) {
  const { entries, error, setError, notReady, load } = useHomebrew([campaignId], false);
  const [kind, setKind] = useState<HomebrewKind | "all">("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<HomebrewEntry | HomebrewKind | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const shown = entries.filter((e) => (kind === "all" || e.kind === kind) && `${e.name} ${summaryLine(e.kind, e.data)}`.toLowerCase().includes(search.toLowerCase()));

  async function save(draft: { id?: string; kind: HomebrewKind; name: string; data: Record<string, unknown>; visible: boolean }) {
    const problem = validateHomebrew(draft.name);
    if (problem) return problem;
    const row = { kind: draft.kind, name: draft.name.trim(), data: normalizeData(draft.kind, draft.data), visible_to_players: draft.visible };
    const result = draft.id ? await db.from("campaign_homebrew").update(row).eq("id", draft.id) : await db.from("campaign_homebrew").insert({ ...row, campaign_id: campaignId });
    if (result.error) return isNotSetUp(result.error) ? NOT_SET_UP : friendlyError(result.error, "save that");
    setEditing(null); void load(); return null;
  }
  async function toggleShare(e: HomebrewEntry) {
    const { error: err } = await db.from("campaign_homebrew").update({ visible_to_players: !e.visible_to_players }).eq("id", e.id);
    if (err) setError(friendlyError(err, "change who can see it")); else void load();
  }
  async function remove(e: HomebrewEntry) {
    if (!window.confirm(`Delete “${e.name}”? Copies already given to players stay.`)) return;
    const { error: err } = await db.from("campaign_homebrew").delete().eq("id", e.id);
    if (err) setError(friendlyError(err, "delete that")); else void load();
  }
  async function addToLoot(e: HomebrewEntry) {
    const { error: err } = await db.from("campaign_loot").insert(toLootRow(e.name, e.data, campaignId, userId));
    setNotice(err ? (isNotSetUp(err) ? NOT_SET_UP : friendlyError(err, "add it to the party loot")) : `Added ${e.name} to the party stash.`);
  }
  async function addToFight(e: HomebrewEntry) {
    setNotice("");
    const { data: sessions, error: sErr } = await db.from("combat_sessions").select("*").eq("campaign_id", campaignId).eq("is_active", true).order("created_at", { ascending: false }).limit(1);
    if (sErr) { setNotice(friendlyError(sErr, "find the fight")); return; }
    let session = sessions?.[0];
    if (!session) {
      const created = await db.from("combat_sessions").insert({ campaign_id: campaignId, name: "New Encounter", is_active: true }).select("*").single();
      if (created.error || !created.data) { setNotice(friendlyError(created.error, "start a fight")); return; }
      session = created.data;
    }
    const { data: existing } = await db.from("combat_combatants").select("name").eq("combat_session_id", session.id);
    const names = ((existing ?? []) as { name: string }[]).map((r) => r.name);
    const same = names.filter((n) => n === e.name || n.startsWith(`${e.name} `)).length;
    const { error: aErr } = await db.from("combat_combatants").insert(toCombatantRow(e.name, e.data, { sessionId: session.id, campaignId, order: names.length, copy: same + 1 }));
    setNotice(aErr ? friendlyError(aErr, "add it to the fight") : `Added ${e.name} ${same + 1} to the initiative tracker. Roll initiative there.`);
  }

  if (notReady) return <section className="space-y-3"><h3 className="j-h text-xl"><FlaskConicalIcon aria-hidden="true" className="j-ico" /> Homebrew</h3><div className="j-card text-sm text-[var(--color-muted)]">{NOT_SET_UP}</div></section>;

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl"><FlaskConicalIcon aria-hidden="true" className="j-ico" /> Homebrew</h3><p className="text-xs text-[var(--color-muted)]">Make your own items, spells and monsters. Share them with players, drop monsters into a fight, hand items to the party.</p></div>
      {KINDS.map((k) => <button key={k} className="j-btn !py-1.5" onClick={() => setEditing(k)}><PlusIcon aria-hidden="true" className="j-ico" /> {KIND_LABELS[k]}</button>)}
    </div>
    {(error || notice) && <div className={error ? "j-affliction text-sm" : "j-card !py-2 text-sm"} role={error ? "alert" : "status"}>{error || notice}</div>}
    <div className="flex flex-wrap items-center gap-2"><KindFilter kind={kind} setKind={setKind} entries={entries}/><input className="j-input !w-auto flex-1 min-w-[10rem] !py-1" aria-label="Search homebrew" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)}/></div>
    {shown.length === 0 ? <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">{entries.length ? "Nothing matches." : "Nothing made yet. Start with an item, a spell or a monster."}</div> :
      <ul className="space-y-2">{shown.map((e) => <li key={e.id} className="j-card !py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button className="flex-1 min-w-[10rem] text-left" onClick={() => setOpenId(openId === e.id ? null : e.id)} aria-expanded={openId === e.id}>
            <div className="font-semibold break-words">{KIND_LABELS[e.kind].split(" ")[0]} {e.name}</div>
            <div className="text-xs text-[var(--color-muted)]">{summaryLine(e.kind, e.data)} · {e.visible_to_players ? "Shared with players" : <>DM only <LockIcon aria-hidden="true" className="j-ico" /></>}</div>
          </button>
          {e.kind === "monster" && <button className="j-btn !py-1 text-xs" onClick={() => void addToFight(e)}><SwordsIcon aria-hidden="true" className="j-ico" /> Add to fight</button>}
          {e.kind === "item" && <button className="j-btn !py-1 text-xs" onClick={() => void addToLoot(e)}><CoinsIcon aria-hidden="true" className="j-ico" /> Give to party</button>}
          <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={() => void toggleShare(e)}>{e.visible_to_players ? "Hide" : "Share"}</button>
          <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={() => setEditing(e)}>Edit</button>
          <button className="j-btn j-btn-ghost !py-1 text-xs j-icon-btn" aria-label={`Delete ${e.name}`} onClick={() => void remove(e)}><Trash2Icon aria-hidden="true" className="j-ico" /></button>
        </div>
        {openId === e.id && <HomebrewDetails entry={e}/>}
      </li>)}</ul>}
    {editing && <HomebrewEditor entry={typeof editing === "string" ? null : editing} kind={typeof editing === "string" ? editing : editing.kind} onClose={() => setEditing(null)} onSave={save}/>}
  </section>;
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`block text-xs text-[var(--color-muted)] ${wide ? "sm:col-span-2" : ""}`}><GlyphLabel text={label} />{children}</label>;
}

function HomebrewEditor({ entry, kind, onClose, onSave }: { entry: HomebrewEntry | null; kind: HomebrewKind; onClose: () => void; onSave: (d: { id?: string; kind: HomebrewKind; name: string; data: Record<string, unknown>; visible: boolean }) => Promise<string | null> }) {
  const [name, setName] = useState(entry?.name ?? "");
  const [data, setData] = useState<Record<string, any>>(() => ({ ...(normalizeData(kind, entry?.data ?? defaultData(kind) as any) as any) }));
  const [visible, setVisible] = useState(entry?.visible_to_players ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: string, v: unknown) => setData((d) => ({ ...d, [k]: v }));
  const txt = (k: string, max = 120) => <input className="j-input mt-1" value={data[k] ?? ""} maxLength={max} onChange={(e) => set(k, e.target.value)}/>;
  const num = (k: string, lo: number, hi: number) => <input inputMode="numeric" className="j-input mt-1" value={data[k] ?? ""} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 5); set(k, v === "" ? "" : Math.min(hi, Math.max(lo, Number(v)))); }}/>;
  const area = (k: string, rows = 4, placeholder = "") => <textarea className="j-textarea mt-1" rows={rows} maxLength={6000} value={data[k] ?? ""} placeholder={placeholder} onChange={(e) => set(k, e.target.value)}/>;
  async function submit() { setBusy(true); setError(""); const err = await onSave({ ...(entry ? { id: entry.id } : {}), kind, name, data, visible }); setBusy(false); if (err) setError(err); }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Homebrew editor">
    <div className="j-page w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">{entry ? "Edit" : "New"} {KIND_LABELS[kind]}</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <Field label="Name"><input className="j-input mt-1" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoFocus/></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {kind === "item" && <>
          <Field label="Rarity"><select className="j-input mt-1" value={data.rarity} onChange={(e) => set("rarity", e.target.value)}>{RARITIES.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Kind of item">{txt("item_type", 60)}</Field>
          <Field label="Value in gold (optional)"><input inputMode="decimal" className="j-input mt-1" value={data.value_gp ?? ""} onChange={(e) => set("value_gp", e.target.value.replace(/[^\d.]/g, "").slice(0, 12))}/></Field>
          <label className="flex items-center gap-2 text-xs text-[var(--color-muted)] sm:mt-5"><input type="checkbox" checked={!!data.attunement} onChange={(e) => set("attunement", e.target.checked)}/> Needs attunement</label>
          <Field label="What it does" wide>{area("description", 5, "While holding this blade, you can…")}</Field>
        </>}
        {kind === "spell" && <>
          <Field label="Level (0 = cantrip)">{num("level", 0, 9)}</Field>
          <Field label="School"><select className="j-input mt-1" value={data.school} onChange={(e) => set("school", e.target.value)}>{SCHOOLS.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Casting time">{txt("casting_time", 60)}</Field>
          <Field label="Range">{txt("range", 60)}</Field>
          <Field label="Components">{txt("components", 200)}</Field>
          <Field label="Duration">{txt("duration", 60)}</Field>
          <Field label="What it does" wide>{area("description", 5)}</Field>
          <Field label="At higher levels (optional)" wide>{area("upcast", 2)}</Field>
        </>}
        {kind === "monster" && <>
          <Field label="Size"><select className="j-input mt-1" value={data.size} onChange={(e) => set("size", e.target.value)}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Type">{txt("creature_type", 60)}</Field>
          <Field label="Challenge rating">{txt("cr", 8)}</Field>
          <Field label="Speed">{txt("speed", 80)}</Field>
          <Field label="Armor class">{num("ac", 1, 40)}</Field>
          <Field label="Hit points">{num("hp", 1, 5000)}</Field>
          <div className="sm:col-span-2 grid grid-cols-3 gap-2 sm:grid-cols-6">{(["str", "dex", "con", "int", "wis", "cha"] as const).map((k) => <Field key={k} label={k.toUpperCase()}>{num(k, 1, 30)}</Field>)}</div>
          <Field label="Actions" wide>{area("actions", 4, "Bite. +5 to hit, 1d10+3 piercing.")}</Field>
          <Field label="Notes and traits" wide>{area("description", 3)}</Field>
        </>}
      </div>
      <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)}/> <EyeIcon aria-hidden="true" className="j-ico" /> Share with players{kind === "monster" ? " (they'll see its full stats)" : ""}</label>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !name.trim()} onClick={() => void submit()}>{busy ? "Saving…" : "Save"}</button></div>
    </div>
  </div>;
}

function HomebrewDetails({ entry }: { entry: HomebrewEntry }) {
  const d = normalizeData(entry.kind, entry.data) as any;
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  return <div className="mt-2 space-y-1 border-t border-[rgba(201,162,39,.2)] pt-2 text-sm">
    {entry.kind === "spell" && <div className="text-xs text-[var(--color-muted)]">{d.casting_time} · {d.range} · {d.components} · {d.duration}</div>}
    {entry.kind === "monster" && <>
      <div className="text-xs text-[var(--color-muted)]">Speed {d.speed}</div>
      <div className="grid grid-cols-6 gap-1 text-center text-xs">{(["str", "dex", "con", "int", "wis", "cha"] as const).map((k) => <div key={k}><div className="text-[10px] uppercase text-[var(--color-muted)]">{k}</div>{d[k]} ({sign(abilityMod(d[k]))})</div>)}</div>
      {d.actions && <p className="whitespace-pre-wrap"><b>Actions.</b> {d.actions}</p>}
    </>}
    {d.description && <p className="whitespace-pre-wrap">{d.description}</p>}
    {entry.kind === "spell" && d.upcast && <p className="whitespace-pre-wrap"><b>At higher levels.</b> {d.upcast}</p>}
  </div>;
}

/** What players see: the homebrew their DM shared, with a button to add a spell to their sheet. */
export function PlayerHomebrewPanel({ campaignIds, characterId }: { campaignIds: string[]; characterId: string | null }) {
  const { entries, error, notReady } = useHomebrew(campaignIds, true);
  const names = useCampaignNames(campaignIds);
  const [kind, setKind] = useState<HomebrewKind | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const shown = useMemo(() => entries.filter((e) => kind === "all" || e.kind === kind), [entries, kind]);
  async function addSpell(e: HomebrewEntry) {
    if (!characterId) return;
    const { data: has } = await db.from("spells").select("id").eq("character_id", characterId).eq("name", e.name.trim()).limit(1);
    if (has?.length) { setNotice(`${e.name} is already in your spells.`); return; }
    const { error: err } = await db.from("spells").insert(toSpellRow(e.name, e.data, characterId));
    if (err) setNotice(friendlyError(err, "add the spell"));
    else { setNotice(`Added ${e.name} to your spells.`); setAdded((a) => [...a, e.id]); }
  }
  if (notReady) return <section className="space-y-3"><h3 className="j-h text-xl"><FlaskConicalIcon aria-hidden="true" className="j-ico" /> Homebrew</h3><div className="j-card text-sm text-[var(--color-muted)]">Your DM's homebrew isn't switched on yet.</div></section>;
  return <section className="space-y-4">
    <div><h3 className="j-h text-xl"><FlaskConicalIcon aria-hidden="true" className="j-ico" /> Homebrew</h3><p className="text-xs text-[var(--color-muted)]">Items, spells and creatures your DM made for this world.</p></div>
    {(error || notice) && <div className={error ? "j-affliction text-sm" : "j-card !py-2 text-sm"} role={error ? "alert" : "status"}>{error || notice}</div>}
    <KindFilter kind={kind} setKind={setKind} entries={entries}/>
    {shown.length === 0 ? <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">Your DM hasn't shared any homebrew yet.</div> :
      <ul className="space-y-2">{shown.map((e) => <li key={e.id} className="j-card !py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button className="flex-1 min-w-[10rem] text-left" onClick={() => setOpenId(openId === e.id ? null : e.id)} aria-expanded={openId === e.id}>
            <div className="font-semibold break-words">{KIND_LABELS[e.kind].split(" ")[0]} {e.name}</div>
            <div className="text-xs text-[var(--color-muted)]">{summaryLine(e.kind, e.data)}{campaignIds.length > 1 && names[e.campaign_id] ? ` · ${names[e.campaign_id]}` : ""}</div>
          </button>
          {e.kind === "spell" && characterId && <button className="j-btn !py-1 text-xs" disabled={added.includes(e.id)} onClick={() => void addSpell(e)}>{added.includes(e.id) ? <>Added <CheckIcon aria-hidden="true" className="j-ico" /></> : <><PlusIcon aria-hidden="true" className="j-ico" /> Add to my spells</>}</button>}
        </div>
        {openId === e.id && <HomebrewDetails entry={e}/>}
      </li>)}</ul>}
  </section>;
}
