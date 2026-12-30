import { useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/Toast";
import { PartyChat } from "@/components/campaign/PartyChat";
import {
  cleanChannelName,
  clockTime,
  GENERAL,
  groupMessages,
  personColor,
  personName,
  QUICK_REACTIONS,
  summarizeReactions,
  typingLine,
  typingNames,
  unreadCount,
  voiceMembers,
  type LobbyChannel,
  type LobbyMessage,
  type LobbyPerson,
} from "@/lib/chatLobby";
import {
  useLobbyData,
  useLobbyPresence,
  type LobbyData,
  type LobbyPresenceState,
} from "@/lib/useLobby";
import { MAX_ROOM } from "@/lib/voiceMesh";
import * as accountStorage from "@/lib/accountStorage";
import { AttachButton, ChatMessageBody, EmojiButton, GifButton, removeChatFile } from "@/components/chat/ChatMedia";
import { insertAt, isMediaMessage, messagePreview } from "@/lib/chatMedia";
import { CrownIcon, LockIcon, LockOpenIcon, MailIcon, MegaphoneIcon, MenuIcon, MicIcon, PencilIcon, SmileIcon, Trash2Icon, TriangleAlertIcon, Volume2Icon, VolumeIcon, VolumeXIcon, XIcon } from "lucide-react";

const MAX_BODY = 2000;
const PRIVATE = "__private__";
const NO_MESSAGES: LobbyMessage[] = [];

function seenKey(campaignId: string, userId: string) {
  return `lobby-seen:${campaignId}:${userId}`;
}
function readSeen(campaignId: string, userId: string): Record<string, string> {
  try {
    return JSON.parse(accountStorage.getItem(seenKey(campaignId, userId)) || "{}") ?? {};
  } catch {
    return {};
  }
}

function Avatar({
  person,
  id,
  size = 36,
  speaking = false,
}: {
  person?: LobbyPerson;
  id: string;
  size?: number;
  speaking?: boolean;
}) {
  const name = personName(person);
  return (
    <span
      className={`lb-avatar${speaking ? " is-speaking" : ""}`}
      style={{ width: size, height: size, background: personColor(id), fontSize: size * 0.42 }}
      aria-hidden
    >
      {person?.is_dm ? <CrownIcon aria-hidden="true" className="j-ico" /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The chat lobby with its own presence (for pages that don't share one). */
export function ChatLobby(props: {
  campaignId: string;
  userId: string;
  isDm: boolean;
  compact?: boolean;
}) {
  const presence = useLobbyPresence(props.campaignId, props.userId);
  return <ChatLobbyView {...props} presence={presence} />;
}

/**
 * A Discord-style lobby for one campaign: text channels, voice rooms, replies,
 * reactions, edits, who's online and who's typing. "general" is the classic
 * party chat, so nothing posted before goes missing.
 */
export function ChatLobbyView({
  campaignId,
  userId,
  isDm,
  presence,
  compact = false,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
  presence: LobbyPresenceState;
  compact?: boolean;
}) {
  const data = useLobbyData(campaignId, userId);
  const [active, setActive] = useState<string>(GENERAL);
  const [drawer, setDrawer] = useState(false);
  const [seen, setSeen] = useState<Record<string, string>>({});

  useEffect(() => setSeen(readSeen(campaignId, userId)), [campaignId, userId]);

  // A channel that was removed: go back to general.
  useEffect(() => {
    if (
      active !== GENERAL &&
      active !== PRIVATE &&
      data.state === "ready" &&
      !data.channels.some((c) => c.id === active)
    )
      setActive(GENERAL);
  }, [active, data.channels, data.state]);

  const list = data.messages.get(active);
  const newest = list?.[list.length - 1]?.created_at;
  // Looking at a channel marks it read.
  useEffect(() => {
    if (!newest || active === PRIVATE) return;
    setSeen((cur) => {
      if (cur[active] && cur[active] >= newest) return cur;
      const next = { ...cur, [active]: newest };
      try {
        accountStorage.setItem(seenKey(campaignId, userId), JSON.stringify(next));
      } catch {
        /* private browsing */
      }
      return next;
    });
  }, [active, newest, campaignId, userId]);

  if (data.state === "loading")
    return (
      <div className="py-8 text-center text-[var(--color-muted)]">Opening the chat lobby…</div>
    );
  // The lobby's database update isn't in yet: the classic party chat still works.
  if (data.state === "off")
    return <PartyChat campaignId={campaignId} userId={userId} isDm={isDm} />;
  if (data.state === "error") {
    return (
      <div className="j-card space-y-2 text-sm">
        <p>Couldn't load the chat. Check your connection.</p>
        <button className="j-btn" onClick={() => void data.reload()}>
          Try again
        </button>
      </div>
    );
  }

  const textChannels = data.channels.filter((c) => c.kind === "text");
  const voiceRooms = data.channels.filter((c) => c.kind === "voice");
  const channel = data.channels.find((c) => c.id === active);
  const title =
    active === GENERAL
      ? "general"
      : active === PRIVATE
        ? "Private messages"
        : (channel?.name ?? "general");
  const pick = (key: string) => {
    setActive(key);
    setDrawer(false);
  };

  return (
    <section
      className={`lb-root${compact ? " is-compact" : ""}${drawer ? " drawer-open" : ""}`}
      aria-label="Chat lobby"
    >
      <aside className="lb-side" aria-label="Channels">
        <ChannelList
          data={data}
          presence={presence}
          userId={userId}
          isDm={isDm}
          active={active}
          seen={seen}
          textChannels={textChannels}
          voiceRooms={voiceRooms}
          onPick={pick}
        />
        <VoiceBar presence={presence} rooms={voiceRooms} people={data.people} />
      </aside>
      <div className="lb-main">
        <header className="lb-head">
          <button
            type="button"
            className="lb-drawer-btn"
            onClick={() => setDrawer((v) => !v)}
            aria-expanded={drawer}
            aria-label="Show channels"
          >
            <MenuIcon aria-hidden="true" className="j-ico" />
          </button>
          <span className="lb-head-hash" aria-hidden>
            {active === PRIVATE ? <MailIcon aria-hidden="true" className="j-ico" /> : "#"}
          </span>
          <h3 className="lb-head-name">{title}</h3>
          {active === GENERAL && (
            <span className="lb-head-topic">
              The party table. Everyone in the campaign reads this.
            </span>
          )}
          {channel?.topic && <span className="lb-head-topic">{channel.topic}</span>}
          {channel?.dm_only_post && <span className="lb-tag">DM posts only</span>}
          <span className="lb-online" title="People online now">
            <span className="lt-dot is-on" aria-hidden /> {presence.online.size} online
          </span>
        </header>
        {active === PRIVATE ? (
          <div className="lb-private">
            <PartyChat campaignId={campaignId} userId={userId} isDm={isDm} secretsOnly />
          </div>
        ) : (
          <ChannelView
            key={active}
            campaignId={campaignId}
            data={data}
            presence={presence}
            channelKey={active}
            channel={channel}
            userId={userId}
            isDm={isDm}
            seenAt={seen[active] ?? null}
          />
        )}
      </div>
      {drawer && (
        <button
          type="button"
          className="lb-scrim"
          aria-label="Close channels"
          onClick={() => setDrawer(false)}
        />
      )}
    </section>
  );
}

function ChannelList({
  data,
  presence,
  userId,
  isDm,
  active,
  seen,
  textChannels,
  voiceRooms,
  onPick,
}: {
  data: LobbyData;
  presence: LobbyPresenceState;
  userId: string;
  isDm: boolean;
  active: string;
  seen: Record<string, string>;
  textChannels: LobbyChannel[];
  voiceRooms: LobbyChannel[];
  onPick: (key: string) => void;
}) {
  const toast = useToast();
  const [adding, setAdding] = useState<"text" | "voice" | null>(null);
  const [name, setName] = useState("");
  const [dmOnly, setDmOnly] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const byId = useMemo(() => new Map(data.people.map((p) => [p.user_id, p])), [data.people]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const clean = cleanChannelName(name);
    if (!clean || !adding) return;
    const err = await data.addChannel(clean, adding, adding === "text" && dmOnly);
    if (err) {
      toast(err);
      return;
    }
    setAdding(null);
    setName("");
    setDmOnly(false);
  }

  async function remove(id: string) {
    const err = await data.removeChannel(id);
    if (err) toast(err);
    setConfirmDel(null);
  }

  const textRow = (key: string, label: string, ch?: LobbyChannel) => {
    const unread =
      key === active ? 0 : unreadCount(data.messages.get(key), seen[key] ?? null, userId);
    return (
      <div
        key={key}
        className={`lb-chan${key === active ? " is-active" : ""}${unread ? " has-unread" : ""}`}
      >
        <button
          type="button"
          className="lb-chan-btn"
          onClick={() => onPick(key)}
          aria-current={key === active ? "page" : undefined}
        >
          <span className="lb-hash" aria-hidden>
            {ch?.dm_only_post ? <MegaphoneIcon aria-hidden="true" className="j-ico" /> : "#"}
          </span>
          <span className="truncate">{label}</span>
          {unread > 0 && (
            <span className="chat-badge" aria-label={`${unread} unread`}>
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
        {isDm && ch && (
          <span className="lb-chan-tools">
            <button
              type="button"
              title={ch.dm_only_post ? "Let everyone post" : "Only the DM posts here"}
              aria-label={
                ch.dm_only_post
                  ? `Let everyone post in ${ch.name}`
                  : `Only the DM posts in ${ch.name}`
              }
              onClick={() =>
                void data
                  .updateChannel(ch.id, { dm_only_post: !ch.dm_only_post })
                  .then((e) => e && toast(e))
              }
            >
              {ch.dm_only_post ? <LockOpenIcon aria-hidden="true" className="j-ico" /> : <LockIcon aria-hidden="true" className="j-ico" />}
            </button>
            <button
              type="button"
              title="Remove channel"
              aria-label={`Remove ${ch.name}`}
              onClick={() => setConfirmDel(ch.id)}
            >
              <XIcon aria-hidden="true" className="j-ico" />
            </button>
          </span>
        )}
        {confirmDel === ch?.id && ch && (
          <div className="lb-confirm" role="alertdialog" aria-label={`Remove ${ch.name}?`}>
            <span>Remove #{ch.name} and its messages?</span>
            <button type="button" className="lb-danger" onClick={() => void remove(ch.id)}>
              Remove
            </button>
            <button type="button" onClick={() => setConfirmDel(null)}>
              Keep
            </button>
          </div>
        )}
      </div>
    );
  };

  const addForm = (kind: "text" | "voice") =>
    adding === kind && (
      <form className="lb-add" onSubmit={add}>
        <label className="sr-only" htmlFor={`lb-add-${kind}`}>
          New {kind === "text" ? "channel" : "voice room"} name
        </label>
        <input
          id={`lb-add-${kind}`}
          className="j-input"
          autoFocus
          maxLength={40}
          placeholder={kind === "text" ? "new-channel" : "new-room"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setAdding(null)}
        />
        {kind === "text" && (
          <label className="lb-check">
            <input type="checkbox" checked={dmOnly} onChange={(e) => setDmOnly(e.target.checked)} />{" "}
            Only I can post
          </label>
        )}
        <div className="flex gap-2">
          <button type="submit" className="j-btn" disabled={!cleanChannelName(name)}>
            Add
          </button>
          <button type="button" className="j-chip" onClick={() => setAdding(null)}>
            Cancel
          </button>
        </div>
      </form>
    );

  return (
    <div className="lb-chans">
      <div className="lb-group">
        <span>Text channels</span>
        {isDm && (
          <button
            type="button"
            aria-label="Add a text channel"
            title="Add a text channel"
            onClick={() => setAdding("text")}
          >
            +
          </button>
        )}
      </div>
      {textRow(GENERAL, "general")}
      {textChannels.map((c) => textRow(c.id, c.name, c))}
      {addForm("text")}

      <div className="lb-group">
        <span>Voice rooms</span>
        {isDm && (
          <button
            type="button"
            aria-label="Add a voice room"
            title="Add a voice room"
            onClick={() => setAdding("voice")}
          >
            +
          </button>
        )}
      </div>
      {voiceRooms.map((room) => {
        const members = voiceMembers(presence.rows, room.id, presence.now);
        const mine = presence.voice.channelId === room.id;
        const peers = new Map(presence.voice.peers.map((p) => [p.userId, p]));
        return (
          <div key={room.id} className={`lb-chan lb-voice${mine ? " is-active" : ""}`}>
            <button
              type="button"
              className="lb-chan-btn"
              disabled={presence.voice.joining}
              onClick={() => (mine ? undefined : void presence.voice.join(room.id))}
              aria-label={mine ? `In voice room ${room.name}` : `Join voice room ${room.name}`}
            >
              <span className="lb-hash" aria-hidden>
                <Volume2Icon aria-hidden="true" className="j-ico" />
              </span>
              <span className="truncate">{room.name}</span>
              {members.length > 0 && (
                <span className="lb-count">
                  {members.length}/{MAX_ROOM}
                </span>
              )}
            </button>
            {isDm && (
              <span className="lb-chan-tools">
                <button
                  type="button"
                  title="Remove voice room"
                  aria-label={`Remove ${room.name}`}
                  onClick={() => setConfirmDel(room.id)}
                >
                  <XIcon aria-hidden="true" className="j-ico" />
                </button>
              </span>
            )}
            {confirmDel === room.id && (
              <div className="lb-confirm" role="alertdialog" aria-label={`Remove ${room.name}?`}>
                <span>Remove the {room.name} room?</span>
                <button type="button" className="lb-danger" onClick={() => void remove(room.id)}>
                  Remove
                </button>
                <button type="button" onClick={() => setConfirmDel(null)}>
                  Keep
                </button>
              </div>
            )}
            {members.length > 0 && (
              <ul className="lb-voice-people">
                {members.map((m) => {
                  const me = m.user_id === userId;
                  const speaking = me
                    ? presence.voice.selfSpeaking && !presence.voice.muted
                    : !!peers.get(m.user_id)?.speaking;
                  const state = me ? "connected" : peers.get(m.user_id)?.state;
                  return (
                    <li key={m.user_id} className={speaking ? "is-speaking" : ""}>
                      <Avatar
                        person={byId.get(m.user_id)}
                        id={m.user_id}
                        size={22}
                        speaking={speaking}
                      />
                      <span className="truncate">
                        {me ? "You" : personName(byId.get(m.user_id), data.people)}
                      </span>
                      {m.deafened ? (
                        <span title="Deafened" aria-label="deafened">
                          <VolumeXIcon aria-hidden="true" className="j-ico" />
                        </span>
                      ) : m.muted ? (
                        <span title="Muted" aria-label="muted">
                          <MicIcon aria-hidden="true" className="j-ico" /><XIcon aria-hidden="true" className="j-ico" />
                        </span>
                      ) : null}
                      {mine && !me && state && state !== "connected" && (
                        <span
                          className="lb-conn"
                          title={
                            state === "failed" ? "Couldn't connect to this person" : "Connecting"
                          }
                        >
                          {state === "failed" ? <TriangleAlertIcon aria-hidden="true" className="j-ico" /> : "…"}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      {voiceRooms.length === 0 && <p className="lb-empty">No voice rooms yet.</p>}
      {addForm("voice")}

      <div className="lb-group">
        <span>Private</span>
      </div>
      <div className={`lb-chan${active === PRIVATE ? " is-active" : ""}`}>
        <button type="button" className="lb-chan-btn" onClick={() => onPick(PRIVATE)}>
          <span className="lb-hash" aria-hidden>
            <MailIcon aria-hidden="true" className="j-ico" />
          </span>
          <span className="truncate">Private messages</span>
        </button>
      </div>
    </div>
  );
}

/** "In voice" strip with mute, deafen and hang up. */
function VoiceBar({
  presence,
  rooms,
  people,
}: {
  presence: LobbyPresenceState;
  rooms: LobbyChannel[];
  people: LobbyPerson[];
}) {
  const v = presence.voice;
  const room = rooms.find((r) => r.id === v.channelId);
  if (!v.channelId && !v.error && !v.joining) return null;
  const others = v.peers.length;
  const connected = v.peers.filter((p) => p.state === "connected").length;
  const failed = v.peers.filter((p) => p.state === "failed");
  const nameOf = (id: string) => personName(people.find((p) => p.user_id === id), people);
  return (
    <div className="lb-voicebar" role="region" aria-label="Voice call">
      {v.joining && <p className="lb-voice-state">Asking for your microphone…</p>}
      {v.error && (
        <p className="lb-voice-error" role="alert">
          {v.error}{" "}
          <button type="button" onClick={v.clearError} aria-label="Dismiss">
            <XIcon aria-hidden="true" className="j-ico" />
          </button>
        </p>
      )}
      {v.channelId && (
        <>
          <p className="lb-voice-state">
            <span className={`lt-dot${connected || !others ? " is-on" : ""}`} aria-hidden /> In
            voice · {room?.name ?? "room"}
            <span className="lb-voice-sub">
              {others === 0 ? "Waiting for others to join" : `${connected} of ${others} connected`}
            </span>
          </p>
          {failed.length > 0 && (
            <p className="lb-voice-error">
              Couldn't connect to {failed.map((p) => nameOf(p.userId)).join(", ")}. Their network
              may block calls; trying again.
            </p>
          )}
          <div className="lb-voice-btns">
            <button
              type="button"
              className={v.muted ? "is-off" : ""}
              aria-pressed={v.muted}
              onClick={v.toggleMute}
            >
              {v.muted ? <><MicIcon aria-hidden="true" className="j-ico" /> Unmute</> : <><MicIcon aria-hidden="true" className="j-ico" /> Mute</>}
            </button>
            <button
              type="button"
              className={v.deafened ? "is-off" : ""}
              aria-pressed={v.deafened}
              onClick={v.toggleDeafen}
            >
              {v.deafened ? <><VolumeIcon aria-hidden="true" className="j-ico" /> Undeafen</> : <><VolumeXIcon aria-hidden="true" className="j-ico" /> Deafen</>}
            </button>
            <button type="button" className="lb-hangup" onClick={() => void v.leave()}>
              Leave
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ChannelView({
  campaignId,
  data,
  presence,
  channelKey,
  channel,
  userId,
  isDm,
  seenAt,
}: {
  campaignId: string;
  data: LobbyData;
  presence: LobbyPresenceState;
  channelKey: string;
  channel?: LobbyChannel;
  userId: string;
  isDm: boolean;
  seenAt: string | null;
}) {
  const toast = useToast();
  const list = data.messages.get(channelKey) ?? NO_MESSAGES;
  const groups = useMemo(() => groupMessages(list), [list]);
  const byId = useMemo(() => new Map(data.people.map((p) => [p.user_id, p])), [data.people]);
  const msgById = useMemo(() => new Map(list.map((m) => [m.id, m])), [list]);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<LobbyMessage | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [firstUnread] = useState(seenAt);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const locked = !!channel?.dm_only_post && !isDm;
  const typing = typingLine(
    typingNames(presence.rows, data.people, channelKey, userId, presence.now),
  );
  const label = channelKey === GENERAL ? "general" : (channel?.name ?? "channel");

  // Stay at the bottom while new messages arrive, unless the reader scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [list.length]);

  const setTyping = presence.setTyping;
  useEffect(() => () => setTyping(null), [setTyping]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = draft.trim().slice(0, MAX_BODY);
    if (!body || sending || locked) return;
    if (!(await post(body))) return;
    setDraft("");
    presence.setTyping(null);
    input.current?.focus();
  }

  function addEmoji(emoji: string) {
    const el = input.current;
    const next = insertAt(draft, emoji, el?.selectionStart, el?.selectionEnd);
    if (next.value.length > MAX_BODY) return;
    setDraft(next.value);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  }

  /** Sends one message to this channel (as a reply when one is picked); true when saved. */
  async function post(body: string): Promise<boolean> {
    if (sending || locked) return false;
    setSending(true);
    const err = await data.send(channelKey, body, replyTo?.id ?? null);
    setSending(false);
    if (err) {
      toast(err);
      return false;
    }
    setReplyTo(null);
    stick.current = true;
    return true;
  }

  async function saveEdit() {
    if (!editing) return;
    const body = editing.body.trim();
    if (!body) return;
    const err = await data.edit(editing.id, body);
    if (err) toast(err);
    else setEditing(null);
  }

  async function remove(id: string) {
    const body = msgById.get(id)?.body;
    const err = await data.remove(id);
    if (err) toast(err);
    else if (body) void removeChatFile(body);
    setConfirmDel(null);
  }

  async function react(id: string, emoji: string) {
    setPicker(null);
    const err = await data.toggleReaction(id, emoji);
    if (err) toast(err);
  }

  const canOlder = list.length >= 50 && !data.olderDone[channelKey];
  const dividerAt = firstUnread
    ? list.find((m) => m.sender_id !== userId && m.created_at > firstUnread)?.id
    : undefined;

  return (
    <div className="lb-channel">
      <div
        className="lb-messages"
        ref={scroller}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {canOlder && (
          <button
            type="button"
            className="lb-older"
            onClick={() => void data.loadOlder(channelKey)}
          >
            Load older messages
          </button>
        )}
        {list.length === 0 && (
          <div className="lb-welcome">
            <div className="lb-welcome-icon" aria-hidden>
              #
            </div>
            <h4>Welcome to #{label}</h4>
            <p>
              {channel?.dm_only_post
                ? "Only the DM posts here. Everyone can read and react."
                : "This is the start of the channel. Say hello."}
            </p>
          </div>
        )}
        {groups.map((g) => {
          const person = byId.get(g.sender_id);
          const mineGroup = g.sender_id === userId;
          return (
            <div key={g.first.id} className="lb-group-msg">
              {g.messages.map((m, i) => {
                const mine = m.sender_id === userId;
                const quoted = m.reply_to ? msgById.get(m.reply_to) : undefined;
                const chips = summarizeReactions(data.reactions.get(m.id) ?? [], userId);
                const isEditing = editing?.id === m.id;
                return (
                  <div key={m.id}>
                    {m.id === dividerAt && (
                      <div className="lb-new-divider" role="separator">
                        <span>New</span>
                      </div>
                    )}
                    <article
                      tabIndex={0}
                      className={`lb-msg${i === 0 ? " is-first" : ""}${mine ? " is-mine" : ""}`}
                      aria-label={`${mine ? "You" : personName(person, data.people)}: ${messagePreview(m.body, 60)}`}
                    >
                      {m.reply_to && (
                        <div className="lb-quote">
                          <span aria-hidden>↪</span>{" "}
                          {quoted ? (
                            <>
                              <b>
                                {quoted.sender_id === userId
                                  ? "You"
                                  : personName(byId.get(quoted.sender_id), data.people)}
                              </b>{" "}
                              {messagePreview(quoted.body, 90)}
                            </>
                          ) : (
                            <i>Original message isn't loaded or was deleted</i>
                          )}
                        </div>
                      )}
                      <div className="lb-msg-row">
                        <div className="lb-msg-left">
                          {i === 0 ? (
                            <Avatar person={person} id={g.sender_id} />
                          ) : (
                            <span className="lb-msg-time-side">{clockTime(m.created_at)}</span>
                          )}
                        </div>
                        <div className="lb-msg-body">
                          {i === 0 && (
                            <div className="lb-msg-head">
                              <span
                                className="lb-name"
                                style={{ color: person?.is_dm ? "var(--color-flame)" : undefined }}
                              >
                                {mineGroup ? "You" : personName(person, data.people)}
                              </span>
                              {person?.is_dm && <span className="lb-tag">DM</span>}
                              <time dateTime={m.created_at}>{clockTime(m.created_at)}</time>
                            </div>
                          )}
                          {isEditing ? (
                            <div className="lb-edit">
                              <label className="sr-only" htmlFor={`edit-${m.id}`}>
                                Edit message
                              </label>
                              <textarea
                                id={`edit-${m.id}`}
                                className="j-input"
                                rows={2}
                                autoFocus
                                maxLength={MAX_BODY}
                                value={editing.body}
                                onChange={(e) => setEditing({ id: m.id, body: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") setEditing(null);
                                  if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    void saveEdit();
                                  }
                                }}
                              />
                              <div className="lb-edit-hint">
                                Enter to save · Esc to cancel{" "}
                                <button type="button" onClick={() => void saveEdit()}>
                                  Save
                                </button>
                                <button type="button" onClick={() => setEditing(null)}>
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="lb-text">
                              <ChatMessageBody body={m.body} />
                              {m.edited_at && <span className="lb-edited"> (edited)</span>}
                            </div>
                          )}
                          {chips.length > 0 && (
                            <div className="lb-reactions">
                              {chips.map((c) => (
                                <button
                                  key={c.emoji}
                                  type="button"
                                  className={`lb-react${c.mine ? " is-mine" : ""}`}
                                  aria-pressed={c.mine}
                                  title={c.who
                                    .map((id) => (id === userId ? "You" : personName(byId.get(id), data.people)))
                                    .join(", ")}
                                  onClick={() => void react(m.id, c.emoji)}
                                >
                                  {c.emoji} <span>{c.count}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {picker === m.id && (
                            <div className="lb-picker" role="group" aria-label="Pick a reaction">
                              {QUICK_REACTIONS.map((e) => (
                                <button
                                  key={e}
                                  type="button"
                                  onClick={() => void react(m.id, e)}
                                  aria-label={`React ${e}`}
                                >
                                  {e}
                                </button>
                              ))}
                            </div>
                          )}
                          {confirmDel === m.id && (
                            <div
                              className="lb-confirm"
                              role="alertdialog"
                              aria-label="Delete this message?"
                            >
                              <span>Delete this message?</span>
                              <button
                                type="button"
                                className="lb-danger"
                                onClick={() => void remove(m.id)}
                              >
                                Delete
                              </button>
                              <button type="button" onClick={() => setConfirmDel(null)}>
                                Keep
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      {!isEditing && (
                        <div className="lb-actions" role="toolbar" aria-label="Message actions">
                          <button
                            type="button"
                            title="React"
                            aria-label="React"
                            onClick={() => setPicker(picker === m.id ? null : m.id)}
                          >
                            <SmileIcon aria-hidden="true" className="j-ico" />
                          </button>
                          {!locked && (
                            <button
                              type="button"
                              title="Reply"
                              aria-label="Reply"
                              onClick={() => {
                                setReplyTo(m);
                                input.current?.focus();
                              }}
                            >
                              ↩
                            </button>
                          )}
                          {mine && !isMediaMessage(m.body) &&
                            Date.now() - new Date(m.created_at).getTime() < 24 * 3600_000 && (
                              <button
                                type="button"
                                title="Edit"
                                aria-label="Edit"
                                onClick={() => setEditing({ id: m.id, body: m.body })}
                              >
                                <PencilIcon aria-hidden="true" className="j-ico" />
                              </button>
                            )}
                          {(mine || isDm) && (
                            <button
                              type="button"
                              title="Delete"
                              aria-label="Delete"
                              onClick={() => setConfirmDel(m.id)}
                            >
                              <Trash2Icon aria-hidden="true" className="j-ico" />
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="lb-typing" aria-live="polite">
        {typing}
      </div>
      {locked ? (
        <p className="lb-locked"><MegaphoneIcon aria-hidden="true" className="j-ico" /> Only the DM posts in #{label}. You can still react.</p>
      ) : (
        <form className="lb-composer" onSubmit={send}>
          {replyTo && (
            <div className="lb-replybar">
              Replying to{" "}
              <b>
                {replyTo.sender_id === userId
                  ? "yourself"
                  : personName(byId.get(replyTo.sender_id), data.people)}
              </b>
              <span className="truncate"> {messagePreview(replyTo.body, 60)}</span>
              <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)}>
                <XIcon aria-hidden="true" className="j-ico" />
              </button>
            </div>
          )}
          <div className="lb-composer-row">
            <div className="chat-tools">
              <AttachButton campaignId={campaignId} userId={userId} onSend={post} onError={toast} disabled={sending} />
              <EmojiButton onPick={addEmoji} disabled={sending} />
              <GifButton onSend={post} disabled={sending} />
            </div>
            <label className="sr-only" htmlFor={`lb-in-${channelKey}`}>
              Message #{label}
            </label>
            <textarea
              id={`lb-in-${channelKey}`}
              ref={input}
              className="j-input"
              rows={1}
              maxLength={MAX_BODY}
              placeholder={`Message #${label}`}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                presence.setTyping(e.target.value.trim() ? channelKey : null);
              }}
              onBlur={() => presence.setTyping(null)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
                if (e.key === "Escape") setReplyTo(null);
              }}
            />
            <button type="submit" className="j-btn" disabled={!draft.trim() || sending}>
              {sending ? "…" : "Send"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
