import { describe, expect, it } from "vitest";
import {
  drawObjects,
  fitObject,
  footprint,
  makeObject,
  MAX_OBJECTS,
  OBJECT_CATEGORIES,
  OBJECT_DEFS,
  objectAt,
  objectDef,
  objectsToJson,
  parseObjects,
  searchObjects,
  solidWalls,
  type MapObject,
} from "./mapObjects";
import { drawTiles, newTiles, TILE_GROUPS, TILE_TYPES, tileGroup } from "./battleTiles";
import { REPAINTED } from "./mapObjectsMore";

/** A pretend canvas that accepts every drawing call, so drawings can run in tests. */
function fakeCtx(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key as string];
      if (
        key === "createLinearGradient" ||
        key === "createRadialGradient" ||
        key === "createPattern"
      )
        return () => gradient;
      if (key === "measureText") return () => ({ width: 10 });
      if (key === "getLineDash") return () => [];
      return () => undefined;
    },
    set(t, key, value) {
      t[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const obj = (o: Partial<MapObject>): MapObject => ({
  id: "a",
  kind: "house",
  x: 0,
  y: 0,
  w: 3,
  h: 2,
  rot: 0,
  ...o,
});

describe("map objects", () => {
  it("has the objects Haider asked for, each with its own id", () => {
    const ids = OBJECT_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const want of [
      "house",
      "castle",
      "tavern",
      "oak",
      "stairs_down",
      "platform",
      "campfire",
      "tent",
      "w_mountain",
      "w_city",
    ])
      expect(objectDef(want), want).toBeTruthy();
    expect(searchObjects("mud").length + searchObjects("tree").length).toBeGreaterThan(0);
    const cats = new Set(OBJECT_CATEGORIES.map((c) => c.id));
    for (const d of OBJECT_DEFS) expect(cats.has(d.category), d.id).toBe(true);
    for (const c of OBJECT_CATEGORIES)
      expect(
        OBJECT_DEFS.some((d) => d.category === c.id),
        c.id,
      ).toBe(true);
  });

  it("has the second set: houses, churches, walls, ponds, lava and monsters", () => {
    for (const want of [
      "stone_house",
      "timber_house",
      "manor",
      "chapel",
      "cathedral",
      "keep",
      "stone_wall_long",
      "palisade",
      "pond",
      "lava_pool",
      "stone_well",
      "grass_patch",
      "willow",
      "m_dragon",
      "m_skeleton",
      "m_vampire",
      "m_living_scarecrow",
    ])
      expect(objectDef(want), want).toBeTruthy();
    for (const id of Object.keys(REPAINTED)) expect(objectDef(id), id).toBeTruthy();
    expect(searchObjects("", "monsters").length).toBeGreaterThanOrEqual(20);
    expect(searchObjects("church").map((d) => d.id)).toContain("chapel");
    expect(OBJECT_DEFS.length).toBeGreaterThanOrEqual(170);
  });

  it("draws every object, turned every way, without errors", () => {
    const ctx = fakeCtx();
    const all = OBJECT_DEFS.flatMap((d, i) =>
      [0, 90, 180, 270].map((rot) =>
        obj({
          id: `${d.id}${rot}`,
          kind: d.id,
          w: d.w,
          h: d.h,
          rot,
          x: i % 5,
          label: i % 3 ? undefined : "Name",
        }),
      ),
    );
    expect(() => drawObjects(ctx, all, 32)).not.toThrow();
  });

  it("swaps width and length when turned", () => {
    expect(footprint({ w: 3, h: 2, rot: 0 })).toEqual({ w: 3, h: 2 });
    expect(footprint({ w: 3, h: 2, rot: 90 })).toEqual({ w: 2, h: 3 });
    expect(footprint({ w: 3, h: 2, rot: 270 })).toEqual({ w: 2, h: 3 });
  });

  it("keeps objects on the map", () => {
    const o = fitObject(obj({ x: 9, y: 9, w: 3, h: 2, rot: 450 }), 10, 10);
    expect(o.rot).toBe(90);
    expect(o.x).toBe(8);
    expect(o.y).toBe(7);
    const big = fitObject(obj({ w: 99, h: -3 }), 40, 40);
    expect(big.w).toBe(12);
    expect(big.h).toBe(1);
  });

  it("makes an object centred where you tap", () => {
    const o = makeObject("tavern", { x: 10.4, y: 10.6 }, 30, 30)!;
    const d = objectDef("tavern")!;
    expect(o.w).toBe(d.w);
    expect(Math.abs(o.x + d.w / 2 - 10.4)).toBeLessThanOrEqual(0.5);
    expect(objectAt([o], { x: 10.4, y: 10.6 })?.id).toBe(o.id);
    expect(makeObject("not-a-thing", { x: 1, y: 1 }, 5, 5)).toBeNull();
  });

  it("finds the top object under a square", () => {
    const list = [
      obj({ id: "low", x: 0, y: 0, w: 4, h: 4 }),
      obj({ id: "top", x: 1, y: 1, w: 1, h: 1 }),
    ];
    expect(objectAt(list, { x: 1.5, y: 1.5 })?.id).toBe("top");
    expect(objectAt(list, { x: 3.5, y: 0.5 })?.id).toBe("low");
    expect(objectAt(list, { x: 5, y: 5 })).toBeNull();
  });

  it("saves and reads objects, dropping broken ones", () => {
    const list = [
      obj({ id: "x1", label: "The Rusty Mug", solid: true }),
      obj({ id: "x2", kind: "oak", w: 2, h: 2 }),
    ];
    const back = parseObjects(JSON.parse(objectsToJson(list)), 20, 20);
    expect(back).toEqual(list.map((o) => ({ ...o, label: o.label, solid: !!o.solid })));
    expect(
      parseObjects({ objects: [{ kind: "nope" }, null, 5, { kind: "house", x: "a" }] }, 5, 5),
    ).toHaveLength(1);
    expect(parseObjects("junk", 5, 5)).toEqual([]);
    const many = Array.from({ length: MAX_OBJECTS + 50 }, (_, i) => obj({ id: `o${i}` }));
    expect(parseObjects(many, 20, 20)).toHaveLength(MAX_OBJECTS);
  });

  it("turns objects that block sight into merged walls", () => {
    const walls = solidWalls(
      [
        obj({ x: 1, y: 1, w: 2, h: 1, solid: true }),
        obj({ id: "b", x: 3, y: 1, w: 1, h: 1, solid: true }),
        obj({ id: "c", x: 6, y: 6, solid: false }),
      ],
      10,
      10,
    );
    // One 3×1 block: two long sides and two ends, no wall between the two objects.
    expect(walls).toHaveLength(4);
    expect(walls).toContainEqual([1, 1, 4, 1]);
    expect(walls).toContainEqual([1, 2, 4, 2]);
    expect(walls).toContainEqual([1, 1, 1, 2]);
    expect(walls).toContainEqual([4, 1, 4, 2]);
    expect(solidWalls([], 5, 5)).toEqual([]);
  });

  it("searches by name and words", () => {
    expect(searchObjects("tavern").some((d) => d.id === "tavern")).toBe(true);
    expect(searchObjects("", "world").every((d) => d.category === "world")).toBe(true);
    expect(searchObjects("zzzz")).toEqual([]);
  });
});

describe("new kinds of ground", () => {
  it("puts every ground in a group, and only id 2 is a wall", () => {
    const groups = new Set(TILE_GROUPS.map((g) => g.id));
    TILE_TYPES.forEach((t, i) => {
      expect(t.id).toBe(i);
      expect(groups.has(tileGroup(t))).toBe(true);
      expect(!!t.wall).toBe(t.id === 2);
    });
    expect(TILE_TYPES.length).toBeGreaterThanOrEqual(30);
  });

  it("draws a map with every ground", () => {
    const cols = TILE_TYPES.length;
    const t = newTiles(cols, 2, 1);
    TILE_TYPES.forEach((g, i) => (t[i] = g.id));
    expect(() => drawTiles(fakeCtx(), t, cols, 2, 24)).not.toThrow();
  });
});
