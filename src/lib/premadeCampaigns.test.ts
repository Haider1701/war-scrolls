import { describe, expect, it } from "vitest";
import { PREMADE_CAMPAIGNS } from "./premadeCampaigns";
import { footprint, objectDef } from "./mapObjects";
import { MAX_BUILD_SIDE, TILE_TYPES } from "./battleTiles";

const LORE_CATEGORIES = ["location", "faction", "deity", "history", "item", "other"];
const HANDOUT_TYPES = ["letter", "riddle", "image", "note"];
const CR = /^(0|1\/8|1\/4|1\/2|[1-9]|[12][0-9]|30)$/;

describe("premade campaigns", () => {
  it("has the three campaigns Haider asked for", () => {
    expect(PREMADE_CAMPAIGNS.map((c) => c.name)).toEqual([
      "Hollowshade",
      "Crooked Moon Harvest",
      "Mists of Duskmoor",
    ]);
  });

  for (const c of PREMADE_CAMPAIGNS) {
    describe(c.name, () => {
      it("fits the database's allowed values and limits", () => {
        expect(c.name.length).toBeLessThanOrEqual(80);
        for (const l of c.lore) expect(LORE_CATEGORIES).toContain(l.category);
        for (const h of c.handouts) expect(HANDOUT_TYPES).toContain(h.handout_type);
        for (const p of c.prep) {
          expect(p.trim().length).toBeGreaterThan(0);
          expect(p.length).toBeLessThanOrEqual(300);
        }
        for (const t of c.tables) {
          expect(t.name.length).toBeLessThanOrEqual(80);
          expect(t.entries.length).toBeLessThanOrEqual(100);
        }
        for (const f of c.factions) {
          expect(f.standing).toBeGreaterThanOrEqual(-3);
          expect(f.standing).toBeLessThanOrEqual(3);
          expect(f.description.length).toBeLessThanOrEqual(2000);
          expect(f.secret.length).toBeLessThanOrEqual(4000);
          expect([...f.emblem].length).toBeLessThanOrEqual(8);
        }
        for (const m of c.monsters) {
          expect(m.challenge_rating).toMatch(CR);
          expect(m.traits.length).toBeLessThanOrEqual(3000);
          expect(m.actions.length).toBeLessThanOrEqual(4000);
          expect(m.notes.length).toBeLessThanOrEqual(2000);
          expect(m.creature_type.length).toBeLessThanOrEqual(40);
        }
      });

      it("shows players only the first quest", () => {
        expect(c.quests.filter((q) => q.visible).map((q) => q.title)).toEqual([c.quests[0].title]);
        for (const q of c.quests) expect(q.objectives.length).toBeGreaterThan(0);
      });

      it("only links to lore pages that exist", () => {
        const titles = new Set(c.lore.map((l) => l.title));
        for (const l of c.lore)
          for (const m of l.content.matchAll(/\[\[([^\]]+)\]\]/g))
            expect(titles.has(m[1]), m[1]).toBe(true);
      });

      it("builds its maps: on the map, known objects, no monsters painted on", () => {
        expect(c.maps.length).toBe(3);
        for (const pm of c.maps) {
          const m = pm.build();
          expect(m.cols).toBeLessThanOrEqual(MAX_BUILD_SIDE);
          expect(m.rows).toBeLessThanOrEqual(MAX_BUILD_SIDE);
          for (const t of m.tiles) expect(t).toBeLessThan(TILE_TYPES.length);
          expect(m.objects.length).toBeGreaterThan(10);
          for (const o of m.objects) {
            const def = objectDef(o.kind);
            expect(def, o.kind).toBeTruthy();
            expect(def!.category).not.toBe("monsters");
            const f = footprint(o);
            expect(o.x + f.w).toBeLessThanOrEqual(m.cols);
            expect(o.y + f.h).toBeLessThanOrEqual(m.rows);
          }
        }
      });
    });
  }

  it("uses its own names, not ones from published adventures", () => {
    const text = JSON.stringify(
      PREMADE_CAMPAIGNS.map(({ maps, ...rest }) => ({
        ...rest,
        maps: maps.map((m) => m.name + m.note),
      })),
    );
    for (const word of [
      "Strahd",
      "Barovia",
      "Ravenloft",
      "Ireena",
      "Kasimir",
      "Vallaki",
      "Tarokka",
      "Markovia",
    ])
      expect(text).not.toContain(word);
  });
});
