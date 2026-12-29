import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { useToast } from "@/components/Toast";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import {
  MAX_MESSAGE, PARTY, chatName, cleanMessage, mergeById, personLabel, readLastSeen, threadWith, unreadParty, unreadWhispers,
  whisperTargets, writeLastSeen,
  type ChatPerson, type ConversationKey, type PartyMessage, type WhisperMessage,
} from "@/lib/partyChat";
import { BeerIcon, EyeOffIcon, MailIcon, MessageSquareIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";
import { AttachButton, ChatMessageBody, EmojiButton, GifButton, removeChatFile } from "@/components/chat/ChatMedia";
import { insertAt, messagePreview } from "@/lib/chatMedia";

const db = supabase as any;
const PAGE = 200;

function timeOf(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
}

/** Party messages and my secret messages for one campaign, kept live. */
function useCampaignChat(campaignId: string, userId: string) {
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [party, setParty] = useState<PartyMessage[]>([]);
  const [whispers, setWhispers] = useState<WhisperMessage[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "off" | "error">("loading");
  const peopleRef = useRef<ChatPerson[]>([]);
  peopleRef.current = people;

  const loadPeople = useCallback(async () => {
    const { data } = await db.rpc("campaign_chat_people", { _campaign_id: campaignId });
    if (data) setPeople(data as ChatPerson[]);
  }, [campaignId]);

  const load = useCallback(async () => {
    const [p, m, w] = await Promise.all([
      db.rpc("campaign_chat_people", { _campaign_id: campaignId }),
      db.from("campaign_chat_messages").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(PAGE),
      db.from("campaign_whispers").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(PAGE * 2),
    ]);
    const err = p.error || m.error || w.error;
    if (err) { setState(isNotSetUp(err) ? "off" : "error"); return; }
    setPeople((p.data ?? []) as ChatPerson[]);
    // Messages posted in a chat lobby channel live there; this is the general table.
    setParty(mergeById([], ((m.data ?? []) as PartyMessage[]).filter((x: any) => !x.channel_id)));
    setWhispers(mergeById([], (w.data ?? []) as WhisperMessage[], PAGE * 2));
    setState("ready");
  }, [campaignId]);

  useEffect(() => { setState("loading"); void load(); }, [load]);

  useEffect(() => {
    // Row level security also applies to live updates: each person only receives what they may read.
    const ch = supabase.channel(`party-chat-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes" as any, { event: "INSERT", schema: "public", table: "campaign_chat_messages", filter: `campaign_id=eq.${campaignId}` },
        (payload: any) => {
          const row = payload.new as PartyMessage;
          if ((row as any)?.channel_id) return;
          if (row?.id) setParty((cur) => mergeById(cur, [row]));
          // Someone new joined: fetch the names again.
          if (row?.sender_id && !peopleRef.current.some((x) => x.user_id === row.sender_id)) void loadPeople();
        })
      .on("postgres_changes" as any, { event: "DELETE", schema: "public", table: "campaign_chat_messages" },
        (payload: any) => { const id = payload.old?.id; if (id) setParty((cur) => cur.filter((x) => x.id !== id)); })
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "campaign_whispers", filter: `campaign_id=eq.${campaignId}` },
        (payload: any) => {
          if (payload.eventType === "DELETE") { const id = payload.old?.id; if (id) setWhispers((cur) => cur.filter((x) => x.id !== id)); return; }
          const row = payload.new as WhisperMessage;
          if (row?.id && (row.sender_id === userId || row.recipient_id === userId)) setWhispers((cur) => mergeById(cur, [row], PAGE * 2));
          if (row?.sender_id && !peopleRef.current.some((x) => x.user_id === row.sender_id)) void loadPeople();
        })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, userId]);

  return { people, party, whispers, state, setParty, setWhispers, reload: load };
}

/**
 * The campaign's chat: one party conversation everyone in the campaign reads,
 * plus a secret conversation with each other person. Secret messages can only be
 * read by the two people in them, DM included (checked by the database).
 */
export function PartyChat({ campaignId, userId, isDm, secretsOnly = false }: { campaignId: string; userId: string; isDm: boolean; secretsOnly?: boolean }) {
  const { people, party, whispers, state, setParty, setWhispers, reload } = useCampaignChat(campaignId, userId);
  const [open, setOpen] = useState<ConversationKey>(PARTY);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [lastSeen, setLastSeen] = useState<string | null>(null);
  const toast = useToast();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const byId = useMemo(() => new Map(people.map((p) => [p.user_id, p])), [people]);
  const targets = useMemo(() => whisperTargets(people, userId), [people, userId]);
  const unread = useMemo(() => unreadWhispers(whispers, userId), [whispers, userId]);
  const partyUnread = unreadParty(party, userId, lastSeen);

  // In the chat lobby the party table is a channel of its own, so only secret conversations show here.
  useEffect(() => {
    if (secretsOnly && open === PARTY && targets[0]) setOpen(targets[0].user_id);
  }, [secretsOnly, open, targets]);

  useEffect(() => { setLastSeen(readLastSeen(campaignId, userId)); }, [campaignId, userId]);

  // Opening a conversation marks it read.
  useEffect(() => {
    if (state !== "ready") return;
    if (open === PARTY) {
      const newest = party[party.length - 1]?.created_at;
      if (newest && newest !== lastSeen) { writeLastSeen(campaignId, userId, newest); setLastSeen(newest); }
      return;
    }
    if (unread[open]) {
      void db.rpc("mark_whispers_read", { _campaign_id: campaignId, _from: open }).then(() => {
        const now = new Date().toISOString();
        setWhispers((cur) => cur.map((w) => (w.recipient_id === userId && w.sender_id === open && !w.read_at ? { ...w, read_at: now } : w)));
      });
    }
  }, [open, party, unread, state, campaignId, userId, lastSeen, setWhispers]);

  const shown: (PartyMessage | WhisperMessage)[] = open === PARTY ? party : threadWith(whispers, userId, open);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [shown.length, open]);

  const other = open === PARTY ? undefined : byId.get(open);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = cleanMessage(draft);
    if (!body || sending) return;
    if (await post(body)) setDraft("");
  }

  function addEmoji(emoji: string) {
    const el = inputRef.current;
    const next = insertAt(draft, emoji, el?.selectionStart, el?.selectionEnd);
    if (next.value.length > MAX_MESSAGE) return;
    setDraft(next.value);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(next.cursor, next.cursor); });
  }

  /** Sends one message to the open conversation; true when it was saved. */
  async function post(body: string): Promise<boolean> {
    if (sending) return false;
    setSending(true);
    const res = open === PARTY
      ? await db.from("campaign_chat_messages").insert({ campaign_id: campaignId, body }).select().single()
      : await db.from("campaign_whispers").insert({ campaign_id: campaignId, recipient_id: open, body }).select().single();
    setSending(false);
    if (res.error) { toast(friendlyError(res.error, "send that message")); return false; }
    if (open === PARTY) setParty((cur) => mergeById(cur, [res.data as PartyMessage]));
    else setWhispers((cur) => mergeById(cur, [res.data as WhisperMessage], PAGE * 2));
    return true;
  }

  async function remove(m: PartyMessage | WhisperMessage) {
    const table = open === PARTY ? "campaign_chat_messages" : "campaign_whispers";
    const { error } = await db.from(table).delete().eq("id", m.id);
    if (error) { toast(friendlyError(error, "delete that message")); return; }
    void removeChatFile(m.body);
    if (open === PARTY) setParty((cur) => cur.filter((x) => x.id !== m.id));
    else setWhispers((cur) => cur.filter((x) => x.id !== m.id));
  }

  if (state === "loading") return <div className="py-8 text-center text-[var(--color-muted)]">Opening the chat…</div>;
  if (state === "off") return <div className="text-sm italic text-[var(--color-muted)]">Party chat: {NOT_SET_UP}</div>;
  if (state === "error") {
    return (
      <div className="j-card space-y-2 text-sm">
        <p>Couldn't load the chat. Check your connection.</p>
        <button className="j-btn" onClick={() => void reload()}>Try again</button>
      </div>
    );
  }

  if (secretsOnly && open === PARTY) {
    return (
      <section className="space-y-2" aria-label="Private messages">
        <h3 className="j-h text-xl"><MailIcon aria-hidden="true" className="j-ico" /> Private messages</h3>
        <p className="text-sm italic text-[var(--color-muted)]">No one else has joined this campaign yet.</p>
      </section>
    );
  }

  const convButton = (key: ConversationKey, label: string, count: number, secret: boolean) => (
    <button key={key} type="button" className="j-chip chat-conv" aria-pressed={open === key} onClick={() => setOpen(key)}
      aria-label={`${label}${count ? `, ${count} unread` : ""}`}>
      <span aria-hidden>{secret ? <EyeOffIcon aria-hidden="true" className="j-ico" /> : <BeerIcon aria-hidden="true" className="j-ico" />}</span> <span className="truncate"><GlyphLabel text={label} /></span>
      {count > 0 && <span className="chat-badge" aria-hidden>{count > 99 ? "99+" : count}</span>}
    </button>
  );

  return (
    <section className="space-y-3" aria-label="Party chat">
      <div>
        <h3 className="j-h text-xl">{secretsOnly ? <><MailIcon aria-hidden="true" className="j-ico" /> Private messages</> : <><MessageSquareIcon aria-hidden="true" className="j-ico" /> Party Chat</>}</h3>
        <p className="text-xs text-[var(--color-muted)]">
          {secretsOnly ? "" : "The party table is read by everyone in the campaign. "}<EyeOffIcon aria-hidden="true" className="j-ico" /> Secret messages are read only by the two people in them{isDm ? ", not even by you as DM" : ", not even the DM"}, unless one of them is the DM.
        </p>
      </div>

      <div className="chat-layout">
        <nav className="chat-convs" aria-label="Conversations">
          {!secretsOnly && convButton(PARTY, "Whole party", open === PARTY ? 0 : partyUnread, false)}
          {targets.map((p) => convButton(p.user_id, personLabel(p), unread[p.user_id] ?? 0, true))}
          {targets.length === 0 && <p className="text-xs italic text-[var(--color-muted)] px-1">No one else has joined yet.</p>}
        </nav>

        <div className="j-card chat-pane">
          <div className="text-xs text-[var(--color-muted)] pb-2 mb-2 border-b border-[rgba(255,255,255,0.08)]">
            {open === PARTY ? <><BeerIcon aria-hidden="true" className="j-ico" /> Everyone in the campaign can read this.</> : `Only you and ${personLabel(other)} can read this.`}
          </div>
          <div className="chat-messages" aria-live="polite">
            {shown.length === 0 && (
              <p className="text-sm italic text-[var(--color-muted)]">
                {open === PARTY ? "No party messages yet. Say hello to the table." : `No secret messages with ${chatName(other, people)} yet.`}
              </p>
            )}
            {shown.map((m) => {
              const mine = m.sender_id === userId;
              const who = mine ? "You" : chatName(byId.get(m.sender_id), people);
              const canDelete = mine || (isDm && open === PARTY);
              const read = mine && "read_at" in m && m.read_at;
              return (
                <div key={m.id} className={`chat-bubble ${mine ? "chat-mine" : ""}`}>
                  {!mine && open === PARTY && <div className="chat-who">{who}</div>}
                  <div className="whitespace-pre-wrap break-words"><ChatMessageBody body={m.body} /></div>
                  <div className="chat-meta">
                    {mine ? "You · " : ""}{timeOf(m.created_at)}{read ? " · read" : ""}
                    {canDelete && (
                      <button type="button" className="chat-del" onClick={() => void remove(m)} aria-label={`Delete message: ${messagePreview(m.body, 40)}`}>Delete</button>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
          <form className="flex gap-2 mt-3 items-end" onSubmit={send}>
            <div className="chat-tools">
              <AttachButton campaignId={campaignId} userId={userId} recipientId={open === PARTY ? null : open}
                onSend={post} onError={toast} disabled={sending} />
              <EmojiButton onPick={addEmoji} disabled={sending} />
              <GifButton onSend={post} disabled={sending} />
            </div>
            <label className="sr-only" htmlFor={`chat-${campaignId}`}>{open === PARTY ? "Message the party" : `Secret message to ${chatName(other, people)}`}</label>
            <textarea ref={inputRef} id={`chat-${campaignId}`} className="j-input flex-1 min-h-[48px]" rows={2} maxLength={MAX_MESSAGE}
              placeholder={open === PARTY ? "Message the party…" : `Secret message to ${chatName(other, people)}…`}
              value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <button type="submit" className="j-btn min-h-[48px]" disabled={!draft.trim() || sending}>{sending ? "Sending…" : "Send"}</button>
          </form>
        </div>
      </div>
    </section>
  );
}

/** Pops up a short note for new chat messages while the chat isn't open. */
export function ChatToastWatcher({ campaignIds, userId, paused = false }: { campaignIds: string[]; userId: string; paused?: boolean }) {
  const toast = useToast();
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const key = campaignIds.join(",");
  useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    let ch = supabase.channel(`chat-toasts-${crypto.randomUUID()}`);
    for (const id of ids) {
      ch = ch
        .on("postgres_changes" as any, { event: "INSERT", schema: "public", table: "campaign_chat_messages", filter: `campaign_id=eq.${id}` },
          (payload: any) => {
            const m = payload.new as PartyMessage;
            if (pausedRef.current || !m || m.sender_id === userId) return;
            toast(`New party message: ${messagePreview(m.body, 60)}`);
          })
        .on("postgres_changes" as any, { event: "INSERT", schema: "public", table: "campaign_whispers", filter: `campaign_id=eq.${id}` },
          (payload: any) => {
            const w = payload.new as WhisperMessage;
            if (pausedRef.current || !w || w.recipient_id !== userId) return;
            toast("You have a new secret message in Party Chat.");
          });
    }
    ch.subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [key, userId, toast]);
  return null;
}

/** Player side: the chat of the character's campaign, with a picker when it is in more than one. */
export function PlayerChatTab({
  campaignIds,
  userId,
  renderChat,
}: {
  campaignIds: string[];
  userId: string;
  /** Draws the chat for the picked campaign (the chat lobby); the classic party chat when left out. */
  renderChat?: (campaignId: string) => React.ReactNode;
}) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState<string | null>(campaignIds[0] ?? null);
  const key = campaignIds.join(",");
  useEffect(() => {
    if (!current || !campaignIds.includes(current)) setCurrent(campaignIds[0] ?? null);
    if (campaignIds.length < 2) return;
    let alive = true;
    void db.from("campaigns").select("id,name").in("id", campaignIds).then(({ data }: any) => {
      if (alive) setNames(Object.fromEntries((data ?? []).map((c: any) => [c.id, c.name])));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!current) return <div className="j-empty">Join a campaign to chat with your party.</div>;
  return (
    <div className="space-y-3">
      {campaignIds.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-[var(--color-muted)]">Campaign</span>
          <select className="j-input" value={current} onChange={(e) => setCurrent(e.target.value)}>
            {campaignIds.map((id) => <option key={id} value={id}>{names[id] ?? "Campaign"}</option>)}
          </select>
        </label>
      )}
      {renderChat ? renderChat(current) : <PartyChat key={current} campaignId={current} userId={userId} isDm={false} />}
    </div>
  );
}
