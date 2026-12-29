// Emojis and GIFs in chat. A GIF is saved as an ordinary message body in a
// fixed form ("::gif::<GIPHY image address>|<title>"), so the chat tables need
// no new column and older copies of the app still show something readable.
// Only GIPHY's own image addresses are ever shown as pictures; anything else
// stays plain text, so nobody can make the chat load an image from elsewhere.

export const GIF_PREFIX = "::gif::";

export type ChatGif = { url: string; title: string };

/** GIPHY's image hosts: media.giphy.com, media0-4.giphy.com and i.giphy.com. */
const GIPHY_HOST = /^(media\d?|i)\.giphy\.com$/;

export function isGiphyImageUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  if (!GIPHY_HOST.test(u.hostname)) return false;
  return /\.(gif|webp|mp4)$/i.test(u.pathname) || u.hostname === "i.giphy.com";
}

/** Strip the address down to https://host/path, so no tracking or extra text rides along. */
function cleanUrl(raw: string): string {
  const u = new URL(raw);
  return `https://${u.hostname}${u.pathname}`;
}

function cleanTitle(raw: string): string {
  return raw.replace(/[\r\n|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** The message body for a GIF, or null when the address isn't a GIPHY image. */
export function gifMessage(gif: ChatGif): string | null {
  if (!isGiphyImageUrl(gif.url)) return null;
  const title = cleanTitle(gif.title);
  return `${GIF_PREFIX}${cleanUrl(gif.url)}${title ? `|${title}` : ""}`;
}

/** The GIF in a message body, or null when the body is ordinary text. */
export function parseGif(body: string): ChatGif | null {
  if (!body.startsWith(GIF_PREFIX)) return null;
  const rest = body.slice(GIF_PREFIX.length).trim();
  if (rest.includes("\n")) return null;
  const bar = rest.indexOf("|");
  const url = bar === -1 ? rest : rest.slice(0, bar);
  const title = bar === -1 ? "" : cleanTitle(rest.slice(bar + 1));
  if (!isGiphyImageUrl(url)) return null;
  return { url: cleanUrl(url), title };
}

// ---------------------------------------------------------------------------
// Photos, voice messages and stickers. Photos and voice messages live in the
// private chat-media bucket (migration 0060); the message body only holds the
// file's place there, and the app shows it through a short-lived signed link.

export const CHAT_BUCKET = "chat-media";
export const IMG_PREFIX = "::img::";
export const VOICE_PREFIX = "::voice::";
export const STICKER_PREFIX = "::sticker::";
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_VOICE_SECONDS = 120;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MEDIA_PATH = new RegExp(`^${UUID}/${UUID}/(?:to-${UUID}/)?${UUID}\\.(png|jpg|webp|gif|webm|ogg|m4a|mp3)$`);
const IMAGE_EXT = new Set(["png", "jpg", "webp", "gif"]);
const AUDIO_EXT = new Set(["webm", "ogg", "m4a", "mp3"]);

export function isChatMediaPath(path: string, kind: "image" | "voice"): boolean {
  const m = MEDIA_PATH.exec(path);
  if (!m) return false;
  return kind === "image" ? IMAGE_EXT.has(m[1]) : AUDIO_EXT.has(m[1]);
}

/** Where a new chat file goes: the campaign's folder, the sender's folder, and the recipient's for a secret message. */
export function chatMediaPath(campaignId: string, senderId: string, ext: string, recipientId?: string | null, id = crypto.randomUUID()): string {
  return `${campaignId}/${senderId}/${recipientId ? `to-${recipientId}/` : ""}${id}.${ext}`;
}

const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
export function imageExt(type: string): string | null { return IMAGE_TYPES[type.toLowerCase()] ?? null; }

/** The file ending for a recording's type (browsers record webm, ogg or mp4 audio). */
export function audioExt(type: string): string {
  const t = type.toLowerCase();
  if (t.includes("ogg")) return "ogg";
  if (t.includes("mp4") || t.includes("aac")) return "m4a";
  if (t.includes("mpeg")) return "mp3";
  return "webm";
}
export function audioContentType(ext: string): string {
  return ext === "ogg" ? "audio/ogg" : ext === "m4a" ? "audio/mp4" : ext === "mp3" ? "audio/mpeg" : "audio/webm";
}

export function imageMessage(path: string): string | null { return isChatMediaPath(path, "image") ? `${IMG_PREFIX}${path}` : null; }
export function voiceMessage(path: string, seconds: number): string | null {
  if (!isChatMediaPath(path, "voice")) return null;
  const s = Math.max(1, Math.min(MAX_VOICE_SECONDS, Math.round(seconds || 0)));
  return `${VOICE_PREFIX}${path}|${s}`;
}

export type EmberSticker = { id: string; icon: string; text: string };
/** Built-in stickers that need no key: a big picture and a short table call. */
export const EMBER_STICKERS: EmberSticker[] = [
  { id: "nat20", icon: "🎲", text: "NAT 20!" },
  { id: "nat1", icon: "💀", text: "Nat 1..." },
  { id: "crit", icon: "⚔️", text: "Critical hit!" },
  { id: "initiative", icon: "⚡", text: "Roll initiative!" },
  { id: "tavern", icon: "🍻", text: "To the tavern!" },
  { id: "loot", icon: "💰", text: "LOOT!" },
  { id: "fireball", icon: "🔥", text: "Fireball!" },
  { id: "shield", icon: "🛡️", text: "Shield up" },
  { id: "heal", icon: "❤️‍🩹", text: "Heal me!" },
  { id: "sneak", icon: "🥷", text: "Sneaking..." },
  { id: "dragon", icon: "🐉", text: "DRAGON!" },
  { id: "mimic", icon: "📦", text: "It's a mimic" },
  { id: "rest", icon: "🏕️", text: "Long rest?" },
  { id: "plan", icon: "🗺️", text: "I have a plan" },
  { id: "tpk", icon: "☠️", text: "TPK incoming" },
  { id: "gg", icon: "🏆", text: "GG party!" },
];
const STICKER_BY_ID = new Map(EMBER_STICKERS.map((s) => [s.id, s]));

export function emberStickerMessage(id: string): string | null { return STICKER_BY_ID.has(id) ? `${STICKER_PREFIX}ember:${id}` : null; }
export function giphyStickerMessage(gif: ChatGif): string | null {
  const g = gifMessage(gif);
  return g ? STICKER_PREFIX + g.slice(GIF_PREFIX.length) : null;
}

export type ChatMedia =
  | { kind: "gif"; url: string; title: string }
  | { kind: "image"; path: string }
  | { kind: "voice"; path: string; seconds: number }
  | { kind: "sticker"; sticker: EmberSticker }
  | { kind: "sticker"; url: string; title: string };

/** What a message body holds when it isn't plain text, or null for text. */
export function parseChatMedia(body: string): ChatMedia | null {
  const gif = parseGif(body);
  if (gif) return { kind: "gif", ...gif };
  if (body.startsWith(IMG_PREFIX)) {
    const path = body.slice(IMG_PREFIX.length).trim();
    return isChatMediaPath(path, "image") ? { kind: "image", path } : null;
  }
  if (body.startsWith(VOICE_PREFIX)) {
    const [path, secs] = body.slice(VOICE_PREFIX.length).trim().split("|");
    if (!path || !isChatMediaPath(path, "voice")) return null;
    const n = Number.parseInt(secs ?? "", 10);
    return { kind: "voice", path, seconds: Number.isFinite(n) ? Math.max(0, Math.min(MAX_VOICE_SECONDS, n)) : 0 };
  }
  if (body.startsWith(STICKER_PREFIX)) {
    const rest = body.slice(STICKER_PREFIX.length).trim();
    if (rest.startsWith("ember:")) {
      const sticker = STICKER_BY_ID.get(rest.slice(6));
      return sticker ? { kind: "sticker", sticker } : null;
    }
    const g = parseGif(GIF_PREFIX + rest);
    return g ? { kind: "sticker", url: g.url, title: g.title } : null;
  }
  return null;
}

/** True when the message is a picture, voice message, sticker or GIF (these can't be edited). */
export function isMediaMessage(body: string): boolean { return parseChatMedia(body) !== null; }

/** The stored file behind a photo or voice message, to clean up when it's deleted. */
export function mediaFilePath(body: string): string | null {
  const m = parseChatMedia(body);
  return m && (m.kind === "image" || m.kind === "voice") ? m.path : null;
}

export function clockSeconds(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** A short line for previews, notifications, quotes and screen readers. */
export function messagePreview(body: string, max = 60): string {
  const m = parseChatMedia(body);
  let text = body;
  if (m?.kind === "gif") text = `GIF${m.title ? `: ${m.title}` : ""}`;
  else if (m?.kind === "image") text = "Photo";
  else if (m?.kind === "voice") text = `Voice message${m.seconds ? ` (${clockSeconds(m.seconds)})` : ""}`;
  else if (m?.kind === "sticker") text = "sticker" in m ? `Sticker: ${m.sticker.text}` : `Sticker${m.title ? `: ${m.title}` : ""}`;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Put `insert` at the cursor (or over the selection) and say where the cursor goes after. */
export function insertAt(value: string, insert: string, start: number | null | undefined, end: number | null | undefined) {
  const s = Math.max(0, Math.min(start ?? value.length, value.length));
  const e = Math.max(s, Math.min(end ?? s, value.length));
  return { value: value.slice(0, s) + insert + value.slice(e), cursor: s + insert.length };
}

export type EmojiGroup = { id: string; label: string; icon: string; emojis: string[] };

/** A small built-in set, so the picker needs no extra download. */
export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    id: "faces", label: "Faces", icon: "😀",
    emojis: ["😀", "😃", "😄", "😁", "😆", "😅", "🤣", "😂", "🙂", "🙃", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘", "😋", "😛", "😜", "🤪", "😝", "🤑", "🤗", "🤭", "🤫", "🤔", "🤐", "🤨", "😐", "😑", "😶", "😏", "😒", "🙄", "😬", "😌", "😔", "😪", "😴", "😷", "🤒", "🤕", "🤢", "🤮", "🥵", "🥶", "🥴", "😵", "🤯", "🤠", "🥳", "😎", "🤓", "🧐", "😕", "😟", "🙁", "😮", "😯", "😲", "😳", "🥺", "😦", "😧", "😨", "😰", "😥", "😢", "😭", "😱", "😖", "😣", "😞", "😓", "😩", "😫", "🥱", "😤", "😡", "😠", "🤬", "😈", "👿", "💀", "☠️", "💩", "🤡", "👹", "👺", "👻", "👽", "🤖", "😺", "😹", "😻", "😼", "🙀", "😿"],
  },
  {
    id: "hands", label: "Gestures", icon: "👍",
    emojis: ["👍", "👎", "👊", "✊", "🤛", "🤜", "👏", "🙌", "👐", "🤲", "🤝", "🙏", "✌️", "🤞", "🤟", "🤘", "👌", "🤌", "🤏", "👈", "👉", "👆", "👇", "☝️", "✋", "🤚", "🖐️", "🖖", "👋", "🤙", "💪", "🦾", "✍️", "🫡", "🫶", "👀", "🧠", "🫀"],
  },
  {
    id: "fantasy", label: "Adventure", icon: "⚔️",
    emojis: ["⚔️", "🗡️", "🛡️", "🏹", "🪓", "🔨", "🪄", "🔮", "📜", "🗺️", "🧭", "🏰", "🏯", "⛺", "🔥", "💥", "⚡", "❄️", "🌪️", "☄️", "💧", "🌙", "⭐", "✨", "💎", "💰", "🪙", "👑", "🗝️", "🔑", "🧪", "⚗️", "🍺", "🍻", "🍖", "🍗", "🧀", "🍞", "🎲", "♟️", "🧙", "🧝", "🧛", "🧟", "🧞", "🧜", "🧚", "🥷", "🐉", "🐲", "🦄", "🐺", "🦇", "🕷️", "🐍", "🦅", "🐗", "🐀", "🐈‍⬛", "💀", "⚰️", "🪦", "🩸", "❤️‍🩹", "🕯️", "⛓️"],
  },
  {
    id: "symbols", label: "Symbols", icon: "❤️",
    emojis: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💔", "❣️", "💕", "💖", "💯", "💢", "💤", "💬", "💭", "❗", "❓", "‼️", "⁉️", "✅", "❌", "⭕", "🚫", "⚠️", "🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "⚫", "⚪", "🎉", "🎊", "🏆", "🥇", "🥈", "🥉", "🎯", "🎵", "🎶", "🔔", "📣", "⏳", "⌛", "🆗", "🆘"],
  },
];
