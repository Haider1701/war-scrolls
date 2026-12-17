import { describe, expect, it } from "vitest";
import { RULES } from "./rulesData";
import { itemEntry, loadItems, ruleEntries, searchLookup } from "./rulesSearch";

const entries = ruleEntries({ Prone: "Can only crawl.", Grappled: "Speed becomes 0." });

describe("rules lookup", () => {
  it("has unique rule ids and no empty text", () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    expect(RULES.every((r) => r.text.length > 20)).toBe(true);
  });
  it("finds by title first, then by text", () => {
    const hits = searchLookup(entries, "grapp");
    expect(hits[0].title).toMatch(/^Grappl/);
    expect(searchLookup(entries, "half cover")[0].title).toBe("Cover");
    expect(searchLookup(entries, "natural 20").map((h) => h.id)).toContain("rule-death-saves");
  });
  it("filters by kind and needs a query for all", () => {
    expect(searchLookup(entries, "")).toEqual([]);
    expect(
      searchLookup(entries, "", "condition")
        .map((e) => e.title)
        .sort(),
    ).toEqual(["Grappled", "Prone"]);
    expect(searchLookup(entries, "prone", "rule").every((e) => e.kind === "rule")).toBe(true);
  });
  it("turns Open5e rows into items, skipping nameless ones", () => {
    expect(itemEntry({}, "weapon")).toBeNull();
    const w = itemEntry(
      {
        name: "Longsword",
        slug: "longsword",
        damage_dice: "1d8",
        damage_type: "slashing",
        properties: ["versatile (1d10)"],
        cost: "15 gp",
      },
      "weapon",
    )!;
    expect(w.text).toContain("1d8 slashing");
    expect(w.text).toContain("versatile");
    const a = itemEntry({ name: "Plate", ac_string: "18", stealth_disadvantage: true }, "armor")!;
    expect(a.text).toContain("Disadvantage on Stealth");
    const m = itemEntry(
      { name: "Bag of Holding", type: "Wondrous item", rarity: "uncommon", desc: "Roomy." },
      "magic",
    )!;
    expect(m.sub).toContain("uncommon");
  });
  it("loads items across pages and ignores foreign next links", async () => {
    const pages: Record<string, unknown> = {
      "https://api.open5e.com/v1/weapons/?limit=200": {
        results: [{ name: "Dagger", slug: "dagger" }],
        next: "https://api.open5e.com/v1/weapons/?page=2",
      },
      "https://api.open5e.com/v1/weapons/?page=2": {
        results: [{ name: "Club", slug: "club" }],
        next: "https://evil.example/x",
      },
      "https://api.open5e.com/v1/armor/?limit=100": {
        results: [{ name: "Leather", slug: "leather" }],
      },
      "https://api.open5e.com/v1/magicitems/?limit=500&document__slug=wotc-srd": { results: [] },
    };
    const fake = (async (url: string) => ({
      ok: url in pages,
      json: async () => pages[url],
    })) as unknown as typeof fetch;
    const items = await loadItems(fake);
    expect(items.map((i) => i.title).sort()).toEqual(["Club", "Dagger", "Leather"]);
  });
});
