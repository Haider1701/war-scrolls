import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { ChatMessageBody } from "@/components/chat/ChatMedia";

const db = supabase as any;

export type Whisper = { id: string; campaign_id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };

/** True when the error means the DM tools migration (0010) hasn't been applied yet. */
export const isMissingTable = (err: any) =>
  !!err && (err.code === "42P01" || err.code === "PGRST205" || err.code === "PGRST202" || /campaign_whispers|campaign_prep_items|campaign_random_tables|world_calendar|mark_whispers_read/.test(err.message ?? ""));

/**
 * A private conversation between the DM and one player in one campaign.
 * Only the two of them can read it (enforced by the database).
 */
export function WhisperThread({ campaignId, userId, otherUserId, otherName }: {
  campaignId: string; userId: string; otherUserId: string; otherName: string;
}) {
  const [items, setItems] = useState<Whisper[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await db.from("campaign_whispers").select("*")
      .eq("campaign_id", campaignId)
      .or(`and(sender_id.eq.${userId},recipient_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},recipient_id.eq.${userId})`)
      .order("created_at", { ascending: true }).limit(200);
    if (err) { setNeedsUpdate(isMissingTable(err)); if (!isMissingTable(err)) setError("Couldn't load whispers. Try again in a moment."); setItems([]); return; }
    setItems(data ?? []);
    if ((data ?? []).some((w: Whisper) => w.recipient_id === userId && !w.read_at)) {
      db.rpc("mark_whispers_read", { _campaign_id: campaignId, _from: otherUserId });
    }
  }, [campaignId, userId, otherUserId]);

  useEffect(() => {
    load();
    const ch = supabase.channel(`whispers-${campaignId}-${otherUserId}-${crypto.randomUUID()}`)
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "campaign_whispers", filter: `campaign_id=eq.${campaignId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [campaignId, otherUserId, load]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [items?.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim().slice(0, 2000);
    if (!body || sending) return;
    setSending(true); setError(null);
    const { data, error: err } = await db.from("campaign_whispers")
      .insert({ campaign_id: campaignId, recipient_id: otherUserId, body }).select().single();
    setSending(false);
    if (err) { setError("That whisper didn't send. Check your connection and try again."); return; }
    setDraft("");
    setItems((cur) => (cur && !cur.some((w) => w.id === data.id) ? [...cur, data] : cur));
  }

  if (needsUpdate) return <p className="text-sm italic text-[var(--color-muted)]">Whispers need a small database update before they can be used.</p>;
  if (items === null) return <p className="text-sm italic text-[var(--color-muted)]">Listening for whispers…</p>;

  return (
    <div className="space-y-3">
      <div className="max-h-80 overflow-y-auto space-y-2 pr-1" aria-live="polite">
        {items.length === 0 && <p className="text-sm italic text-[var(--color-muted)]">No whispers with {otherName} yet. Only the two of you can see what's written here.</p>}
        {items.map((w) => {
          const mine = w.sender_id === userId;
          return (
            <div key={w.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${mine ? "ml-auto bg-[rgba(255,106,0,0.18)] border border-[rgba(255,106,0,0.35)]" : "bg-black/30 border border-[rgba(255,255,255,0.08)]"}`}>
              <div className="whitespace-pre-wrap break-words"><ChatMessageBody body={w.body} /></div>
              <div className="text-[10px] text-[var(--color-muted)] mt-1">
                {mine ? "You" : otherName} · {new Date(w.created_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}{mine && w.read_at ? " · read" : ""}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
      <form className="flex gap-2" onSubmit={send}>
        <label className="sr-only" htmlFor={`whisper-${otherUserId}`}>Whisper to {otherName}</label>
        <textarea id={`whisper-${otherUserId}`} className="j-input flex-1 min-h-[48px]" rows={2} maxLength={2000}
          placeholder={`Whisper to ${otherName}…`} value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(e as any); } }} />
        <button type="submit" className="j-btn min-h-[48px]" disabled={!draft.trim() || sending}>{sending ? "Sending…" : "Send"}</button>
      </form>
    </div>
  );
}
