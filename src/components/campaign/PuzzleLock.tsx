import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { cleanCode, type PuzzleDraft, type PuzzleKind } from "@/lib/puzzle";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp } from "@/lib/dbReady";
import { CircleCheckIcon, LightbulbIcon, LockIcon } from "lucide-react";

const db = supabase as any;

export type DmLock = { handout_id: string; kind: PuzzleKind; answers: string[]; hint: string | null; unlocks_handout_id: string | null; solved_at: string | null; solved_by_name: string | null };
export type PlayerPuzzle = { handout_id: string; kind: PuzzleKind; hint: string | null; solved: boolean; solved_by_name: string | null; my_tries: number; answer_length: number | null };

/** The DM's puzzle locks for a campaign, plus how many guesses each has had. */
export function useDmLocks(campaignId: string) {
  const [locks, setLocks] = useState<Record<string, DmLock>>({});
  const [guesses, setGuesses] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(true);
  const load = useCallback(async () => {
    const [l, g] = await Promise.all([
      db.from("handout_locks").select("handout_id,kind,answers,hint,unlocks_handout_id,solved_at,solved_by_name").eq("campaign_id", campaignId),
      db.from("handout_guesses").select("handout_id").eq("campaign_id", campaignId).limit(2000),
    ]);
    if (isNotSetUp(l.error)) { setReady(false); return; }
    setReady(true);
    const map: Record<string, DmLock> = {};
    ((l.data ?? []) as DmLock[]).forEach((x) => { map[x.handout_id] = x; });
    setLocks(map);
    const counts: Record<string, number> = {};
    ((g.data ?? []) as { handout_id: string }[]).forEach((x) => { counts[x.handout_id] = (counts[x.handout_id] ?? 0) + 1; });
    setGuesses(counts);
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`locks-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "handout_locks", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "handout_guesses", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [campaignId, load]);
  return { locks, guesses, ready, reload: load };
}

/** Save or remove the lock on a handout. Returns an error message, or "" when it worked. */
export async function saveLock(campaignId: string, handoutId: string, draft: PuzzleDraft, answers: string[], had: boolean): Promise<string> {
  if (!draft.enabled) {
    if (!had) return "";
    const { error } = await db.from("handout_locks").delete().eq("handout_id", handoutId);
    return error ? friendlyError(error, "remove the puzzle") : "";
  }
  const row = {
    handout_id: handoutId, campaign_id: campaignId, kind: draft.kind, answers,
    hint: draft.hint.trim().slice(0, 500) || null, unlocks_handout_id: draft.unlocks || null,
  };
  const { error } = had
    ? await db.from("handout_locks").update(row).eq("handout_id", handoutId)
    : await db.from("handout_locks").insert(row);
  if (isNotSetUp(error)) return "Puzzle handouts need a small database update before they can save. The handout itself was saved.";
  return error ? friendlyError(error, "save the puzzle") : "";
}

/** Puzzle settings inside the handout editor. */
export function PuzzleFields({ value, onChange, others, ready }: { value: PuzzleDraft; onChange: (d: PuzzleDraft) => void; others: { id: string; title: string; is_revealed: boolean }[]; ready: boolean }) {
  const set = (patch: Partial<PuzzleDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="space-y-2 text-xs text-[var(--color-muted)]">
    <legend>Puzzle lock</legend>
    <label className="flex items-center gap-2"><input type="checkbox" checked={value.enabled} onChange={(e) => set({ enabled: e.target.checked })} disabled={!ready} /> <LockIcon aria-hidden="true" className="j-ico" /> Players must solve this to open the next clue{!ready && " (needs a database update)"}</label>
    {value.enabled && <>
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-1"><input type="radio" checked={value.kind === "answer"} onChange={() => set({ kind: "answer" })} /> Riddle (typed answer)</label>
        <label className="flex items-center gap-1"><input type="radio" checked={value.kind === "code"} onChange={() => set({ kind: "code", answers: cleanCode(value.answers.split("\n")[0] ?? "") })} /> Lock code (digits)</label>
      </div>
      {value.kind === "answer"
        ? <label className="block">Right answers, one per line. Case, spaces and punctuation don't matter.<textarea className="j-textarea mt-1" rows={3} value={value.answers} maxLength={2200} onChange={(e) => set({ answers: e.target.value })} placeholder={"A shadow\nShadow"} /></label>
        : <label className="block">The code<input inputMode="numeric" className="j-input mt-1" value={value.answers} onChange={(e) => set({ answers: cleanCode(e.target.value) })} placeholder="4271" /></label>}
      <label className="block">Hint players can open (optional)<input className="j-input mt-1" value={value.hint} maxLength={500} onChange={(e) => set({ hint: e.target.value })} /></label>
      <label className="block">When solved, reveal<select className="j-input mt-1" value={value.unlocks} onChange={(e) => set({ unlocks: e.target.value })}>
        <option value="">Nothing (just mark it solved)</option>
        {others.map((h) => <option key={h.id} value={h.id}>{h.title}{h.is_revealed ? " (already revealed)" : ""}</option>)}
      </select></label>
      <div>The answers stay on the server. Players never see them; they only see if a guess was right.</div>
    </>}
  </fieldset>;
}

/** The DM's view of a lock on a handout card. */
export function DmLockBadge({ lock, tries, unlockTitle, onReset }: { lock: DmLock; tries: number; unlockTitle?: string; onReset: () => void }) {
  return <div className="text-xs rounded border border-[var(--color-gold-dim,#6b5a2e)] p-2 space-y-1">
    <div>{lock.solved_at ? <><CircleCheckIcon aria-hidden="true" className="j-ico" /> Solved by <b>{lock.solved_by_name ?? "a player"}</b></> : <><LockIcon aria-hidden="true" className="j-ico" /> {lock.kind === "code" ? "Code lock" : "Riddle"} · not solved yet</>} · {tries} guess{tries === 1 ? "" : "es"}</div>
    <div className="text-[var(--color-muted)]">Answer: {lock.answers.join(" / ")}{unlockTitle ? ` · opens “${unlockTitle}”` : ""}</div>
    {lock.solved_at && <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={onReset}>Lock it again</button>}
  </div>;
}

/** Players: load the puzzles on handouts they can see (never the answers). */
export function usePlayerPuzzles(campaignIds: string[]) {
  const [puzzles, setPuzzles] = useState<Record<string, PlayerPuzzle>>({});
  const key = campaignIds.join(",");
  const load = useCallback(async () => {
    if (!campaignIds.length) { setPuzzles({}); return; }
    const { data, error } = await db.rpc("handout_puzzles", { _campaign_ids: campaignIds });
    if (error) return;
    const map: Record<string, PlayerPuzzle> = {};
    ((data ?? []) as PlayerPuzzle[]).forEach((p) => { map[p.handout_id] = p; });
    setPuzzles(map);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { void load(); }, [load]);
  return { puzzles, reload: load };
}

/** Where a player types their guess. */
export function PlayerPuzzleBox({ puzzle, onSolved }: { puzzle: PlayerPuzzle; onSolved: (unlocked: string | null) => void }) {
  const [guess, setGuess] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [shake, setShake] = useState(0);
  if (puzzle.solved) return <div className="j-card text-sm"><CircleCheckIcon aria-hidden="true" className="j-ico" /> Solved{puzzle.solved_by_name ? ` by ${puzzle.solved_by_name}` : ""}.</div>;
  async function tryIt() {
    if (!guess.trim() || busy) return;
    setBusy(true); setMsg(null);
    const { data, error } = await db.rpc("solve_handout", { _handout_id: puzzle.handout_id, _guess: guess });
    setBusy(false);
    if (error) { setMsg({ tone: "bad", text: friendlyError(error, "check that answer") }); return; }
    if (data?.correct) {
      setMsg({ tone: "good", text: data.already ? `Already solved${data.solved_by ? ` by ${data.solved_by}` : ""}.` : data.unlocked ? `Right! “${data.unlocked}” is now in your handouts.` : "Right! The puzzle is solved." });
      onSolved(data.unlocked ?? null);
    } else {
      setMsg({ tone: "bad", text: "Not quite. Try again." });
      setShake((n) => n + 1);
    }
  }
  const isCode = puzzle.kind === "code";
  return <div className="j-card space-y-2" aria-label="Solve the puzzle">
    <div className="j-h"><LockIcon aria-hidden="true" className="j-ico" /> {isCode ? "Enter the code" : "Your answer"}</div>
    <div key={shake} className={shake ? "j-shake flex gap-2" : "flex gap-2"}>
      <input className="j-input flex-1" value={guess} inputMode={isCode ? "numeric" : "text"} maxLength={isCode ? (puzzle.answer_length ?? 12) : 200}
        placeholder={isCode && puzzle.answer_length ? "•".repeat(puzzle.answer_length) : "Type your answer"}
        onChange={(e) => setGuess(isCode ? cleanCode(e.target.value) : e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") void tryIt(); }} aria-label={isCode ? "Code" : "Answer"} />
      <button className="j-btn" disabled={busy || !guess.trim()} onClick={() => void tryIt()}>{busy ? "…" : "Try"}</button>
    </div>
    {msg && <div className={`text-sm ${msg.tone === "good" ? "j-glow-text" : "text-[var(--color-blood)]"}`} role="status">{msg.text}</div>}
    <div className="flex items-center gap-3 text-xs text-[var(--color-muted)]">
      {puzzle.hint && (showHint ? <span><LightbulbIcon aria-hidden="true" className="j-ico" /> {puzzle.hint}</span> : <button className="underline" onClick={() => setShowHint(true)}>Show hint</button>)}
      {puzzle.my_tries > 0 && <span className="ml-auto">Your guesses so far: {puzzle.my_tries}</span>}
    </div>
  </div>;
}
