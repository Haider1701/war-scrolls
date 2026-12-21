import { describe, expect, it } from "vitest";
import {
  chatName,
  cleanMessage,
  mergeById,
  personLabel,
  threadWith,
  unreadParty,
  unreadWhispers,
  whisperKey,
  whisperTargets,
  type ChatPerson,
  type PartyMessage,
  type WhisperMessage,
} from "./partyChat";

const people: ChatPerson[] = [
  { user_id: "p2", display_name: "Sara", character_name: "Brak", is_dm: false },
  { user_id: "dm", display_name: "Haider", character_name: null, is_dm: true },
  { user_id: "me", display_name: "Ali", character_name: "Aria", is_dm: false },
  { user_id: "p3", display_name: "Zed", character_name: null, is_dm: false },
];
const w = (
  id: string,
  from: string,
  to: string,
  at: string,
  read: string | null = null,
): WhisperMessage => ({
  id,
  campaign_id: "c",
  sender_id: from,
  recipient_id: to,
  body: id,
  created_at: at,
  read_at: read,
});

describe("party chat", () => {
  it("labels the DM and players by character", () => {
    expect(personLabel(people[1])).toBe("DM (Haider)");
    expect(personLabel(people[1], true)).toBe("DM");
    expect(personLabel(people[0], true)).toBe("Brak");
    expect(personLabel(people[3], true)).toBe("Zed");
    expect(personLabel(undefined)).toBe("Someone who left");
  });
  it("adds the username only when two people show the same name", () => {
    expect(chatName(people[0], people)).toBe("Brak");
    const twins: ChatPerson[] = [
      ...people,
      { user_id: "p4", display_name: "Omar", character_name: "Brak", is_dm: false },
    ];
    expect(chatName(twins[0], twins)).toBe("Brak (Sara)");
    expect(chatName(twins[4], twins)).toBe("Brak (Omar)");
    expect(chatName(twins[1], twins)).toBe("DM");
    expect(personLabel(twins[4])).toBe("Brak (Omar)");
  });
  it("lists everyone else, DM first", () => {
    expect(whisperTargets(people, "me").map((p) => p.user_id)).toEqual(["dm", "p2", "p3"]);
  });
  it("files each secret message under the other person, oldest first", () => {
    const list = [
      w("b", "p2", "me", "2026-01-02"),
      w("a", "me", "p2", "2026-01-01"),
      w("c", "dm", "me", "2026-01-03"),
    ];
    expect(whisperKey(list[0], "me")).toBe("p2");
    expect(whisperKey(list[1], "me")).toBe("p2");
    expect(threadWith(list, "me", "p2").map((x) => x.id)).toEqual(["a", "b"]);
    expect(threadWith(list, "me", "dm").map((x) => x.id)).toEqual(["c"]);
  });
  it("counts unread secret messages sent to me only", () => {
    const list = [
      w("1", "p2", "me", "1"),
      w("2", "p2", "me", "2", "x"),
      w("3", "me", "p2", "3"),
      w("4", "dm", "me", "4"),
    ];
    expect(unreadWhispers(list, "me")).toEqual({ p2: 1, dm: 1 });
  });
  it("counts party messages from others since last look", () => {
    const m = (id: string, from: string, at: string): PartyMessage => ({
      id,
      campaign_id: "c",
      sender_id: from,
      body: "",
      created_at: at,
    });
    const list = [
      m("1", "p2", "2026-01-01T10:00"),
      m("2", "me", "2026-01-01T11:00"),
      m("3", "dm", "2026-01-01T12:00"),
    ];
    expect(unreadParty(list, "me", null)).toBe(2);
    expect(unreadParty(list, "me", "2026-01-01T10:00")).toBe(1);
  });
  it("merges live updates without doubles and keeps the newest", () => {
    const a = [w("1", "a", "b", "1"), w("2", "a", "b", "2")];
    expect(mergeById(a, [w("2", "a", "b", "2"), w("3", "a", "b", "3")]).map((x) => x.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(mergeById(a, [w("3", "a", "b", "3")], 2).map((x) => x.id)).toEqual(["2", "3"]);
  });
  it("cleans drafts", () => {
    expect(cleanMessage("   ")).toBeNull();
    expect(cleanMessage("  hi\r\nthere ")).toBe("hi\nthere");
    expect(cleanMessage("x".repeat(2500))?.length).toBe(2000);
  });
});
