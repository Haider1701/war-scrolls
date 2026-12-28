import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { WhisperThread, isMissingTable } from "./WhisperThread";
import { TravelPlannerCard } from "./TravelPlannerCard";
import {
  BUILT_IN_TABLES, advanceCalendar, formatCalendar, parseEntries, rollOnTable, sanitizeCalendar, type WorldCalendar,
} from "@/lib/dmTools";
import { PREP_TEMPLATES } from "@/lib/dmToolkit";
import { SessionTimer } from "./SessionTimer";
import { QuickNpcCard, HiddenRollsCard } from "./DmQuickTools";
import { DmRollRequestCard } from "./RollRequests";
import { SafetyAlert } from "./SafetyTools";
import { SpotlightTracker } from "./SpotlightTracker";
import { CalendarIcon, DicesIcon, EyeOffIcon, NotebookPenIcon, PlusIcon, XIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

type MemberLite = { player_user_id: string; player_name: string; character?: { name?: string } | null };
type PrepItem = { id: string; text: string; done: boolean; position: number };
type RandomTable = { id: string; name: string; entries: string[] };

const NEEDS_UPDATE = "This tool needs a small database update before it can save. It will start working once the update is applied.";

/** Low-effort DM tools: session timer, hidden rolls, quick NPCs, whispers, session prep checklist, random tables and the in-world calendar. */
export function DmToolsPanel({ campaignId, userId, members }: { campaignId: string; userId: string; members: MemberLite[] }) {
  return (
    <div className="space-y-6">
      <SafetyAlert campaignId={campaignId} isDm />
      <SessionTimer storageKey={`ember:session-timer:${campaignId}`} />
      <DmRollRequestCard campaignId={campaignId} />
      <SpotlightTracker campaignId={campaignId} />
      <WorldCalendarCard campaignId={campaignId} />
      <HiddenRollsCard campaignId={campaignId} userId={userId} />
      <QuickNpcCard campaignId={campaignId} />
      <WhispersCard campaignId={campaignId} userId={userId} members={members} />
      <PrepChecklistCard campaignId={campaignId} />
      <RandomTablesCard campaignId={campaignId} />
      <TravelPlannerCard campaignId={campaignId} />
    </div>
  );
}

function WhispersCard({ campaignId, userId, members }: { campaignId: string; userId: string; members: MemberLite[] }) {
  const players = members.filter((m, i, all) => all.findIndex((x) => x.player_user_id === m.player_user_id) === i);
  const [to, setTo] = useState<string>(players[0]?.player_user_id ?? "");
  const [unread, setUnread] = useState<Record<string, number>>({});

  const loadUnread = useCallback(async () => {
    const { data, error } = await db.from("campaign_whispers").select("sender_id")
      .eq("campaign_id", campaignId).eq("recipient_id", userId).is("read_at", null);
    if (error) return;
    const counts: Record<string, number> = {};
    (data ?? []).forEach((w: { sender_id: string }) => { counts[w.sender_id] = (counts[w.sender_id] ?? 0) + 1; });
    setUnread(counts);
  }, [campaignId, userId]);

  useEffect(() => {
    loadUnread();
    const ch = supabase.channel(`whisper-unread-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "campaign_whispers", filter: `campaign_id=eq.${campaignId}` }, () => loadUnread())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [campaignId, loadUnread]);

  const current = players.find((p) => p.player_user_id === to);
  const label = (p: MemberLite) => p.character?.name ? `${p.player_name} (${p.character.name})` : p.player_name;

  return (
    <section className="j-card space-y-3" aria-label="Whispers">
      <h3 className="j-h text-lg"><EyeOffIcon aria-hidden="true" className="j-ico" /> Whispers</h3>
      <p className="text-xs text-[var(--color-muted)]">Send a secret to one player. Only you and that player can read it.</p>
      {players.length === 0 ? (
        <p className="text-sm italic text-[var(--color-muted)]">No players have joined yet. Share your invite link from the Player Roster.</p>
      ) : (
        <>
          <div className="flex gap-2 flex-wrap" role="tablist" aria-label="Choose a player">
            {players.map((p) => (
              <button key={p.player_user_id} type="button" role="tab" aria-selected={to === p.player_user_id}
                className={`j-tab min-h-[44px] ${to === p.player_user_id ? "active" : ""}`} onClick={() => setTo(p.player_user_id)}>
                {label(p)}{unread[p.player_user_id] ? <span className="ml-1 inline-block min-w-5 px-1 rounded-full bg-[var(--color-blood)] text-white text-[10px]">{unread[p.player_user_id]}</span> : null}
              </button>
            ))}
          </div>
          {current && <WhisperThread key={current.player_user_id} campaignId={campaignId} userId={userId} otherUserId={current.player_user_id} otherName={current.player_name} />}
        </>
      )}
    </section>
  );
}

function PrepChecklistCard({ campaignId }: { campaignId: string }) {
  const [items, setItems] = useState<PrepItem[] | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);

  useEffect(() => {
    db.from("campaign_prep_items").select("id,text,done,position").eq("campaign_id", campaignId).order("position").order("created_at")
      .then(({ data, error: err }: any) => {
        if (err) { setNeedsUpdate(isMissingTable(err)); if (!isMissingTable(err)) setError("Couldn't load your checklist."); setItems([]); return; }
        setItems(data ?? []);
      });
  }, [campaignId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim().slice(0, 300);
    if (!text || !items) return;
    const position = items.length ? Math.max(...items.map((i) => i.position)) + 1 : 0;
    const { data, error: err } = await db.from("campaign_prep_items").insert({ campaign_id: campaignId, text, position }).select("id,text,done,position").single();
    if (err) { setError("That item didn't save. Try again."); return; }
    setItems([...items, data]); setDraft(""); setError(null);
  }
  async function addTemplate(name: string) {
    const t = PREP_TEMPLATES.find((x) => x.name === name);
    if (!t || !items) return;
    const have = new Set(items.map((i) => i.text.toLowerCase()));
    const fresh = t.items.filter((i) => !have.has(i.toLowerCase()));
    if (!fresh.length) { setError(null); return; }
    const start = items.length ? Math.max(...items.map((i) => i.position)) + 1 : 0;
    const { data, error: err } = await db.from("campaign_prep_items")
      .insert(fresh.map((text, n) => ({ campaign_id: campaignId, text, position: start + n })))
      .select("id,text,done,position");
    if (err) { setError("The template didn't save. Try again."); return; }
    setItems([...items, ...(data ?? [])]); setError(null);
  }
  async function toggle(it: PrepItem) {
    setItems((cur) => cur?.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)) ?? cur);
    const { error: err } = await db.from("campaign_prep_items").update({ done: !it.done }).eq("id", it.id);
    if (err) setError("That change didn't save. Try again.");
  }
  async function remove(id: string) {
    setItems((cur) => cur?.filter((x) => x.id !== id) ?? cur);
    await db.from("campaign_prep_items").delete().eq("id", id);
  }
  async function clearDone() {
    if (!items) return;
    const done = items.filter((i) => i.done).map((i) => i.id);
    if (!done.length) return;
    setItems(items.filter((i) => !i.done));
    await db.from("campaign_prep_items").delete().in("id", done);
  }

  const doneCount = items?.filter((i) => i.done).length ?? 0;

  return (
    <section className="j-card space-y-3" aria-label="Session prep checklist">
      <div className="flex items-center justify-between gap-2">
        <h3 className="j-h text-lg"><NotebookPenIcon aria-hidden="true" className="j-ico" /> Session prep</h3>
        {items && items.length > 0 && <span className="text-xs text-[var(--color-muted)]">{doneCount} of {items.length} done</span>}
      </div>
      {needsUpdate ? <p className="text-sm italic text-[var(--color-muted)]">{NEEDS_UPDATE}</p> : (
        <>
          {items && items.length === 0 && <p className="text-sm italic text-[var(--color-muted)]">Nothing to prep yet. Add things like "stat the ogre" or "print the map". Only you can see this list.</p>}
          <ul className="space-y-1">
            {items?.map((it) => (
              <li key={it.id} className="flex items-center gap-2">
                <label className="flex items-center gap-3 flex-1 min-h-[44px] cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 accent-[var(--color-ember)]" checked={it.done} onChange={() => toggle(it)} />
                  <span className={it.done ? "line-through text-[var(--color-muted)]" : ""}>{it.text}</span>
                </label>
                <button type="button" className="text-[var(--color-blood)] min-h-[44px] px-2" aria-label={`Remove ${it.text}`} onClick={() => remove(it.id)}><XIcon aria-hidden="true" className="j-ico" /></button>
              </li>
            ))}
          </ul>
          <form className="flex gap-2" onSubmit={add}>
            <input aria-label="Add a prep item" className="j-input flex-1 min-h-[44px]" maxLength={300} placeholder="Add a prep item" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" className="j-btn min-h-[44px]" disabled={!draft.trim()}>Add</button>
          </form>
          <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]">Add a ready-made list
            <select className="j-input min-h-[44px] flex-1" value="" onChange={(e) => { if (e.target.value) void addTemplate(e.target.value); }} aria-label="Add a prep template">
              <option value="">Choose a template…</option>
              {PREP_TEMPLATES.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.items.length} items)</option>)}
            </select>
          </label>
          {doneCount > 0 && <button type="button" className="j-btn-ghost text-sm min-h-[44px] px-3" onClick={clearDone}>Clear finished items</button>}
        </>
      )}
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
    </section>
  );
}

function RandomTablesCard({ campaignId }: { campaignId: string }) {
  const [custom, setCustom] = useState<RandomTable[] | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const [result, setResult] = useState<{ table: string; entry: string; n: number; of: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    db.from("campaign_random_tables").select("id,name,entries").eq("campaign_id", campaignId).order("created_at")
      .then(({ data, error: err }: any) => {
        if (err) { setNeedsUpdate(isMissingTable(err)); setCustom([]); return; }
        setCustom(data ?? []);
      });
  }, [campaignId]);

  function roll(t: { name: string; entries: string[] }) {
    const r = rollOnTable(t.entries);
    if (r) setResult({ table: t.name, entry: r.entry, n: r.index + 1, of: t.entries.length });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const entries = parseEntries(text);
    const n = name.trim().slice(0, 80);
    if (!n || !entries.length || !custom) return;
    const { data, error: err } = await db.from("campaign_random_tables").insert({ campaign_id: campaignId, name: n, entries }).select("id,name,entries").single();
    if (err) { setError("That table didn't save. Try again."); return; }
    setCustom([...custom, data]); setName(""); setText(""); setEditing(false); setError(null);
  }
  async function remove(id: string) {
    setCustom((cur) => cur?.filter((t) => t.id !== id) ?? cur);
    await db.from("campaign_random_tables").delete().eq("id", id);
  }

  return (
    <section className="j-card space-y-3" aria-label="Random tables">
      <h3 className="j-h text-lg"><DicesIcon aria-hidden="true" className="j-ico" /> Random tables</h3>
      {result && (
        <div className="rounded border border-[var(--color-ember)] p-3" role="status">
          <div className="text-xs text-[var(--color-muted)]">{result.table} · rolled {result.n} of {result.of}</div>
          <div className="j-h text-lg">{result.entry}</div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {BUILT_IN_TABLES.map((t) => <button key={t.name} type="button" className="j-btn min-h-[44px]" onClick={() => roll(t)}>{t.name}</button>)}
      </div>
      <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] pt-2">Your tables</div>
      {needsUpdate ? <p className="text-sm italic text-[var(--color-muted)]">{NEEDS_UPDATE}</p> : (
        <>
          {custom && custom.length === 0 && !editing && <p className="text-sm italic text-[var(--color-muted)]">Make your own table, like loot for this dungeon or names for a city.</p>}
          <div className="flex flex-wrap gap-2">
            {custom?.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1">
                <button type="button" className="j-btn min-h-[44px]" onClick={() => roll(t)}>{t.name} ({t.entries.length})</button>
                <button type="button" className="text-[var(--color-blood)] min-h-[44px] px-2" aria-label={`Delete table ${t.name}`} onClick={() => remove(t.id)}><XIcon aria-hidden="true" className="j-ico" /></button>
              </span>
            ))}
          </div>
          {editing ? (
            <form className="space-y-2" onSubmit={save}>
              <input aria-label="Table name" className="j-input w-full min-h-[44px]" maxLength={80} placeholder="Table name" value={name} onChange={(e) => setName(e.target.value)} />
              <textarea aria-label="Table entries, one per line" className="j-input w-full" rows={6} placeholder={"One entry per line\nA rusty dagger\nA bag of 12 silver\nA strange map"} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="text-xs text-[var(--color-muted)]">{parseEntries(text).length} entries (up to 100)</div>
              <div className="flex gap-2">
                <button type="submit" className="j-btn min-h-[44px]" disabled={!name.trim() || !parseEntries(text).length}>Save table</button>
                <button type="button" className="j-btn-ghost min-h-[44px] px-3" onClick={() => setEditing(false)}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className="j-btn-ghost min-h-[44px] px-3" onClick={() => setEditing(true)}><PlusIcon aria-hidden="true" className="j-ico" /> New table</button>
          )}
        </>
      )}
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
    </section>
  );
}

function WorldCalendarCard({ campaignId }: { campaignId: string }) {
  const [cal, setCal] = useState<WorldCalendar | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    db.from("campaigns").select("world_calendar").eq("id", campaignId).maybeSingle().then(({ data, error: err }: any) => {
      if (err) { setNeedsUpdate(isMissingTable(err)); setCal(sanitizeCalendar(null)); return; }
      setCal(sanitizeCalendar(data?.world_calendar));
    });
  }, [campaignId]);

  async function save(next: WorldCalendar) {
    setCal(next); setError(null);
    const { error: err } = await db.from("campaigns").update({ world_calendar: next }).eq("id", campaignId);
    if (err) setError("The date didn't save. Try again.");
  }

  if (!cal) return null;
  return (
    <section className="j-card space-y-3" aria-label="In-world calendar">
      <h3 className="j-h text-lg"><CalendarIcon aria-hidden="true" className="j-ico" /> In-world date</h3>
      {needsUpdate ? <p className="text-sm italic text-[var(--color-muted)]">{NEEDS_UPDATE}</p> : (
        <>
          <div className="j-h text-2xl">{formatCalendar(cal)}</div>
          <p className="text-xs text-[var(--color-muted)]">Your players see this date in their Campaign Journal.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="j-btn-ghost min-h-[44px] px-3" onClick={() => save(advanceCalendar(cal, -1))}>− 1 day</button>
            <button type="button" className="j-btn min-h-[44px]" onClick={() => save(advanceCalendar(cal, 1))}>+ 1 day</button>
            <button type="button" className="j-btn min-h-[44px]" onClick={() => save(advanceCalendar(cal, 7))}>+ 1 week</button>
            <button type="button" className="j-btn min-h-[44px]" onClick={() => save(advanceCalendar(cal, 30))}>+ 1 month</button>
            <button type="button" className="j-btn-ghost min-h-[44px] px-3" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>Set date</button>
          </div>
          {editing && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-[var(--color-muted)]">
              <label>Day
                <input type="number" min={1} max={30} className="j-input block w-full min-h-[44px]" value={cal.day} onChange={(e) => save(sanitizeCalendar({ ...cal, day: e.target.value }))} />
              </label>
              <label>Month
                <select className="j-input block w-full min-h-[44px]" value={cal.month} onChange={(e) => save(sanitizeCalendar({ ...cal, month: e.target.value }))}>
                  {cal.months.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                </select>
              </label>
              <label>Year
                <input type="number" className="j-input block w-full min-h-[44px]" value={cal.year} onChange={(e) => save(sanitizeCalendar({ ...cal, year: e.target.value }))} />
              </label>
              <label>Era (optional)
                <input className="j-input block w-full min-h-[44px]" maxLength={16} placeholder="e.g. DR" value={cal.era} onChange={(e) => save(sanitizeCalendar({ ...cal, era: e.target.value }))} />
              </label>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
    </section>
  );
}

/** Read-only date line for players. Renders nothing until the DM sets a date. */
export function CampaignDateLine({ campaignId }: { campaignId: string }) {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => db.from("campaigns").select("world_calendar").eq("id", campaignId).maybeSingle().then(({ data, error }: any) => {
      if (alive && !error && data?.world_calendar) setLabel(formatCalendar(sanitizeCalendar(data.world_calendar)));
    });
    load();
    const ch = supabase.channel(`campaign-date-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes" as any, { event: "UPDATE", schema: "public", table: "campaigns", filter: `id=eq.${campaignId}` }, () => load())
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [campaignId]);
  if (!label) return null;
  return <div className="text-sm text-[var(--color-muted)]"><CalendarIcon aria-hidden="true" className="j-ico" /> In the world it's the <span className="j-glow-text"><GlyphLabel text={label} /></span>.</div>;
}
