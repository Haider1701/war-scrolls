import { describe, expect, it } from "vitest";
import {
  bucketMessages,
  channelKey,
  cleanChannelName,
  GENERAL,
  groupMessages,
  isOnline,
  mergeMessages,
  onlineIds,
  personName,
  sortChannels,
  summarizeReactions,
  typingLine,
  typingNames,
  unreadCount,
  voiceMembers,
  type LobbyChannel,
  type LobbyMessage,
  type LobbyPresence,
} from "./chatLobby";
import { isCaller, micErrorMessage, plainSdp } from "./voiceMesh";

const at = (min: number) => new Date(Date.UTC(2026, 11, 17, 3, min)).toISOString();
const msg = (
  id: string,
  sender: string,
  min: number,
  extra: Partial<LobbyMessage> = {},
): LobbyMessage => ({
  id,
  campaign_id: "c",
  sender_id: sender,
  body: id,
  created_at: at(min),
  ...extra,
});
const chan = (id: string, kind: "text" | "voice", position: number, name = id): LobbyChannel => ({
  id,
  campaign_id: "c",
  name,
  kind,
  topic: "",
  dm_only_post: false,
  position,
});
const pres = (
  user: string,
  ageMs: number,
  now: number,
  extra: Partial<LobbyPresence> = {},
): LobbyPresence => ({
  campaign_id: "c",
  user_id: user,
  last_seen: new Date(now - ageMs).toISOString(),
  voice_channel_id: null,
  muted: false,
  deafened: false,
  typing_in: null,
  typing_at: null,
  ...extra,
});

describe("chat lobby helpers", () => {
  it("puts messages with no channel in general", () => {
    expect(channelKey(null)).toBe(GENERAL);
    expect(channelKey(undefined)).toBe(GENERAL);
    expect(channelKey("x")).toBe("x");
    const b = bucketMessages([
      msg("b", "u", 2, { channel_id: "x" }),
      msg("a", "u", 1),
      msg("c", "u", 0, { channel_id: "x" }),
    ]);
    expect(b.get(GENERAL)?.map((m) => m.id)).toEqual(["a"]);
    expect(b.get("x")?.map((m) => m.id)).toEqual(["c", "b"]);
  });

  it("merges without repeats, keeps order, applies edits and caps", () => {
    const cur = [msg("a", "u", 1), msg("b", "u", 2)];
    const out = mergeMessages(cur, [
      msg("b", "u", 2, { body: "edited", edited_at: at(3) }),
      msg("z", "u", 0),
    ]);
    expect(out.map((m) => m.id)).toEqual(["z", "a", "b"]);
    expect(out[2].body).toBe("edited");
    expect(
      mergeMessages([], [msg("a", "u", 1), msg("b", "u", 2), msg("c", "u", 3)], 2).map((m) => m.id),
    ).toEqual(["b", "c"]);
  });

  it("sorts text channels before voice rooms, then by position and name", () => {
    const out = sortChannels([
      chan("v1", "voice", 0),
      chan("t2", "text", 2),
      chan("t1", "text", 1),
      chan("tb", "text", 1, "b-name"),
    ]);
    expect(out.map((c) => c.id)).toEqual(["tb", "t1", "t2", "v1"]);
  });

  it("groups one person's messages within five minutes, not across replies or people", () => {
    const g = groupMessages([
      msg("a", "u1", 0),
      msg("b", "u1", 2),
      msg("c", "u1", 9),
      msg("d", "u2", 9),
      msg("e", "u2", 10, { reply_to: "d" }),
    ]);
    expect(g.map((x) => x.messages.map((m) => m.id))).toEqual([["a", "b"], ["c"], ["d"], ["e"]]);
  });

  it("counts reactions once per person and marks mine", () => {
    const chips = summarizeReactions(
      [
        { message_id: "m", user_id: "a", emoji: "👍", campaign_id: "c", created_at: at(1) },
        { message_id: "m", user_id: "b", emoji: "👍", campaign_id: "c", created_at: at(2) },
        { message_id: "m", user_id: "b", emoji: "👍", campaign_id: "c", created_at: at(3) },
        { message_id: "m", user_id: "me", emoji: "🔥", campaign_id: "c", created_at: at(0) },
      ],
      "me",
    );
    expect(chips).toEqual([
      { emoji: "🔥", count: 1, mine: true, who: ["me"] },
      { emoji: "👍", count: 2, mine: false, who: ["a", "b"] },
    ]);
  });

  it("knows who is online, in voice and typing", () => {
    const now = Date.UTC(2026, 11, 17, 4);
    const rows = [
      pres("a", 10_000, now, {
        voice_channel_id: "v",
        typing_in: GENERAL,
        typing_at: new Date(now - 2000).toISOString(),
      }),
      pres("b", 200_000, now, {
        voice_channel_id: "v",
        typing_in: GENERAL,
        typing_at: new Date(now - 2000).toISOString(),
      }),
      pres("me", 1000, now, {
        voice_channel_id: "v",
        typing_in: GENERAL,
        typing_at: new Date(now).toISOString(),
      }),
      pres("c", 1000, now, { typing_in: GENERAL, typing_at: new Date(now - 60_000).toISOString() }),
    ];
    expect(isOnline(rows[0], now)).toBe(true);
    expect(isOnline(rows[1], now)).toBe(false);
    expect([...onlineIds(rows, now)].sort()).toEqual(["a", "c", "me"]);
    expect(
      voiceMembers(rows, "v", now)
        .map((p) => p.user_id)
        .sort(),
    ).toEqual(["a", "me"]);
    const people = [{ user_id: "a", display_name: "Ali", character_name: "Thorn", is_dm: false }];
    expect(typingNames(rows, people, GENERAL, "me", now)).toEqual(["Thorn"]);
  });

  it("words the typing line", () => {
    expect(typingLine([])).toBe("");
    expect(typingLine(["A"])).toBe("A is typing…");
    expect(typingLine(["A", "B"])).toBe("A and B are typing…");
    expect(typingLine(["A", "B", "C"])).toBe("Several people are typing…");
  });

  it("names people by character, then name", () => {
    expect(personName(undefined)).toBe("Someone");
    expect(
      personName({ user_id: "x", display_name: "Haider", character_name: null, is_dm: true }),
    ).toBe("Haider");
    expect(personName({ user_id: "x", display_name: "", character_name: null, is_dm: true })).toBe(
      "DM",
    );
  });

  it("adds the player's name when two characters share a name", () => {
    const a = { user_id: "a", display_name: "p1", character_name: "Sir Johnathen", is_dm: false };
    const b = { user_id: "b", display_name: "p2", character_name: "Sir Johnathen", is_dm: false };
    const c = { user_id: "c", display_name: "p3", character_name: "Lyra", is_dm: false };
    const people = [a, b, c];
    expect(personName(a, people)).toBe("Sir Johnathen (p1)");
    expect(personName(b, people)).toBe("Sir Johnathen (p2)");
    expect(personName(c, people)).toBe("Lyra");
    expect(personName(a)).toBe("Sir Johnathen");
  });

  it("counts unread messages from others only", () => {
    const list = [msg("a", "me", 1), msg("b", "x", 2), msg("c", "x", 3)];
    expect(unreadCount(list, at(2), "me")).toBe(1);
    expect(unreadCount(list, null, "me")).toBe(2);
    expect(unreadCount(undefined, null, "me")).toBe(0);
  });

  it("cleans channel names like Discord", () => {
    expect(cleanChannelName("  Loot & Treasure!! ")).toBe("loot-treasure");
    expect(cleanChannelName("War_Room  2")).toBe("war-room-2");
    expect(cleanChannelName("---")).toBe("");
    expect(cleanChannelName("a".repeat(50)).length).toBe(30);
  });
});

describe("voice helpers", () => {
  it("lets exactly one side of a pair start the call", () => {
    expect(isCaller("a", "b")).toBe(true);
    expect(isCaller("b", "a")).toBe(false);
  });

  it("sends call descriptions as plain data", () => {
    expect(plainSdp({ type: "offer", sdp: "v=0" })).toEqual({ type: "offer", sdp: "v=0" });
    expect(JSON.parse(JSON.stringify(plainSdp({ type: "answer" })))).toEqual({
      type: "answer",
      sdp: "",
    });
    expect(plainSdp(null)).toBeNull();
  });

  it("explains microphone problems in plain words", () => {
    expect(micErrorMessage({ name: "NotAllowedError" })).toMatch(/microphone/i);
    expect(micErrorMessage({ name: "NotFoundError" })).toMatch(/microphone/i);
    expect(typeof micErrorMessage(new Error("x"))).toBe("string");
  });
});
