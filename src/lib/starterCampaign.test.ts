import { describe, expect, it } from "vitest";
import { STARTER_CAMPAIGN } from "./starterCampaign";

const LORE_CATEGORIES = ["location", "faction", "deity", "history", "item", "other"];
const HANDOUT_TYPES = ["letter", "riddle", "image", "note"];

describe("starter campaign", () => {
  it("fits the database's allowed values", () => {
    for (const l of STARTER_CAMPAIGN.lore) expect(LORE_CATEGORIES).toContain(l.category);
    for (const h of STARTER_CAMPAIGN.handouts) expect(HANDOUT_TYPES).toContain(h.handout_type);
  });

  it("has titled quests with objectives, and only the first shown to players", () => {
    expect(STARTER_CAMPAIGN.quests.length).toBeGreaterThan(0);
    for (const q of STARTER_CAMPAIGN.quests) {
      expect(q.title.trim()).not.toBe("");
      expect(q.objectives.length).toBeGreaterThan(0);
    }
    expect(STARTER_CAMPAIGN.quests.filter((q) => q.visible).map((q) => q.title)).toEqual([
      "The Dark Lamps",
    ]);
  });

  it("only links to lore pages that exist", () => {
    const titles = new Set<string>(STARTER_CAMPAIGN.lore.map((l) => l.title));
    for (const l of STARTER_CAMPAIGN.lore) {
      for (const m of l.content.matchAll(/\[\[([^\]]+)\]\]/g)) expect(titles.has(m[1])).toBe(true);
    }
  });

  it("keeps the cult secret until the DM reveals it", () => {
    const cult = STARTER_CAMPAIGN.lore.find((l) => l.title === "Choir of Still Water");
    expect(cult?.visible).toBe(false);
  });
});
