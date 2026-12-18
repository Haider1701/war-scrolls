/** Chat lobby: plain data helpers, kept free of React so they can be tested. */

export const GENERAL = "general";
export const ONLINE_MS = 70_000;
export const TYPING_MS = 7_000;
export const GROUP_MS = 5 * 60_000;
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥", "🎲", "⚔️", "🛡️", "🎉"];

export type LobbyChannel = {
  id: string;
  campaign_id: string;
  name: string;
  kind: "text" | "voice";
  topic: string;
  dm_only_post: boolean;
  position: number;
};

export type LobbyMessage = {
  id: string;
  campaign_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  channel_id?: string | null;
  reply_to?: string | null;
  edited_at?: string | null;
};

export type LobbyReaction = {
  message_id: string;
  user_id: string;
  emoji: string;
  campaign_id: string;
  created_at?: string;
};

export type LobbyPresence = {
  campaign_id: string;
  user_id: string;
  last_seen: string;
  voice_channel_id: string | null;
  muted: boolean;
  deafened: boolean;
  typing_in: string | null;
  typing_at: string | null;
};

export type LobbyPerson = {
  user_id: string;
  display_name: string;
  character_name: string | null;
  is_dm: boolean;
};

/** The key a message's channel goes by. "general" is the classic party chat (no channel). */
export function channelKey(channelId: string | null | undefined) {
  return channelId || GENERAL;
}

const t = (iso: string | null | undefined) => {
  const n = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(n) ? n : 0;
};

/** Text channels first by position then name; voice rooms the same, after. */
export function sortChannels(list: LobbyChannel[]) {
  return [...list].sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === "text" ? -1 : 1) ||
      a.position - b.position ||
      a.name.localeCompare(b.name),
  );
}

/** Keeps a channel's messages sorted oldest first with no repeats. */
export function mergeMessages(cur: LobbyMessage[], add: LobbyMessage[], cap = 500) {
  const map = new Map(cur.map((m) => [m.id, m]));
  for (const m of add) map.set(m.id, { ...map.get(m.id), ...m });
  const out = [...map.values()].sort(
    (a, b) => t(a.created_at) - t(b.created_at) || a.id.localeCompare(b.id),
  );
  return out.length > cap ? out.slice(out.length - cap) : out;
}

/** Splits all loaded messages into their channels. */
export function bucketMessages(rows: LobbyMessage[]) {
  const out = new Map<string, LobbyMessage[]>();
  for (const m of rows) {
    const k = channelKey(m.channel_id);
    out.set(k, [...(out.get(k) ?? []), m]);
  }
  for (const [k, v] of out) out.set(k, mergeMessages([], v));
  return out;
}

export type MessageGroup = { sender_id: string; first: LobbyMessage; messages: LobbyMessage[] };

/**
 * Messages from one person in a row (within five minutes) share one name and
 * picture, like Discord. A reply always starts a new group so its quote shows.
 */
export function groupMessages(sorted: LobbyMessage[]): MessageGroup[] {
  const groups: MessageGroup[] = [];
  for (const m of sorted) {
    const g = groups[groups.length - 1];
    const last = g?.messages[g.messages.length - 1];
    if (
      g &&
      last &&
      g.sender_id === m.sender_id &&
      !m.reply_to &&
      t(m.created_at) - t(last.created_at) < GROUP_MS
    )
      g.messages.push(m);
    else groups.push({ sender_id: m.sender_id, first: m, messages: [m] });
  }
  return groups;
}

export type ReactionChip = { emoji: string; count: number; mine: boolean; who: string[] };

/** Reactions on one message, in the order they were first added. */
export function summarizeReactions(rows: LobbyReaction[], me: string): ReactionChip[] {
  const sorted = [...rows].sort((a, b) => t(a.created_at) - t(b.created_at));
  const map = new Map<string, ReactionChip>();
  for (const r of sorted) {
    const c = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, who: [] };
    if (c.who.includes(r.user_id)) continue;
    c.count += 1;
    c.who.push(r.user_id);
    if (r.user_id === me) c.mine = true;
    map.set(r.emoji, c);
  }
  return [...map.values()];
}

export function isOnline(p: LobbyPresence, now = Date.now()) {
  return now - t(p.last_seen) < ONLINE_MS;
}

export function onlineIds(rows: LobbyPresence[], now = Date.now()) {
  return new Set(rows.filter((p) => isOnline(p, now)).map((p) => p.user_id));
}

/** Who is in a voice room right now (online, in that room). */
export function voiceMembers(rows: LobbyPresence[], channelId: string, now = Date.now()) {
  return rows.filter((p) => p.voice_channel_id === channelId && isOnline(p, now));
}

/** Names of the other people typing in this channel. */
export function typingNames(
  rows: LobbyPresence[],
  people: LobbyPerson[],
  key: string,
  me: string,
  now = Date.now(),
) {
  return rows
    .filter(
      (p) =>
        p.user_id !== me &&
        p.typing_in === key &&
        now - t(p.typing_at) < TYPING_MS &&
        isOnline(p, now),
    )
    .map((p) => personName(people.find((x) => x.user_id === p.user_id), people))
    .filter(Boolean);
}

export function typingLine(names: string[]) {
  if (!names.length) return "";
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return "Several people are typing…";
}

export function personName(p: LobbyPerson | undefined | null, people?: LobbyPerson[]) {
  if (!p) return "Someone";
  const short = p.character_name || p.display_name || (p.is_dm ? "DM" : "Adventurer");
  // Two characters with the same name: add the player's name so people can tell them apart.
  const clash = p.character_name && people?.some(
    (o) => o.user_id !== p.user_id && (o.character_name || "").trim().toLowerCase() === p.character_name!.trim().toLowerCase(),
  );
  return clash && p.display_name ? `${p.character_name!.trim()} (${p.display_name})` : short;
}

/** Unread messages from others in a channel since the person last looked. */
export function unreadCount(
  list: LobbyMessage[] | undefined,
  lastSeenIso: string | null,
  me: string,
) {
  if (!list?.length) return 0;
  const since = t(lastSeenIso);
  return list.filter((m) => m.sender_id !== me && t(m.created_at) > since).length;
}

/** Channel names: lower case letters, numbers and dashes, like Discord. */
export function cleanChannelName(raw: string) {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 30);
}

export function clockTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** A steady colour for a person's picture. */
export function personColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 42%)`;
}
