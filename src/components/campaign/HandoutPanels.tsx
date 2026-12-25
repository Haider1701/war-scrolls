import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { useToast } from "@/components/Toast";
import { notifyDiscord } from "@/lib/discordClient";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { ZoomableImage } from "./ZoomableImage";
import { DmLockBadge, PlayerPuzzleBox, PuzzleFields, saveLock, useDmLocks, usePlayerPuzzles } from "./PuzzleLock";
import { EMPTY_PUZZLE, parseAnswers, puzzleProblem, type PuzzleDraft } from "@/lib/puzzle";
import * as accountStorage from "@/lib/accountStorage";
import { distinctNames } from "@/lib/names";
import { CircleCheckIcon, LockIcon, MailIcon, PlusIcon, SparklesIcon, XIcon } from "lucide-react";

const db = supabase as any;
type Handout = { id: string; campaign_id: string; title: string; handout_type: "letter" | "riddle" | "image" | "map" | "note"; content: string | null; image_url: string | null; is_revealed: boolean; revealed_at: string | null; created_at: string; recipient_ids?: string[] | null; signed_url?: string };
const types: Handout["handout_type"][] = ["letter", "riddle", "image", "map", "note"];
const TYPE_LABELS: Record<Handout["handout_type"], string> = { letter: "Letter", riddle: "Riddle", image: "Picture", map: "Map", note: "Note" };
const hasPicture = (t: Handout["handout_type"]) => t === "image" || t === "map";
export type HandoutMember = { player_user_id: string; player_name: string; character?: { name?: string } | null };
const memberLabel = (m: HandoutMember) => m.character?.name ? `${m.character.name} (${m.player_name})` : m.player_name;
/** The character's name alone, with the player added only when two characters share a name. */
const shortLabels = (members: HandoutMember[]) =>
  distinctNames(members.map((m) => ({ key: m.player_user_id, name: m.character?.name || m.player_name, player: m.character?.name ? m.player_name : null })));
type Draft = { id?: string; title: string; type: Handout["handout_type"]; content: string; file: File | null; imagePath: string | null; recipients: string[] | null; puzzle: PuzzleDraft };
/** Turn a database error into words the DM can act on. */
function handoutError(err: { message?: string; code?: string } | null): string {
  if (!err) return "";
  if (isNotSetUp(err) || (err.code === "23514" && /handout_type/i.test(err.message ?? ""))) return `Maps and private handouts: ${NOT_SET_UP}`;
  return err.message ?? "Something went wrong.";
}

export function DmHandoutPanel({ campaignId, members = [] }: { campaignId: string; members?: HandoutMember[] }) {
  const toast = useToast();
  const [items, setItems] = useState<Handout[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Handout | null | "new">(null);
  const [error, setError] = useState("");
  const { locks, guesses, ready: locksReady, reload: reloadLocks } = useDmLocks(campaignId);
  const load = useCallback(async () => {
    const { data, error: queryError } = await db.from("handouts").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: false });
    if (queryError) { setError(queryError.message); return; }
    const rows = (data ?? []) as Handout[];
    const withUrls = await Promise.all(rows.map(async (row) => {
      if (!row.image_url) return row;
      const { data: signed } = await supabase.storage.from("handouts").createSignedUrl(row.image_url, 3600);
      return { ...row, signed_url: signed?.signedUrl };
    }));
    setItems(withUrls);
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const channel = supabase.channel(`handouts-dm-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "handouts", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [campaignId, load]);

  async function save(draft: Draft) {
    if (!draft.title.trim()) return;
    setBusy(true); setError("");
    let imagePath = draft.imagePath;
    if (draft.file) {
      if (!/^image\/(jpeg|png|webp)$/.test(draft.file.type)) { setError("Choose a JPG, PNG, or WEBP image."); setBusy(false); return; }
      if (draft.file.size > 10 * 1024 * 1024) { setError("Images must be 10 MB or smaller."); setBusy(false); return; }
      const safe = draft.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      imagePath = `${campaignId}/${Date.now()}_${safe}`;
      const { error: uploadError } = await supabase.storage.from("handouts").upload(imagePath, draft.file, { upsert: false, contentType: draft.file.type });
      if (uploadError) { setError(`${uploadError.message} You can retry saving this handout.`); setBusy(false); return; }
    }
    const row: Record<string, unknown> = { title: draft.title.trim(), handout_type: draft.type, content: draft.content.trim() || null, image_url: hasPicture(draft.type) ? imagePath : null };
    // Only send recipient_ids when it matters, so plain handouts still work before the database update.
    if (draft.recipients && draft.recipients.length) row.recipient_ids = draft.recipients;
    else if (draft.id && items.find((i) => i.id === draft.id)?.recipient_ids) row.recipient_ids = null;
    const result = draft.id
      ? await db.from("handouts").update(row).eq("id", draft.id)
      : await db.from("handouts").insert({ ...row, campaign_id: campaignId }).select("id").single();
    if (result.error) {
      if (draft.file && imagePath) await supabase.storage.from("handouts").remove([imagePath]);
      setError(handoutError(result.error)); setBusy(false); return;
    }
    if (!hasPicture(draft.type) && draft.imagePath && draft.id) await supabase.storage.from("handouts").remove([draft.imagePath]);
    const savedId: string | undefined = draft.id ?? result.data?.id;
    if (savedId) {
      const lockError = await saveLock(campaignId, savedId, draft.puzzle, parseAnswers(draft.puzzle.answers), !!locks[savedId]);
      if (lockError) setError(lockError);
      void reloadLocks();
    }
    await load(); setBusy(false); setEditing(null);
  }
  async function reveal(item: Handout, value: boolean) {
    const { error: updateError } = await db.from("handouts").update({ is_revealed: value, revealed_at: value ? new Date().toISOString() : null }).eq("id", item.id);
    if (updateError) setError(updateError.message); else {
      // Announce only handouts shown to everyone, and only by title.
      if (value && !item.is_revealed && !item.recipient_ids?.length) notifyDiscord(campaignId, "handout", item.id, toast);
      void load();
    }
  }
  async function remove(item: Handout) {
    if (!window.confirm(`Delete “${item.title}”?`)) return;
    if (item.image_url) await supabase.storage.from("handouts").remove([item.image_url]);
    const { error: deleteError } = await db.from("handouts").delete().eq("id", item.id);
    if (deleteError) setError(deleteError.message); else void load();
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3"><div className="flex-1"><h3 className="j-h text-xl"><MailIcon aria-hidden="true" className="j-ico" /> Handouts</h3><p className="text-xs text-[var(--color-muted)]">Keep a clue hidden until the right moment.</p></div><button className="j-btn" onClick={() => setEditing("new")}><PlusIcon aria-hidden="true" className="j-ico" /> New Handout</button></div>
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {items.length === 0 ? <div className="j-card py-10 text-center text-sm italic text-[var(--color-muted)]">No handouts yet.</div> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <article key={item.id} className="j-card flex min-h-44 flex-col gap-2">
      {item.signed_url && <img src={item.signed_url} alt={item.title} className="w-full max-h-40 rounded-md object-cover"/>}
      <div className="flex-1"><div className="text-[10px] uppercase text-[var(--color-muted)]">{locks[item.id] ? <><LockIcon aria-hidden="true" className="j-ico" /> </> : ""}{TYPE_LABELS[item.handout_type] ?? item.handout_type} · {item.is_revealed ? "Revealed" : "Hidden"} · {item.recipient_ids?.length ? `Only ${members.filter((m) => item.recipient_ids!.includes(m.player_user_id)).map((m) => shortLabels(members)[m.player_user_id]).join(", ") || "chosen players"}` : "Everyone"}</div><h4 className="j-h text-lg break-words">{item.title}</h4>{item.content && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm">{item.content}</p>}</div>
      {locks[item.id] && <DmLockBadge lock={locks[item.id]} tries={guesses[item.id] ?? 0} unlockTitle={items.find((h) => h.id === locks[item.id].unlocks_handout_id)?.title} onReset={async () => { const { error: e } = await db.from("handout_locks").update({ solved_at: null, solved_by: null, solved_by_name: null }).eq("handout_id", item.id); if (e) setError(e.message); else void reloadLocks(); }} />}
      {item.is_revealed ? <button className="j-btn j-btn-ghost w-full" onClick={() => void reveal(item, false)}>Hide again</button> : <button className="j-btn w-full" onClick={() => void reveal(item, true)}><SparklesIcon aria-hidden="true" className="j-ico" /> {item.recipient_ids?.length ? "Send to chosen players" : "Reveal to Players"}</button>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost !py-1" onClick={() => setEditing(item)}>Edit</button><button className="j-btn j-btn-ghost !py-1" onClick={() => void remove(item)}>Delete</button></div>
    </article>)}</div>}
    {editing && <HandoutEditor handout={editing === "new" ? null : editing} members={members} busy={busy} onClose={() => setEditing(null)} onSave={save}
      lock={editing === "new" ? null : locks[editing.id] ?? null} locksReady={locksReady} others={items.filter((h) => editing === "new" || h.id !== editing.id).map((h) => ({ id: h.id, title: h.title, is_revealed: h.is_revealed }))}/>}
  </section>;
}

function HandoutEditor({ handout, members, busy, onClose, onSave, lock, locksReady, others }: { handout: Handout | null; members: HandoutMember[]; busy: boolean; onClose: () => void; onSave: (d: Draft) => void; lock: import("./PuzzleLock").DmLock | null; locksReady: boolean; others: { id: string; title: string; is_revealed: boolean }[] }) {
  const [puzzle, setPuzzle] = useState<PuzzleDraft>(lock ? { enabled: true, kind: lock.kind, answers: lock.answers.join("\n"), hint: lock.hint ?? "", unlocks: lock.unlocks_handout_id ?? "" } : { ...EMPTY_PUZZLE });
  const puzzleIssue = puzzleProblem(puzzle);
  const [title, setTitle] = useState(handout?.title ?? "");
  const [type, setType] = useState<Handout["handout_type"]>(handout?.handout_type ?? "letter");
  const [content, setContent] = useState(handout?.content ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [toSome, setToSome] = useState(!!handout?.recipient_ids?.length);
  const [chosen, setChosen] = useState<string[]>(handout?.recipient_ids ?? []);
  const toggle = (id: string) => setChosen((c) => c.includes(id) ? c.filter((x) => x !== id) : [...c, id]);
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Handout editor"><div className="j-page w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-3">
    <div className="flex items-center"><h3 className="j-h text-xl flex-1">{handout ? "Edit Handout" : "New Handout"}</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
    <label className="block text-xs text-[var(--color-muted)]">Type<select className="j-input mt-1" value={type} onChange={(e) => setType(e.target.value as Handout["handout_type"])}>{types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select></label>
    <label className="block text-xs text-[var(--color-muted)]">Title<input className="j-input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160}/></label>
    {hasPicture(type) && <label className="block text-xs text-[var(--color-muted)]">{type === "map" ? "Map picture" : "Picture"} (JPG, PNG, WEBP · max 10 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className="j-input mt-1" onChange={(e) => setFile(e.target.files?.[0] ?? null)}/>{handout?.image_url && !file && <span className="block mt-1">The current picture stays unless you choose a new one.</span>}{type === "map" && <span className="block mt-1">Players can zoom in and drag the map around.</span>}</label>}
    <label className="block text-xs text-[var(--color-muted)]">{hasPicture(type) ? "Caption (optional)" : "Text"}<textarea className="j-textarea mt-1" rows={hasPicture(type) ? 2 : 7} value={content} maxLength={20000} onChange={(e) => setContent(e.target.value)}/></label>
    <fieldset className="space-y-2 text-xs text-[var(--color-muted)]"><legend>Who sees it</legend>
      <div className="flex flex-wrap gap-3"><label className="flex items-center gap-1"><input type="radio" checked={!toSome} onChange={() => setToSome(false)}/> Everyone in the campaign</label><label className="flex items-center gap-1"><input type="radio" checked={toSome} onChange={() => setToSome(true)} disabled={!members.length}/> Only some players</label></div>
      {toSome && <div className="flex flex-wrap gap-2">{members.map((m) => <label key={m.player_user_id} className={`j-cond-pill cursor-pointer ${chosen.includes(m.player_user_id) ? "!border-[var(--color-ember)]" : "opacity-70"}`}><input type="checkbox" className="mr-1" checked={chosen.includes(m.player_user_id)} onChange={() => toggle(m.player_user_id)}/>{memberLabel(m)}</label>)}</div>}
      {toSome && !chosen.length && <div className="text-[var(--color-blood)]">Pick at least one player.</div>}
    </fieldset>
    {!hasPicture(type) && <PuzzleFields value={puzzle} onChange={setPuzzle} others={others} ready={locksReady} />}
    {puzzleIssue && <div className="text-xs text-[var(--color-blood)]">{puzzleIssue}</div>}
    {busy && <div className="space-y-1 text-xs text-[var(--color-muted)]"><div>Uploading handout…</div><div className="h-1.5 overflow-hidden rounded bg-[rgba(255,106,0,.14)]"><div className="h-full w-1/3 animate-pulse bg-[var(--color-ember)]"/></div></div>}
    <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !title.trim() || (hasPicture(type) && !file && !handout?.image_url) || (toSome && !chosen.length) || !!puzzleIssue} onClick={() => onSave({ ...(handout ? { id: handout.id } : {}), title, type, content, file, imagePath: handout?.image_url ?? null, recipients: toSome ? chosen : null, puzzle: hasPicture(type) ? { ...puzzle, enabled: false } : puzzle })}>{busy ? "Saving…" : "Save Handout"}</button></div>
  </div></div>;
}

export function PlayerHandoutWatcher({ campaignIds, userId }: { campaignIds: string[]; userId: string }) {
  const toast = useToast();
  useEffect(() => {
    if (!campaignIds.length) return;
    const key = `ember-handouts-seen-${userId}`;
    let alive = true;
    let known = new Set<string>();
    let seen = new Set<string>();
    try { seen = new Set(JSON.parse(accountStorage.getItem(key) ?? "[]") as string[]); } catch { seen = new Set(); }
    const notify = (count: number) => window.dispatchEvent(new CustomEvent("ember:handout-unread", { detail: count }));
    void db.from("handouts").select("id,title,campaign_id").in("campaign_id", campaignIds).eq("is_revealed", true).then(({ data }: any) => {
      if (!alive) return;
      known = new Set((data ?? []).map((row: { id: string }) => row.id));
      notify([...known].filter((id) => !seen.has(id)).length);
    });
    const channel = supabase.channel(`handouts-player-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "handouts" }, (payload: any) => {
        const row = payload.new as { id?: string; title?: string; campaign_id?: string; is_revealed?: boolean };
        if (!row?.id || !row.campaign_id || !campaignIds.includes(row.campaign_id)) return;
        if (row.is_revealed && !known.has(row.id)) {
          known.add(row.id);
          if (!seen.has(row.id)) { toast(`New handout: ${row.title ?? "A new handout"}`); notify([...known].filter((id) => !seen.has(id)).length); }
        }
        if (payload.eventType === "DELETE" || row.is_revealed === false) known.delete(row.id);
      }).subscribe();
    const markRead = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!id) return;
      seen.add(id); accountStorage.setItem(key, JSON.stringify([...seen]));
      notify([...known].filter((x) => !seen.has(x)).length);
    };
    window.addEventListener("ember:handout-opened", markRead);
    return () => { alive = false; window.removeEventListener("ember:handout-opened", markRead); void supabase.removeChannel(channel); };
  }, [campaignIds.join(","), userId, toast]);
  return null;
}

export function PlayerHandoutPanel({ campaignIds, userId }: { campaignIds: string[]; userId: string }) {
  const [items, setItems] = useState<Handout[]>([]);
  const [open, setOpen] = useState<Handout | null>(null);
  const { puzzles, reload: reloadPuzzles } = usePlayerPuzzles(campaignIds);
  const load = useCallback(async () => {
    if (!campaignIds.length) { setItems([]); return; }
    const { data } = await db.from("handouts").select("*").in("campaign_id", campaignIds).eq("is_revealed", true).order("revealed_at", { ascending: false });
    const rows = (data ?? []) as Handout[];
    const urls = await Promise.all(rows.map(async (row) => {
      if (!row.image_url) return row;
      const { data: signed } = await supabase.storage.from("handouts").createSignedUrl(row.image_url, 3600);
      return { ...row, signed_url: signed?.signedUrl };
    }));
    setItems(urls);
  }, [campaignIds.join(",")]);
  useEffect(() => { void load(); }, [load]);
  // A puzzle someone else solved shows as solved once the handouts change.
  useEffect(() => { void reloadPuzzles(); }, [items, reloadPuzzles]);
  useEffect(() => {
    if (!campaignIds.length) return;
    const channel = supabase.channel(`handouts-visible-${crypto.randomUUID()}`).on("postgres_changes", { event: "*", schema: "public", table: "handouts" }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [campaignIds.join(","), load]);
  function openItem(item: Handout) { setOpen(item); window.dispatchEvent(new CustomEvent("ember:handout-opened", { detail: item.id })); }
  return <section className="space-y-4"><div><h3 className="j-h text-xl"><MailIcon aria-hidden="true" className="j-ico" /> Handouts</h3><p className="text-xs text-[var(--color-muted)]">Messages and clues revealed by your DM</p></div>
    {items.length === 0 ? <div className="j-card py-10 text-center text-sm italic text-[var(--color-muted)]">No handouts revealed yet.</div> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <button key={item.id} className="j-card text-left" onClick={() => openItem(item)}>{item.signed_url && <img src={item.signed_url} alt="" className="mb-2 h-32 w-full rounded object-cover"/>}<div className="text-[10px] uppercase text-[var(--color-muted)]">{TYPE_LABELS[item.handout_type] ?? item.handout_type}{item.recipient_ids?.length ? " · just for you" : ""}{puzzles[item.id] ? (puzzles[item.id].solved ? <> · <CircleCheckIcon aria-hidden="true" className="j-ico" /> solved</> : <> · <LockIcon aria-hidden="true" className="j-ico" /> puzzle</>) : ""}</div><div className="j-h text-lg">{item.title}</div></button>)}</div>}
    {open && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.84)] p-3" role="dialog" aria-modal="true" aria-label={open.title} onClick={() => setOpen(null)}>{open.image_url ? <div className="j-page relative flex h-[92vh] w-full max-w-5xl flex-col gap-2 p-3" onClick={(e) => e.stopPropagation()}><div className="flex items-center gap-2"><div className="j-h text-lg flex-1 min-w-0 truncate">{open.title}</div><button className="j-btn j-btn-ghost j-icon-btn" onClick={() => setOpen(null)} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>{open.signed_url ? <ZoomableImage src={open.signed_url} alt={open.title}/> : <div className="j-card">Picture unavailable.</div>}{open.content && <p className="whitespace-pre-wrap text-sm" style={{ fontFamily: "var(--font-fell)" }}>{open.content}</p>}</div> : <div className="j-page max-h-[88vh] w-full max-w-2xl overflow-y-auto p-7" onClick={(e) => e.stopPropagation()}><div className="flex items-center"><div className="j-h text-2xl flex-1">{open.title}</div><button className="j-btn j-btn-ghost j-icon-btn" onClick={() => setOpen(null)} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div><div className="j-divider-ornate my-4">✦</div><div className="whitespace-pre-wrap text-base leading-8" style={{ fontFamily: "var(--font-fell)" }}>{open.content}</div>{puzzles[open.id] && <div className="mt-4"><PlayerPuzzleBox puzzle={puzzles[open.id]} onSolved={() => { void reloadPuzzles(); void load(); }} /></div>}</div>}</div>}
  </section>;
}