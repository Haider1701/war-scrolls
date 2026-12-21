import { describe, expect, it } from "vitest";
import type { Spell } from "./types";
import {
  groupSpellsForTable,
  needsConcentration,
  slotsAfterCast,
  slotsLeft,
  spellQuickFacts,
} from "./tableSpells";

const sp = (over: Partial<Spell>): Spell => ({
  id: Math.random().toString(36),
  character_id: "c",
  spell_level: 0,
  name: "",
  school: "",
  casting_time: "",
  range: "",
  components: "",
  duration: "",
  description: "",
  upcast_note: "",
  ...over,
});

describe("groupSpellsForTable", () => {
  const list = [
    sp({ name: "Shield", spell_level: 1, school: "Abjuration" }),
    sp({ name: "Fire Bolt", spell_level: 0, school: "Evocation" }),
    sp({ name: "Magic Missile", spell_level: 1, school: "Evocation" }),
    sp({ name: "  ", spell_level: 2 }),
    sp({ name: "Fireball", spell_level: 3, school: "Evocation" }),
  ];
  it("puts cantrips first, sorts names, and skips unnamed spells", () => {
    const g = groupSpellsForTable(list);
    expect(g.map((x) => x.level)).toEqual([0, 1, 3]);
    expect(g[1].spells.map((s) => s.name)).toEqual(["Magic Missile", "Shield"]);
  });
  it("filters by name or school", () => {
    expect(groupSpellsForTable(list, "fire").flatMap((x) => x.spells.map((s) => s.name))).toEqual([
      "Fire Bolt",
      "Fireball",
    ]);
    expect(groupSpellsForTable(list, "abjur").flatMap((x) => x.spells.map((s) => s.name))).toEqual([
      "Shield",
    ]);
  });
  it("keeps odd levels inside 0 to 9", () => {
    const g = groupSpellsForTable([
      sp({ name: "Odd", spell_level: 42 }),
      sp({ name: "Neg", spell_level: -3 }),
    ]);
    expect(g.map((x) => x.level)).toEqual([0, 9]);
  });
});

describe("slots", () => {
  const meta = { slot_counts: { "1": 4, "2": 2 }, slots_used: { "1": 3, "2": 2 } };
  it("counts free slots", () => {
    expect(slotsLeft(meta, 1)).toBe(1);
    expect(slotsLeft(meta, 2)).toBe(0);
    expect(slotsLeft(meta, 0)).toBe(0);
    expect(slotsLeft(null, 1)).toBe(0);
  });
  it("casting uses one slot of the spell's own level", () => {
    expect(slotsAfterCast(meta, 1)).toEqual({ "1": 4, "2": 2 });
  });
  it("returns null when that level is out, and for cantrips", () => {
    expect(slotsAfterCast(meta, 2)).toBeNull();
    expect(slotsAfterCast(meta, 0)).toBeNull();
    expect(slotsAfterCast(meta, 5)).toBeNull();
  });
});

describe("helpers", () => {
  it("spots concentration spells", () => {
    expect(needsConcentration("Concentration, up to 1 minute")).toBe(true);
    expect(needsConcentration("Instantaneous")).toBe(false);
    expect(needsConcentration(null)).toBe(false);
  });
  it("builds the quick facts line", () => {
    expect(spellQuickFacts({ casting_time: "1 action", range: "120 feet", duration: "" })).toBe(
      "1 action · 120 feet",
    );
  });
});
