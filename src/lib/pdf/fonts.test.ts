import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import React from "react";
import { Font, pdf } from "@react-pdf/renderer";
import { fallbackFonts, fontSources, fontUrl } from "./fonts";
import { CharacterSheetPdf, type SheetData } from "./CharacterSheetPdf";

vi.mock("@/lib/db", () => ({ supabase: {} }));
const { renderWithFontFallback } = await import("./exportCharacterPdf");

// A real font file that ships with a project dependency, standing in for a CDN font.
const require = createRequire(import.meta.url);
const LOCAL_TTF = require.resolve("pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");

const sheet = (fonts: SheetData["fonts"]): SheetData => ({
  character: {
    id: "c1", name: "Sir Johnathen", subtitle: "Shield of the Dawn", class_level: "War Cleric 1", race: "Human",
    background: "Soldier", alignment: "Lawful Good", theme: null, custom_theme: null, image_url: "",
    hp_current: 10, hp_max: 10, armor_class: 18, speed: 30, initiative: 0, proficiency_bonus: 2, passive_perception: 12,
    backstory: "Johnathen marched for ten years as a shield-bearer.", features: [{ title: "War Priest", description: "Extra attack." }],
  } as any,
  abilities: { strength: 16, dexterity: 10, constitution: 14, intelligence: 10, wisdom: 15, charisma: 12 } as any,
  skills: [{ id: "s1", kind: "save", modifier: 4, name: "Wisdom", proficient: true }, { id: "s2", kind: "skill", modifier: 5, name: "Athletics", proficient: true }] as any,
  attacks: [{ id: "a1", weapon_name: "Warhammer", attack_bonus: "+5", damage_dice: "1d8+3", damage_type: "Bludgeoning" }] as any,
  spells: [{ id: "p1", name: "Sacred Flame", spell_level: 0, school: "Evocation", description: "Holy fire." }, { id: "p2", name: "Bless", spell_level: 1, school: "Enchantment", description: "Bless." }] as any,
  spellMeta: { slot_counts: { "1": 2 }, slots_used: {}, spell_attack_bonus: 4, spell_save_dc: 12, spellcasting_ability: "Wisdom" } as any,
  currency: { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 } as any,
  equipment: [{ id: "e1", name: "Chain mail", quantity: 1 }] as any,
  traits: { personality: "Calm", ideal: "Protection", bond: "His company", flaw: "Stubborn" } as any,
  notes: { content: "Sample character." } as any,
  sessions: [], npcs: [{ id: "n1", name: "Sister Maren", role: "Temple healer", disposition: "ally" }] as any, images: [],
  fonts,
});

const render = (data: SheetData) => pdf(React.createElement(CharacterSheetPdf, { data }) as any).toBlob();

describe("PDF fonts", () => {
  it("points at Fontsource v5, which still ships .woff files", () => {
    expect(fontUrl("Cinzel", 700)).toBe("https://cdn.jsdelivr.net/npm/@fontsource/cinzel@5/files/cinzel-latin-700-normal.woff");
    expect(fontUrl("Cormorant Garamond", 400, "italic")).toContain("@fontsource/cormorant-garamond@5/files/cormorant-garamond-latin-400-italic.woff");
  });

  it("gives every weight and style a file, borrowing the regular one where a file is missing", () => {
    const regular = fontUrl("Cinzel", 400);
    const sources = fontSources("Cinzel", (u) => u === regular)!;
    expect(sources.map((s) => `${s.fontWeight}-${s.fontStyle}`)).toEqual(["400-normal", "400-italic", "700-normal", "700-italic"]);
    expect(sources.every((s) => s.src === regular)).toBe(true);
  });

  it("uses the real italic and bold files when they exist", () => {
    const all = new Set([fontUrl("Alegreya", 400), fontUrl("Alegreya", 700), fontUrl("Alegreya", 400, "italic"), fontUrl("Alegreya", 700, "italic")]);
    const byKey = Object.fromEntries(fontSources("Alegreya", (u) => all.has(u))!.map((s) => [`${s.fontWeight}-${s.fontStyle}`, s.src]));
    expect(byKey["400-italic"]).toBe(fontUrl("Alegreya", 400, "italic"));
    expect(byKey["700-normal"]).toBe(fontUrl("Alegreya", 700));
    expect(byKey["700-italic"]).toBe(fontUrl("Alegreya", 700, "italic"));
  });

  it("registers nothing when even the regular file is gone", () => {
    expect(fontSources("Cinzel", () => false)).toBeNull();
  });

  it("builds the sheet with a themed font that has no italic file (the export bug)", async () => {
    const regular = fontUrl("Test Serif", 400);
    const sources = fontSources("Test Serif", (u) => u === regular)!.map((s) => ({ ...s, src: LOCAL_TTF }));
    Font.register({ family: "Test Serif", fonts: sources as any });
    const blob = await render(sheet({ heading: "Test Serif", body: "Test Serif" }));
    expect(blob.size).toBeGreaterThan(1000);
  }, 30000);

  it("shows why it broke: a family with only a regular file can't draw the italic text", async () => {
    Font.register({ family: "Only Regular", fonts: [{ src: LOCAL_TTF, fontWeight: 400 }] });
    await expect(render(sheet({ heading: "Only Regular", body: "Only Regular" }))).rejects.toThrow(/fontStyle italic/);
  }, 30000);

  it("falls back to the built-in fonts when a themed font breaks the render", async () => {
    Font.register({ family: "Only Regular 2", fonts: [{ src: LOCAL_TTF, fontWeight: 400 }] });
    const blob = await renderWithFontFallback({ heading: "Only Regular 2", body: "Only Regular 2" }, (fonts) => render(sheet(fonts)));
    expect(blob.size).toBeGreaterThan(1000);
  }, 30000);

  it("still reports the error when the built-in fonts fail too", async () => {
    await expect(renderWithFontFallback(fallbackFonts, () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
  });
});
