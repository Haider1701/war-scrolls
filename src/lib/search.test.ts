import { describe, expect, it } from "vitest";
import {
  isSearchShortcut,
  makeSnippet,
  normalize,
  searchRecords,
  type SearchRecord,
} from "./search";

const recs: SearchRecord[] = [
  {
    id: "1",
    kind: "spell",
    title: "Fireball",
    body: "A bright streak flashes to a point you choose",
    target: "spells",
  },
  { id: "2", kind: "spell", title: "Fire Bolt", body: "You hurl a mote of fire", target: "spells" },
  {
    id: "3",
    kind: "npc",
    title: "Old Marta",
    body: "Innkeeper who knows about the fire at the mill",
    target: "npcs",
  },
  {
    id: "4",
    kind: "note",
    title: "Notes",
    body: "Buy rope. Ask Élan about the map.",
    target: "notes",
  },
  { id: "5", kind: "session", title: "Session 3: The Mill", body: null, target: "sessions" },
];

describe("search", () => {
  it("normalizes accents and case", () => {
    expect(normalize("Élan")).toBe("elan");
  });

  it("ranks title matches above text matches", () => {
    const hits = searchRecords("fire", recs);
    expect(hits.map((h) => h.id)).toEqual(["2", "1", "3"]);
    expect(hits[2].snippet).toContain("fire at the mill");
  });

  it("needs every word to match", () => {
    expect(searchRecords("fire mill", recs).map((h) => h.id)).toEqual(["3"]);
    expect(searchRecords("fire dragon", recs)).toEqual([]);
  });

  it("matches text with accents from a plain query", () => {
    const hits = searchRecords("elan", recs);
    expect(hits.map((h) => h.id)).toEqual(["4"]);
    expect(hits[0].snippet).toContain("Élan");
  });

  it("returns nothing for an empty query", () => {
    expect(searchRecords("   ", recs)).toEqual([]);
  });

  it("limits results", () => {
    expect(searchRecords("e", recs, 2)).toHaveLength(2);
  });

  it("cuts a snippet around the match", () => {
    const text = "a".repeat(100) + " goblin " + "b".repeat(100);
    const s = makeSnippet(text, "goblin", 10)!;
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s).toContain("goblin");
    expect(makeSnippet("nothing here", "goblin")).toBeNull();
  });

  it("knows the shortcut", () => {
    expect(isSearchShortcut({ key: "k", ctrlKey: true, metaKey: false, altKey: false })).toBe(true);
    expect(isSearchShortcut({ key: "K", ctrlKey: false, metaKey: true, altKey: false })).toBe(true);
    expect(isSearchShortcut({ key: "k", ctrlKey: false, metaKey: false, altKey: false })).toBe(
      false,
    );
  });
});
