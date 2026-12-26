import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import { ANSWER_LABELS, bestOption, calendarLink, cleanOptions, formatSessionTime, localToIso, MAX_OPTIONS, sameTime, tallyPoll, type ScheduleAnswer } from "@/lib/schedule";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { friendlyError } from "@/lib/friendlyError";
import { useToast } from "@/components/Toast";
import { notifyDiscord } from "@/lib/discordClient";
import { CalendarDaysIcon, CalendarIcon, CheckIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";

const db = supabase as any;

type Poll = { id: string; campaign_id: string; title: string; note: string | null; options: string[]; chosen_at: string | null; closed: boolean; created_at: string };
type Vote = { poll_id: string; campaign_id: string; user_id: string; voter_name: string | null; answers: number[] };

const ANSWER_STYLE: Record<ScheduleAnswer, string> = { 2: "✓", 1: "~", 0: "✗" };

/** Group picks a game day: the DM proposes times, everyone says can / maybe / can't, the DM picks one. */
export function SessionScheduler({ campaignId, userId, isDm, myName, campaignName }: { campaignId: string; userId: string; isDm: boolean; myName: string; campaignName?: string }) {
  const [polls, setPolls] = useState<Poll[]>([]);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [error, setError] = useState("");
  const [notReady, setNotReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    const [p, v] = await Promise.all([
      db.from("campaign_session_polls").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(20),
      db.from("campaign_session_votes").select("*").eq("campaign_id", campaignId),
    ]);
    if (isNotSetUp(p.error) || isNotSetUp(v.error)) { setNotReady(true); setLoaded(true); return; }
    if (p.error || v.error) { setError(friendlyError(p.error ?? v.error, "load the schedule")); setLoaded(true); return; }
    setError(""); setNotReady(false);
    setPolls((p.data ?? []) as Poll[]); setVotes((v.data ?? []) as Vote[]); setLoaded(true);
  }, [campaignId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`schedule-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_session_polls", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_session_votes", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [campaignId, load]);

  async function answer(poll: Poll, index: number, value: ScheduleAnswer) {
    const mine = votes.find((v) => v.poll_id === poll.id && v.user_id === userId);
    const answers = mine && mine.answers.length === poll.options.length ? [...mine.answers] : poll.options.map(() => -1);
    answers[index] = value;
    // Show it at once; the live update confirms it.
    setVotes((list) => [...list.filter((v) => !(v.poll_id === poll.id && v.user_id === userId)), { poll_id: poll.id, campaign_id: campaignId, user_id: userId, voter_name: myName, answers }]);
    const { error: e } = await db.from("campaign_session_votes").upsert(
      { poll_id: poll.id, campaign_id: campaignId, user_id: userId, voter_name: myName.slice(0, 80), answers, updated_at: new Date().toISOString() },
      { onConflict: "poll_id,user_id" },
    );
    if (e) { setError(friendlyError(e, "save your answer")); void load(); }
  }

  async function pick(poll: Poll, iso: string | null) {
    const { error: e } = await db.from("campaign_session_polls").update({ chosen_at: iso, closed: iso !== null }).eq("id", poll.id);
    if (e) setError(friendlyError(e, "pick that time")); else {
      toast(iso ? `Next session set: ${formatSessionTime(iso)}` : "Poll opened again");
      if (iso && isDm) notifyDiscord(campaignId, "picked", poll.id, toast);
      void load();
    }
  }

  async function remove(poll: Poll) {
    if (!window.confirm(`Delete the poll “${poll.title}”?`)) return;
    const { error: e } = await db.from("campaign_session_polls").delete().eq("id", poll.id);
    if (e) setError(friendlyError(e, "delete the poll")); else void load();
  }

  const nextSession = polls.find((p) => p.chosen_at && new Date(p.chosen_at).getTime() > Date.now() - 6 * 3600_000);

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl"><CalendarDaysIcon aria-hidden="true" className="j-ico" /> {campaignName ? `${campaignName}: ` : ""}Next Session</h3><p className="text-xs text-[var(--color-muted)]">{isDm ? "Suggest a few times. Everyone answers, then you pick one." : "Tell your group which times work for you. Times show in your own time zone."}</p></div>
      {isDm && !notReady && <button className="j-btn" onClick={() => setCreating(true)}><PlusIcon aria-hidden="true" className="j-ico" /> Suggest times</button>}
    </div>
    {notReady && <div className="j-card text-sm text-[var(--color-muted)]">{NOT_SET_UP}</div>}
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {nextSession?.chosen_at && <div className="j-card flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><div className="text-[10px] uppercase text-[var(--color-muted)]">Next session</div><div className="j-h text-lg j-glow-text">{formatSessionTime(nextSession.chosen_at)}</div><div className="text-xs text-[var(--color-muted)]">{nextSession.title}</div></div>
      <a className="j-btn j-btn-ghost !py-1 text-xs" href={calendarLink(`${campaignName ?? "D&D"}: ${nextSession.title}`, nextSession.chosen_at)} target="_blank" rel="noreferrer"><CalendarIcon aria-hidden="true" className="j-ico" /> Add to Google Calendar</a>
    </div>}
    {loaded && !notReady && polls.length === 0 && <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">{isDm ? "No date polls yet. Suggest a few times to get started." : "No date poll yet. Your DM will suggest some times."}</div>}
    {polls.map((poll) => <PollCard key={poll.id} poll={poll} votes={votes.filter((v) => v.poll_id === poll.id)} userId={userId} isDm={isDm} onAnswer={answer} onPick={pick} onRemove={remove} />)}
    {creating && <NewPollDialog campaignId={campaignId} onClose={() => setCreating(false)} onCreated={(pollId) => { setCreating(false); void load(); toast("Times sent to your group"); if (pollId) notifyDiscord(campaignId, "poll", pollId, toast); }} />}
  </section>;
}

function PollCard({ poll, votes, userId, isDm, onAnswer, onPick, onRemove }: {
  poll: Poll; votes: Vote[]; userId: string; isDm: boolean;
  onAnswer: (poll: Poll, index: number, v: ScheduleAnswer) => void; onPick: (poll: Poll, iso: string | null) => void; onRemove: (poll: Poll) => void;
}) {
  const tallies = useMemo(() => tallyPoll(poll.options.length, votes), [poll.options.length, votes]);
  const best = bestOption(tallies);
  const mine = votes.find((v) => v.user_id === userId);
  const open = !poll.closed;
  return <article className="j-card space-y-3">
    <div className="flex flex-wrap items-start gap-2">
      <div className="flex-1 min-w-0"><div className="text-[10px] uppercase text-[var(--color-muted)]">{poll.chosen_at ? "Time picked" : open ? `Open · ${votes.length} answered` : "Closed"}</div><h4 className="j-h text-lg break-words">{poll.title}</h4>{poll.note && <p className="text-sm whitespace-pre-wrap">{poll.note}</p>}</div>
      {isDm && poll.chosen_at && <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={() => onPick(poll, null)}>Reopen</button>}
      {isDm && <button className="j-btn j-btn-ghost !py-1 text-xs j-icon-btn" onClick={() => onRemove(poll)} aria-label={`Delete poll ${poll.title}`}><Trash2Icon aria-hidden="true" className="j-ico" /></button>}
    </div>
    <ul className="space-y-2">
      {poll.options.map((iso, i) => {
        const t = tallies[i];
        const chosen = sameTime(poll.chosen_at, iso);
        const myAnswer = mine?.answers[i];
        const names = (want: number) => votes.filter((v) => v.answers[i] === want).map((v) => v.voter_name || "Someone");
        return <li key={iso} className={`rounded-lg border px-3 py-2 ${chosen ? "border-[var(--color-ember)] bg-[rgba(255,106,0,.12)]" : "border-[rgba(255,106,0,.18)]"}`}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[10rem]">
              <div className="font-semibold">{formatSessionTime(iso)}{chosen && <span className="ml-2 text-xs j-glow-text">★ Picked</span>}{!poll.chosen_at && best === i && votes.length > 0 && <span className="ml-2 text-[10px] uppercase text-[var(--color-flame)]">Best so far</span>}</div>
              <div className="text-xs text-[var(--color-muted)]" title={`Can: ${names(2).join(", ") || "nobody"} · Maybe: ${names(1).join(", ") || "nobody"} · Can't: ${names(0).join(", ") || "nobody"}`}><CheckIcon aria-hidden="true" className="j-ico" /> {t.yes} · ~ {t.maybe} · <XIcon aria-hidden="true" className="j-ico" /> {t.no}{names(0).length > 0 && <> · can't: {names(0).join(", ")}</>}</div>
            </div>
            {open && <div className="flex gap-1" role="group" aria-label={`Your answer for ${formatSessionTime(iso)}`}>
              {([2, 1, 0] as ScheduleAnswer[]).map((v) => <button key={v} className={`j-btn !py-1 !px-2 text-xs ${myAnswer === v ? "" : "j-btn-ghost"}`} aria-pressed={myAnswer === v} onClick={() => onAnswer(poll, i, v)}>{ANSWER_STYLE[v]} {ANSWER_LABELS[v]}</button>)}
            </div>}
            {isDm && open && <button className="j-btn !py-1 !px-2 text-xs" onClick={() => onPick(poll, iso)}>Pick this</button>}
          </div>
        </li>;
      })}
    </ul>
  </article>;
}

function NewPollDialog({ campaignId, onClose, onCreated }: { campaignId: string; onClose: () => void; onCreated: (pollId: string | null) => void }) {
  const [title, setTitle] = useState("Next session");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<{ date: string; time: string }[]>([{ date: "", time: "19:00" }, { date: "", time: "19:00" }, { date: "", time: "19:00" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = cleanOptions(rows.map((r) => localToIso(r.date, r.time)).filter((x): x is string => !!x));
  async function create() {
    if (!title.trim() || options.length === 0) return;
    setBusy(true); setError("");
    const { data: created, error: e } = await db.from("campaign_session_polls").insert({ campaign_id: campaignId, title: title.trim().slice(0, 120), note: note.trim() || null, options }).select("id").maybeSingle();
    setBusy(false);
    if (e) setError(isNotSetUp(e) ? NOT_SET_UP : friendlyError(e, "send the times")); else onCreated((created as { id?: string } | null)?.id ?? null);
  }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Suggest session times">
    <div className="j-page w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">Suggest times</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <label className="block text-xs text-[var(--color-muted)]">Title<input className="j-input mt-1" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="block text-xs text-[var(--color-muted)]">Note (optional)<textarea className="j-textarea mt-1" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Session 5, about 3 hours, on Discord" /></label>
      <div className="space-y-2">
        <div className="text-xs text-[var(--color-muted)]">Times (your time zone). Players see them in theirs.</div>
        {rows.map((r, i) => <div key={i} className="flex gap-2 items-center">
          <input type="date" className="j-input flex-1 min-w-0" aria-label={`Date ${i + 1}`} value={r.date} onChange={(e) => setRows((x) => x.map((y, j) => j === i ? { ...y, date: e.target.value } : y))} />
          <input type="time" className="j-input w-36 shrink-0" aria-label={`Time ${i + 1}`} value={r.time} onChange={(e) => setRows((x) => x.map((y, j) => j === i ? { ...y, time: e.target.value } : y))} />
          <button className="j-btn j-btn-ghost !px-2 j-icon-btn" aria-label={`Remove time ${i + 1}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} disabled={rows.length <= 1}><XIcon aria-hidden="true" className="j-ico" /></button>
        </div>)}
        {rows.length < MAX_OPTIONS && <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={() => setRows((x) => [...x, { date: x[x.length - 1]?.date ?? "", time: x[x.length - 1]?.time ?? "19:00" }])}><PlusIcon aria-hidden="true" className="j-ico" /> Add another time</button>}
      </div>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !title.trim() || options.length === 0} onClick={() => void create()}>{busy ? "Sending…" : `Send ${options.length || ""} time${options.length === 1 ? "" : "s"}`}</button></div>
    </div>
  </div>;
}

/** Player side: one scheduler per campaign this character is in. */
export function PlayerScheduler({ campaignIds, userId, myName }: { campaignIds: string[]; userId: string; myName: string }) {
  const names = useCampaignNames(campaignIds);
  return <div className="space-y-8">{campaignIds.map((id) => <SessionScheduler key={id} campaignId={id} userId={userId} isDm={false} myName={myName} campaignName={campaignIds.length > 1 ? names[id] : undefined} />)}</div>;
}

/** Campaign names by id, for headings when a character is in more than one. */
export function useCampaignNames(campaignIds: string[]): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  const key = campaignIds.join(",");
  useEffect(() => {
    if (!campaignIds.length) return;
    let alive = true;
    void db.from("campaigns").select("id,name").in("id", campaignIds).then(({ data }: any) => {
      if (alive) setNames(Object.fromEntries((data ?? []).map((c: { id: string; name: string }) => [c.id, c.name])));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return names;
}
