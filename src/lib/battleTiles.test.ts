import { describe, expect, it } from "vitest";
import {
  fillTilesRect,
  newTiles,
  paintTiles,
  TILE_TYPES,
  tileById,
  tilesFromHex,
  tilesToHex,
} from "./battleTiles";
import { snapDoor } from "./battleMap";

describe("built maps", () => {
  it("round-trips squares through the database form", () => {
    const t = newTiles(3, 2, 4);
    t[5] = 2;
    const hex = tilesToHex(t);
    expect(hex).toBe("\\x040404040402");
    expect(Array.from(tilesFromHex(hex, 3, 2)!)).toEqual([4, 4, 4, 4, 4, 2]);
    expect(Array.from(tilesFromHex(hex.slice(2), 3, 2)!)).toEqual([4, 4, 4, 4, 4, 2]);
    expect(tilesFromHex(hex, 4, 2)).toBeNull();
    expect(tilesFromHex(null, 3, 2)).toBeNull();
  });

  it("paints a round brush and fills a box", () => {
    const t = newTiles(5, 5, 1);
    expect(paintTiles(t, 5, 5, { x: 2.5, y: 2.5 }, 0.5, 6)).toBe(true);
    expect(t.filter((v) => v === 6).length).toBe(1);
    expect(paintTiles(t, 5, 5, { x: 2.5, y: 2.5 }, 0.5, 6)).toBe(false);
    const f = fillTilesRect(t, 5, 5, { x: 0.2, y: 0.2 }, { x: 1.8, y: 2.9 }, 2);
    expect(f.filter((v) => v === 2).length).toBe(6);
    expect(t.filter((v) => v === 2).length).toBe(0);
  });

  it("has a wall and unknown ids fall back to nothing", () => {
    expect(TILE_TYPES.some((t) => t.wall)).toBe(true);
    expect(tileById(250).name).toBe("Nothing");
  });
});

describe("door snapping", () => {
  it("snaps a drag to a straight run of grid lines", () => {
    expect(snapDoor({ x: 1.1, y: 0.9 }, { x: 2.9, y: 1.2 }, 10, 10)).toEqual({
      a: { x: 1, y: 1 },
      b: { x: 3, y: 1 },
    });
    expect(snapDoor({ x: 4, y: 2.1 }, { x: 4.3, y: 4.8 }, 10, 10)).toEqual({
      a: { x: 4, y: 2 },
      b: { x: 4, y: 5 },
    });
  });
  it("turns a tap into a one-square door on the nearest edge", () => {
    expect(snapDoor({ x: 3.05, y: 2.5 }, { x: 3.05, y: 2.5 }, 10, 10)).toEqual({
      a: { x: 3, y: 2 },
      b: { x: 3, y: 3 },
    });
    expect(snapDoor({ x: 2.5, y: 5.9 }, { x: 2.5, y: 5.9 }, 10, 10)).toEqual({
      a: { x: 2, y: 6 },
      b: { x: 3, y: 6 },
    });
  });
});
