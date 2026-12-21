import { describe, expect, it } from "vitest";
import {
  normalizeData,
  summaryLine,
  toCombatantRow,
  toLootRow,
  toSpellRow,
  validateHomebrew,
} from "./homebrew";

describe("homebrew", () => {
  it("normalizes numbers and text", () => {
    const m = normalizeData("monster", { ac: "99", hp: -5, str: "abc", cr: "1/2" }) as any;
    expect(m.ac).toBe(40);
    expect(m.hp).toBe(1);
    expect(m.str).toBe(10);
    expect(m.cr).toBe("1/2");
    const i = normalizeData("item", { value_gp: "", attunement: 1 }) as any;
    expect(i.value_gp).toBeNull();
    expect(i.attunement).toBe(true);
    expect((normalizeData("spell", { level: 12 }) as any).level).toBe(9);
  });
  it("validates names", () => {
    expect(validateHomebrew("  ")).toBeTruthy();
    expect(validateHomebrew("x".repeat(121))).toBeTruthy();
    expect(validateHomebrew("Ember Blade")).toBeNull();
  });
  it("summarizes", () => {
    expect(
      summaryLine("item", { rarity: "Rare", item_type: "Weapon", attunement: true, value_gp: 500 }),
    ).toBe("Rare weapon (attunement) · 500 gp");
    expect(summaryLine("spell", { level: 0, school: "Evocation" })).toBe("Evocation cantrip");
    expect(summaryLine("spell", { level: 3, school: "Necromancy" })).toBe("3rd-level necromancy");
    expect(
      summaryLine("monster", { size: "Large", creature_type: "Beast", cr: "2", ac: 13, hp: 37 }),
    ).toBe("Large beast · CR 2 · AC 13 · 37 HP");
  });
  it("makes rows for other tables", () => {
    expect(toSpellRow(" Ash Bolt ", { level: 2 }, "c1")).toMatchObject({
      character_id: "c1",
      name: "Ash Bolt",
      spell_level: 2,
      is_homebrew: true,
    });
    expect(
      toCombatantRow(
        "Ash Wolf",
        { dex: 14, hp: 30, speed: "40 ft." },
        { sessionId: "s", campaignId: "c", order: 3, copy: 2 },
      ),
    ).toMatchObject({
      name: "Ash Wolf 2",
      hp_max: 30,
      initiative_modifier: 2,
      speed: 40,
      turn_order: 3,
    });
    expect(
      toLootRow("Ember Blade", { value_gp: 250, rarity: "Rare", item_type: "Weapon" }, "c", "u"),
    ).toMatchObject({ quantity: 1, value_gp: 250, notes: "Rare Weapon" });
  });
});
