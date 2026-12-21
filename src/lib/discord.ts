// Messages Ember Chronicle posts to a campaign's Discord channel. The DM pastes
// a webhook link once; it's kept on the server and never sent to players.

export type DiscordEvent = "poll" | "picked" | "recap" | "handout" | "test" | "custom";
export const DISCORD_EVENTS: DiscordEvent[] = [
  "poll",
  "picked",
  "recap",
  "handout",
  "test",
  "custom",
];
export const DISCORD_LIMIT = 2000;
export const CUSTOM_MAX = 1500;

/** Same rule the database checks: a Discord webhook link and nothing else. */
const WEBHOOK =
  /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/[0-9]{5,30}\/[A-Za-z0-9_-]{20,120}$/;

/** The webhook link without spaces or a ?query, or null when it isn't one. */
export function cleanWebhookUrl(raw: string) {
  const url = raw.trim().replace(/[?#].*$/, "");
  return WEBHOOK.test(url) ? url : null;
}

export function isDiscordEvent(v: unknown): v is DiscordEvent {
  return typeof v === "string" && (DISCORD_EVENTS as string[]).includes(v);
}

/** Discord shows this in each reader's own time zone. */
export function discordTime(iso: string, style: "F" | "R" | "f" = "F") {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? `<t:${Math.floor(t / 1000)}:${style}>` : iso;
}

/** One line of plain text: no line breaks, mentions can't ping anyone (allowed_mentions also blocks them). */
export function oneLine(s: string | null | undefined, max: number) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/@(everyone|here)/gi, "@​$1")
    .slice(0, max);
}

function block(s: string | null | undefined, max: number) {
  const text = String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .replace(/@(everyone|here)/gi, "@​$1");
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function cap(s: string) {
  return s.length > DISCORD_LIMIT ? `${s.slice(0, DISCORD_LIMIT - 1)}…` : s;
}

export function pollMessage(
  campaign: string,
  poll: { title: string; note?: string | null; options: string[] },
) {
  const times = poll.options
    .slice(0, 10)
    .map((iso, i) => `${i + 1}. ${discordTime(iso)}`)
    .join("\n");
  const note = poll.note ? `\n${block(poll.note, 300)}` : "";
  return cap(
    `🗓️ **${oneLine(campaign, 80)}**: new date poll, *${oneLine(poll.title, 120)}*${note}\n${times}\nAnswer in Ember Chronicle under 🗓️ Next Session.`,
  );
}

export function pickedMessage(campaign: string, poll: { title: string; chosen_at: string }) {
  return cap(
    `🗓️ **${oneLine(campaign, 80)}**: next session is ${discordTime(poll.chosen_at)} (${discordTime(poll.chosen_at, "R")}). *${oneLine(poll.title, 120)}*`,
  );
}

export function recapMessage(campaign: string, recap: { title?: string | null; content: string }) {
  const head = `📖 **${oneLine(campaign, 80)}**: session recap${recap.title ? `, *${oneLine(recap.title, 120)}*` : ""}\n`;
  return cap(head + block(recap.content, DISCORD_LIMIT - head.length - 4));
}

export function handoutMessage(campaign: string, handout: { title: string }) {
  return cap(
    `📨 **${oneLine(campaign, 80)}**: a new handout, *${oneLine(handout.title, 120)}*, is waiting in Ember Chronicle.`,
  );
}

export function testMessage(campaign: string) {
  return `✅ **${oneLine(campaign, 80)}** is connected. Game updates from Ember Chronicle will show up here.`;
}

export function customMessage(campaign: string, text: string) {
  return cap(`📣 **${oneLine(campaign, 80)}**\n${block(text, CUSTOM_MAX)}`);
}
