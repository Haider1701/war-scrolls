// Party chat helpers: who is in the chat, which conversation a message belongs to,
// and what is unread. The database (0020_party_chat.sql) decides who can read what;
// these only sort what the reader was already allowed to load.

import * as accountStorage from "./accountStorage";

export type ChatPerson = {
  user_id: string;
  display_name: string;
  character_name: string | null;
  is_dm: boolean;
};
export type PartyMessage = {
  id: string;
  campaign_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};
export type WhisperMessage = {
  id: string;
  campaign_id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

/** "party" for the whole table, otherwise the other person's user id. */
export type ConversationKey = "party" | string;
export const PARTY: ConversationKey = "party";
export const MAX_MESSAGE = 2000;

/** The name shown for someone: the DM as "DM", players by their character. */
export function personLabel(p: ChatPerson | undefined, short = false): string {
  if (!p) return "Someone who left";
  if (p.is_dm) return short ? "DM" : `DM (${p.display_name || "DM"})`;
  if (p.character_name)
    return short ? p.character_name : `${p.character_name} (${p.display_name || "player"})`;
  return p.display_name || "Adventurer";
}

/**
 * A short name that still tells people apart: the character name alone, unless
 * someone else in the campaign shows the same short name, then with the player's
 * username too ("Brak (Sara)").
 */
export function chatName(p: ChatPerson | undefined, people: ChatPerson[]): string {
  if (!p) return personLabel(p);
  const short = personLabel(p, true);
  const clash = people.some((o) => o.user_id !== p.user_id && personLabel(o, true) === short);
  return clash ? personLabel(p) : short;
}

/** Everyone I can write to secretly: the other people in the campaign, the DM first. */
export function whisperTargets(people: ChatPerson[], me: string): ChatPerson[] {
  return people
    .filter((p) => p.user_id !== me)
    .sort(
      (a, b) =>
        Number(b.is_dm) - Number(a.is_dm) ||
        personLabel(a, true).localeCompare(personLabel(b, true)),
    );
}

/** Which conversation a secret message shows in, from my side. */
export function whisperKey(
  w: Pick<WhisperMessage, "sender_id" | "recipient_id">,
  me: string,
): ConversationKey {
  return w.sender_id === me ? w.recipient_id : w.sender_id;
}

export function threadWith(
  whispers: WhisperMessage[],
  me: string,
  other: string,
): WhisperMessage[] {
  return whispers
    .filter((w) => whisperKey(w, me) === other)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Unread secret messages per person. */
export function unreadWhispers(whispers: WhisperMessage[], me: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of whispers) {
    if (w.recipient_id !== me || w.read_at) continue;
    out[w.sender_id] = (out[w.sender_id] ?? 0) + 1;
  }
  return out;
}

/** Party messages from others since I last looked. */
export function unreadParty(messages: PartyMessage[], me: string, lastSeen: string | null): number {
  return messages.filter((m) => m.sender_id !== me && (!lastSeen || m.created_at > lastSeen))
    .length;
}

/** Add or replace by id, keep oldest first, keep the newest `limit`. */
export function mergeById<T extends { id: string; created_at: string }>(
  list: T[],
  add: T[],
  limit = 300,
): T[] {
  const map = new Map(list.map((m) => [m.id, m]));
  for (const m of add) map.set(m.id, m);
  const all = Array.from(map.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
  return all.length > limit ? all.slice(all.length - limit) : all;
}

/** Clean a draft before sending; null when there's nothing to send. */
export function cleanMessage(draft: string): string | null {
  const t = draft.replace(/\r\n?/g, "\n").trim();
  if (!t) return null;
  return t.slice(0, MAX_MESSAGE);
}

const SEEN_KEY = (campaignId: string, userId: string) => `ember:chat-seen:${campaignId}:${userId}`;

export function readLastSeen(campaignId: string, userId: string): string | null {
  try {
    return accountStorage.getItem(SEEN_KEY(campaignId, userId));
  } catch {
    return null;
  }
}

export function writeLastSeen(campaignId: string, userId: string, iso: string) {
  try {
    accountStorage.setItem(SEEN_KEY(campaignId, userId), iso);
  } catch {
    /* private mode */
  }
}
