import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { isGuest, requireAccount } from "@/lib/guest";
import { isNotSetUp } from "@/lib/dbReady";
import { chatName, type ChatPerson } from "@/lib/partyChat";
import { NPC_CHAT_LIMIT, NPC_LIMITS, NPC_LINE_MAX, cleanLine, groupThreads } from "@/lib/livingNpcs";
import { MessageCircleIcon, PlusIcon } from "lucide-react";

const db = supabase as any;

type Npc = {
  id: string;
  campaign_id: string;
  name: string;
  role: string;
  public_bio: string;
  portrait_url: string | null;
  visible_to_players: boolean;
  chat_open: boolean;
};
type Mind = { npc_id: string; personality: string; voice: string; knows: string; secrets: string; use_journal: boolean };
type Line = { id: string; npc_id: string; player_user_id: string; speaker: "player" | "npc" | "dm"; body: string; created_at: string };
type HubProps = { campaignId: string; userId: string; isDm: boolean };

const EMPTY_MIND: Omit<Mind, "npc_id"> = { personality: "", voice: "", knows: "", secrets: "", use_journal: true };

function today() { return new Date().toISOString().slice(0, 10); }

/**
 * Living NPCs. The DM gives each NPC a personality, a voice and what they may tell;
 * players then talk with them in character, between sessions too. Every player has a
 * private conversation with each NPC; the DM reads all of them and can step in.
 */
export function LivingNpcs({ campaignId, userId, isDm }: HubProps) {
  const [npcs, setNpcs] = useState<Npc[]>([]);
  const [minds, setMinds] = useState<Record<string, Mind>>({});
  const [state, setState] = useState<"loading" | "ready" | "off" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [talking, setTalking] = useState<{ npcId: string; ownerId: string } | null>(null);
  const [inbox, setInbox] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await db.from("campaign_npcs").select("*").eq("campaign_id", campaignId).order("name");
    if (err) { setState(isNotSetUp(err) ? "off" : "error"); return; }
    setNpcs((data ?? []) as Npc[]);
    if (isDm) {
      const m = await db.from("campaign_npc_minds").select("*").eq("campaign_id", campaignId);
      setMinds(Object.fromEntries(((m.data ?? []) as Mind[]).map((x) => [x.npc_id, x])));
    }
    setState("ready");
  }, [campaignId, isDm]);
  useEffect(() => { setState("loading"); void load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`npcs-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "campaign_npcs", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [campaignId, load]);

  if (state === "off")
    return <div className="j-card text-sm italic text-[var(--color-muted)]">Living NPCs appear once the app's database update is applied.</div>;
  if (state === "error") return <div className="j-card text-sm text-[var(--color-blood)]">Couldn't open the NPCs. Try again in a moment.</div>;

  async function run(p: PromiseLike<{ error: any }>) {
    setError(null);
    const { error: err } = await p;
    if (err) setError("That didn't save. Try again.");
    await load();
    return !err;
  }
  function patch(n: Npc, change: Partial<Npc>) {
    setNpcs((list) => list.map((x) => (x.id === n.id ? { ...x, ...change } : x)));
    void run(db.from("campaign_npcs").update(change).eq("id", n.id));
  }

  const talkingNpc = talking ? npcs.find((n) => n.id === talking.npcId) : undefined;
  if (talking && talkingNpc)
    return <NpcChat npc={talkingNpc} ownerId={talking.ownerId} userId={userId} isDm={isDm} onBack={() => setTalking(null)} />;
  const inboxNpc = inbox ? npcs.find((n) => n.id === inbox) : undefined;
  if (isDm && inboxNpc)
    return <NpcInbox npc={inboxNpc} campaignId={campaignId} onBack={() => setInbox(null)} onOpen={(ownerId) => setTalking({ npcId: inboxNpc.id, ownerId })} />;

  return (
    <section className="space-y-3" aria-label="Living NPCs">
      <h3 className="j-h text-xl">🗣 Living NPCs</h3>
      <p className="text-xs text-[var(--color-muted)]">
        {isDm
          ? "Give an NPC a personality, a voice and what they're willing to tell. Players can then talk with them in character, between sessions too. You can read every conversation, and secrets are never shared with the AI."
          : "People in your world you can talk with between sessions. Each conversation is private between you and the NPC, and your DM can read it."}
      </p>
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
      {state === "loading" && <p className="text-sm italic text-[var(--color-muted)]">Loading…</p>}
      {state === "ready" && npcs.length === 0 && (
        <div className="j-card py-6 text-center text-sm italic text-[var(--color-muted)]">
          {isDm ? "No living NPCs yet. Add the innkeeper, the rival or the mysterious patron." : "Your DM hasn't introduced anyone to talk with yet."}
        </div>
      )}
      {npcs.map((n) =>
        isDm && editing === n.id ? (
          <NpcEditor
            key={n.id}
            campaignId={campaignId}
            npc={n}
            mind={minds[n.id]}
            onDone={() => { setEditing(null); void load(); }}
            onDelete={() => {
              if (window.confirm(`Delete ${n.name} and every conversation with them?`))
                void run(db.from("campaign_npcs").delete().eq("id", n.id)).then(() => setEditing(null));
            }}
          />
        ) : (
          <article key={n.id} className="j-card space-y-2">
            <div className="flex items-start gap-3">
              {n.portrait_url && <img src={n.portrait_url} alt="" className="h-14 w-14 rounded object-cover" loading="lazy" />}
              <div className="flex-1 min-w-0">
                <h4 className="j-h">
                  {n.name}
                  {isDm && !n.visible_to_players && <span className="ml-2 text-[10px] uppercase text-[var(--color-muted)]">hidden</span>}
                  {isDm && n.visible_to_players && !n.chat_open && <span className="ml-2 text-[10px] uppercase text-[var(--color-muted)]">not talking</span>}
                </h4>
                {n.role && <div className="text-xs text-[var(--color-muted)]">{n.role}</div>}
                {n.public_bio && <p className="text-sm whitespace-pre-wrap mt-1">{n.public_bio}</p>}
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {(isDm || n.chat_open) && (
                <button type="button" className="j-btn min-h-[44px] px-3 text-sm" onClick={() => setTalking({ npcId: n.id, ownerId: userId })}>
                  <MessageCircleIcon aria-hidden="true" className="j-ico" /> {isDm ? "Try talking" : "Talk"}
                </button>
              )}
              {!isDm && !n.chat_open && <span className="text-xs italic text-[var(--color-muted)] self-center">Not taking visitors right now.</span>}
              {isDm && (
                <>
                  <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-sm" onClick={() => setInbox(n.id)}>Conversations</button>
                  <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-sm" onClick={() => setEditing(n.id)}>Edit</button>
                  <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-sm" onClick={() => patch(n, { visible_to_players: !n.visible_to_players })}>
                    {n.visible_to_players ? "Hide from players" : "Show to players"}
                  </button>
                  <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-sm" onClick={() => patch(n, { chat_open: !n.chat_open })}>
                    {n.chat_open ? "Stop conversations" : "Open conversations"}
                  </button>
                </>
              )}
            </div>
          </article>
        ),
      )}
      {isDm && (editing === "new"
        ? <NpcEditor campaignId={campaignId} onDone={() => { setEditing(null); void load(); }} />
        : (
          <button type="button" className="j-btn min-h-[44px]" onClick={() => setEditing("new")}>
            <PlusIcon aria-hidden="true" className="j-ico" /> Add a living NPC
          </button>
        ))}
    </section>
  );
}

/** The DM's form for one NPC: the card players see and the private brief. */
function NpcEditor({ campaignId, npc, mind, onDone, onDelete }: { campaignId: string; npc?: Npc; mind?: Mind; onDone: () => void; onDelete?: () => void }) {
  const [name, setName] = useState(npc?.name ?? "");
  const [role, setRole] = useState(npc?.role ?? "");
  const [bio, setBio] = useState(npc?.public_bio ?? "");
  const [portrait, setPortrait] = useState(npc?.portrait_url ?? "");
  const [m, setM] = useState<Omit<Mind, "npc_id">>(mind ? { ...EMPTY_MIND, ...mind } : EMPTY_MIND);
  const [lore, setLore] = useState<{ id: string; title: string; content: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (npc) return;
    void db.from("lore_pages").select("id,title,content").eq("campaign_id", campaignId).eq("category", "npc").order("title")
      .then(({ data }: { data: { id: string; title: string; content: string }[] | null }) => setLore(data ?? []));
  }, [campaignId, npc]);

  const set = (k: keyof Omit<Mind, "npc_id" | "use_journal">) => (e: { target: { value: string } }) => setM((x) => ({ ...x, [k]: e.target.value }));

  async function save() {
    if (!name.trim()) return;
    setSaving(true); setError(null);
    const url = portrait.trim();
    const card = {
      name: name.trim().slice(0, NPC_LIMITS.name),
      role: role.trim().slice(0, NPC_LIMITS.role),
      public_bio: bio.slice(0, NPC_LIMITS.public_bio),
      portrait_url: /^https:\/\//.test(url) ? url.slice(0, 500) : null,
    };
    const saved = npc
      ? await db.from("campaign_npcs").update(card).eq("id", npc.id).select("id").single()
      : await db.from("campaign_npcs").insert({ ...card, campaign_id: campaignId }).select("id").single();
    if (saved.error || !saved.data) { setSaving(false); setError("That didn't save. Try again."); return; }
    const brief = {
      npc_id: saved.data.id,
      campaign_id: campaignId,
      personality: m.personality.slice(0, NPC_LIMITS.personality),
      voice: m.voice.slice(0, NPC_LIMITS.voice),
      knows: m.knows.slice(0, NPC_LIMITS.knows),
      secrets: m.secrets.slice(0, NPC_LIMITS.secrets),
      use_journal: m.use_journal,
    };
    const b = await db.from("campaign_npc_minds").upsert(brief, { onConflict: "npc_id" });
    setSaving(false);
    if (b.error) { setError("The card saved, but the NPC's personality didn't. Try saving again."); return; }
    onDone();
  }

  return (
    <form className="j-card space-y-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h4 className="j-h">{npc ? `Edit ${npc.name}` : "New living NPC"}</h4>
      {!npc && lore.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-[var(--color-muted)]">Start from a lore page</span>
          <select className="j-input min-h-[44px]" defaultValue="" onChange={(e) => {
            const page = lore.find((p) => p.id === e.target.value);
            if (!page) return;
            setName(page.title.slice(0, NPC_LIMITS.name));
            setBio(page.content.slice(0, NPC_LIMITS.public_bio));
          }}>
            <option value="">Choose…</option>
            {lore.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
      )}
      <p className="text-xs uppercase tracking-wide text-[var(--color-muted)]">Players see</p>
      <input aria-label="Name" className="j-input w-full min-h-[44px]" placeholder="Name" maxLength={NPC_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
      <input aria-label="Who they are" className="j-input w-full min-h-[44px]" placeholder="Who they are, e.g. the miller of Ashford" maxLength={NPC_LIMITS.role} value={role} onChange={(e) => setRole(e.target.value)} />
      <textarea aria-label="What the party knows about them" className="j-input w-full" rows={2} placeholder="What the party knows about them" maxLength={NPC_LIMITS.public_bio} value={bio} onChange={(e) => setBio(e.target.value)} />
      <input aria-label="Portrait link (optional)" className="j-input w-full min-h-[44px]" placeholder="Portrait link, starting with https:// (optional)" maxLength={500} value={portrait} onChange={(e) => setPortrait(e.target.value)} />
      <p className="text-xs uppercase tracking-wide text-[var(--color-muted)] pt-2">Only you see (the AI uses these)</p>
      <textarea aria-label="Personality" className="j-input w-full" rows={2} placeholder="Personality, e.g. grumpy but kind, hates the baron, loves gossip" maxLength={NPC_LIMITS.personality} value={m.personality} onChange={set("personality")} />
      <input aria-label="How they talk" className="j-input w-full min-h-[44px]" placeholder="How they talk, e.g. short sentences, calls everyone 'lad'" maxLength={NPC_LIMITS.voice} value={m.voice} onChange={set("voice")} />
      <textarea aria-label="What they know and will tell" className="j-input w-full" rows={3} placeholder="What they know and will tell if asked. Anything not here, they won't say." maxLength={NPC_LIMITS.knows} value={m.knows} onChange={set("knows")} />
      <label className="flex items-center gap-2 text-sm min-h-[44px]">
        <input type="checkbox" checked={m.use_journal} onChange={(e) => setM((x) => ({ ...x, use_journal: e.target.checked }))} />
        Remembers the party's journal (your last 4 approved entries)
      </label>
      <p className="text-xs uppercase tracking-wide text-[var(--color-muted)] pt-2">Secrets (never given to the AI)</p>
      <textarea aria-label="Secrets" className="j-input w-full" rows={2} placeholder="Your private notes on this NPC. The AI never sees these, so it can't let them slip." maxLength={NPC_LIMITS.secrets} value={m.secrets} onChange={set("secrets")} />
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
      <div className="flex gap-2 justify-end flex-wrap">
        {onDelete && <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-[var(--color-blood)]" onClick={onDelete}>Delete</button>}
        <button type="button" className="j-btn-ghost min-h-[44px] px-3" onClick={onDone}>Cancel</button>
        <button type="submit" className="j-btn min-h-[44px]" disabled={!name.trim() || saving}>{saving ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

/** Every player's conversation with one NPC, for the DM. */
function NpcInbox({ npc, campaignId, onBack, onOpen }: { npc: Npc; campaignId: string; onBack: () => void; onOpen: (ownerId: string) => void }) {
  const [rows, setRows] = useState<Line[]>([]);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  useEffect(() => {
    void (async () => {
      const [m, p] = await Promise.all([
        db.from("campaign_npc_messages").select("*").eq("npc_id", npc.id).order("created_at", { ascending: false }).limit(500),
        db.rpc("campaign_chat_people", { _campaign_id: campaignId }),
      ]);
      setRows((m.data ?? []) as Line[]);
      setPeople((p.data ?? []) as ChatPerson[]);
    })();
  }, [npc.id, campaignId]);
  const threads = groupThreads(rows);
  const nameOf = (id: string) => { const p = people.find((x) => x.user_id === id); return p ? chatName(p, people) : "Someone who left"; };
  return (
    <section className="space-y-3" aria-label={`Conversations with ${npc.name}`}>
      <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-sm" onClick={onBack}>← All NPCs</button>
      <h3 className="j-h text-xl">Conversations with {npc.name}</h3>
      {threads.length === 0 && <div className="j-card py-6 text-center text-sm italic text-[var(--color-muted)]">Nobody has talked with {npc.name} yet.</div>}
      {threads.map((t) => {
        const last = t.lines[t.lines.length - 1];
        return (
          <button key={t.key.playerId} type="button" className="j-card w-full text-left min-h-[44px]" onClick={() => onOpen(t.key.playerId)}>
            <div className="j-h text-sm">{nameOf(t.key.playerId)} <span className="text-xs text-[var(--color-muted)]">· {t.lines.length} lines</span></div>
            <div className="text-xs text-[var(--color-muted)] truncate">{last.body}</div>
          </button>
        );
      })}
    </section>
  );
}

/** One conversation. Players (and the DM trying an NPC out) talk to the AI; the DM can also answer as the NPC in a player's conversation. */
function NpcChat({ npc, ownerId, userId, isDm, onBack }: { npc: Npc; ownerId: string; userId: string; isDm: boolean; onBack: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const ownThread = ownerId === userId;
  const answeringAsNpc = isDm && !ownThread;

  const load = useCallback(async () => {
    const { data } = await db.from("campaign_npc_messages").select("*").eq("npc_id", npc.id).eq("player_user_id", ownerId).order("created_at", { ascending: false }).limit(100);
    setLines(((data ?? []) as Line[]).reverse());
  }, [npc.id, ownerId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!ownThread) return;
    void db.from("npc_chat_usage").select("count").eq("user_id", userId).eq("day", today()).maybeSingle()
      .then(({ data }: { data: { count: number } | null }) => setUsed(data?.count ?? 0));
  }, [ownThread, userId]);
  useEffect(() => {
    // Row security also applies to live updates: each person only receives lines they may read.
    const ch = supabase.channel(`npc-chat-${npc.id}-${ownerId}-${crypto.randomUUID()}`)
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "campaign_npc_messages", filter: `npc_id=eq.${npc.id}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [npc.id, ownerId, load]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [lines.length]);

  async function send(e: { preventDefault: () => void }) {
    e.preventDefault();
    const text = cleanLine(draft, answeringAsNpc ? 2000 : NPC_LINE_MAX);
    if (!text || sending) return;
    if (isGuest()) { requireAccount("ai"); return; }
    setSending(true); setError(null);
    try {
      if (answeringAsNpc) {
        const { error: err } = await db.from("campaign_npc_messages").insert({ npc_id: npc.id, campaign_id: npc.campaign_id, player_user_id: ownerId, speaker: "dm", body: text, author_user_id: userId });
        if (err) throw new Error("That didn't send. Try again.");
      } else {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const response = await fetch("/api/npc-chat", {
          method: "POST",
          headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ npc_id: npc.id, message: text }),
        });
        const result = (await response.json().catch(() => ({}))) as { error?: string; used?: number };
        if (!response.ok) throw new Error(result.error ?? "NPC conversations aren't available right now.");
        if (typeof result.used === "number") setUsed(result.used);
      }
      setDraft("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't send. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function remove(line: Line) {
    if (!window.confirm("Delete this line?")) return;
    await db.from("campaign_npc_messages").delete().eq("id", line.id);
    await load();
  }

  const left = used === null ? null : Math.max(NPC_CHAT_LIMIT - used, 0);
  return (
    <section className="space-y-3" aria-label={`Talking with ${npc.name}`}>
      <button type="button" className="j-btn-ghost min-h-[44px] px-3 text-sm" onClick={onBack}>← All NPCs</button>
      <div className="flex items-center gap-3">
        {npc.portrait_url && <img src={npc.portrait_url} alt="" className="h-12 w-12 rounded object-cover" />}
        <div>
          <h3 className="j-h text-xl">{npc.name}</h3>
          {npc.role && <div className="text-xs text-[var(--color-muted)]">{npc.role}</div>}
        </div>
      </div>
      {answeringAsNpc && <p className="text-xs text-[var(--color-muted)]">You're reading a player's conversation. What you write here appears as {npc.name}'s reply.</p>}
      {isDm && ownThread && <p className="text-xs text-[var(--color-muted)]">Try the NPC out before players meet them. This conversation is yours alone.</p>}
      <div className="j-card chat-messages" aria-live="polite">
        {lines.length === 0 && <p className="text-sm italic text-[var(--color-muted)]">{answeringAsNpc ? "No lines yet." : `Say hello to ${npc.name}.`}</p>}
        {lines.map((l) => {
          const mine = l.speaker === "player";
          return (
            <div key={l.id} className={`chat-bubble ${mine ? "chat-mine" : ""}`}>
              {!mine && <div className="chat-who">{npc.name}{isDm && l.speaker === "dm" ? " (you)" : ""}</div>}
              <div className="whitespace-pre-wrap break-words">{l.body}</div>
              {isDm && (
                <div className="chat-meta">
                  <button type="button" className="chat-del" onClick={() => void remove(l)} aria-label={`Delete line: ${l.body.slice(0, 40)}`}>Delete</button>
                </div>
              )}
            </div>
          );
        })}
        {sending && !answeringAsNpc && <p className="text-sm italic text-[var(--color-muted)]">{npc.name} is thinking…</p>}
        <div ref={endRef} />
      </div>
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
      {(!answeringAsNpc || lines.length > 0) && (
        <form className="flex gap-2" onSubmit={send}>
          <label className="sr-only" htmlFor={`npc-line-${npc.id}`}>{answeringAsNpc ? `Reply as ${npc.name}` : `Say something to ${npc.name}`}</label>
          <textarea id={`npc-line-${npc.id}`} className="j-input flex-1 min-h-[48px]" rows={2} maxLength={answeringAsNpc ? 2000 : NPC_LINE_MAX}
            placeholder={answeringAsNpc ? `Reply as ${npc.name}` : `Say something to ${npc.name}`} value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(e); } }} />
          <button type="submit" className="j-btn min-h-[48px]" disabled={!draft.trim() || sending}>{sending ? "Sending…" : "Send"}</button>
        </form>
      )}
      {ownThread && left !== null && <p className="text-xs text-[var(--color-muted)]">{left} of {NPC_CHAT_LIMIT} NPC messages left today.</p>}
    </section>
  );
}
