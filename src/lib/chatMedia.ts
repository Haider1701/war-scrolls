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

/** A short line for previews, notifications, quotes and screen readers. */
export function messagePreview(body: string, max = 60): string {
  const gif = parseGif(body);
  const text = gif ? `GIF${gif.title ? `: ${gif.title}` : ""}` : body;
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
