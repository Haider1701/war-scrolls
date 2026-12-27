import { describe, expect, it } from "vitest";
import {
  isUvttName,
  MAX_IMPORT_WALLS,
  parseUvtt,
  simplifyLine,
  splitImage,
  storedSize,
  suggestLighting,
  uvttColor,
} from "./uvtt";

// A 1×1 transparent PNG, as Dungeondraft would embed the picture.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function file(extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 10, y: 8 }, pixels_per_grid: 256 },
    line_of_sight: [
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 3 },
      ],
    ],
    objects_line_of_sight: [],
    portals: [
      {
        position: { x: 6, y: 1 },
        bounds: [
          { x: 5.5, y: 1 },
          { x: 6.5, y: 1 },
        ],
        rotation: 0,
        closed: true,
        freestanding: false,
      },
    ],
    environment: { baked_lighting: true, ambient_light: "ffffffff" },
    lights: [
      { position: { x: 3, y: 3 }, range: 4, intensity: 1, color: "ffff9900", shadows: true },
    ],
    image: PNG,
    ...extra,
  });
}

describe("UVTT files", () => {
  it("knows the file names", () => {
    expect(isUvttName("Crypt.dd2vtt")).toBe(true);
    expect(isUvttName("cave.UVTT")).toBe(true);
    expect(isUvttName("map.png")).toBe(false);
  });

  it("pulls the picture out without parsing it", () => {
    const { rest, image } = splitImage(file());
    expect(image).toBe(PNG);
    expect(JSON.parse(rest).image).toBe("");
  });

  it("reads a picture with escaped slashes", () => {
    const pic = "iVBORw0KGgo/AAAA+/BBBB==";
    const text = file({ image: pic }).replace(pic, pic.replace(/\//g, "\\/"));
    expect(text).toContain("\\/");
    expect(parseUvtt(text).map!.imageBase64).toBe(pic);
  });

  it("reads a Dungeondraft map", () => {
    const { map, error } = parseUvtt(file());
    expect(error).toBeUndefined();
    expect(map!.cols).toBe(10);
    expect(map!.rows).toBe(8);
    expect(map!.pixelsPerGrid).toBe(256);
    expect(map!.imageType).toBe("image/png");
    // The straight run along the top becomes one wall, then the side.
    expect(map!.walls).toEqual([
      [0, 0, 4, 0],
      [4, 0, 4, 3],
    ]);
    expect(map!.doors).toEqual([{ x: 5.5, y: 1, x2: 6.5, y2: 1, closed: true }]);
    expect(map!.lights[0]).toMatchObject({ x: 3, y: 3, range: 4, color: "#ff9900" });
    expect(suggestLighting(map!)).toBe("day");
  });

  it("moves everything by the map origin and keeps walls on the map", () => {
    const { map } = parseUvtt(
      file({
        resolution: { map_origin: { x: 2, y: 1 }, map_size: { x: 4, y: 4 }, pixels_per_grid: 100 },
        line_of_sight: [
          [
            { x: 1, y: 2 },
            { x: 9, y: 2 },
          ],
          [
            { x: 20, y: 20 },
            { x: 21, y: 21 },
          ],
        ],
      }),
    );
    expect(map!.walls).toEqual([[0, 1, 4, 1]]);
  });

  it("drops repeated walls", () => {
    const line = [
      { x: 1, y: 1 },
      { x: 1, y: 5 },
    ];
    const { map } = parseUvtt(file({ line_of_sight: [line, [...line].reverse()] }));
    expect(map!.walls).toHaveLength(1);
  });

  it("caps very busy maps", () => {
    const lines = Array.from({ length: MAX_IMPORT_WALLS + 50 }, (_, i) => {
      const x = (i % 100) + 0.5;
      const y = Math.floor(i / 100) + 0.2;
      return [
        { x, y },
        { x: x + 0.4, y: y + 0.3 },
      ];
    });
    const { map } = parseUvtt(
      file({
        resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 120, y: 50 }, pixels_per_grid: 100 },
        line_of_sight: lines,
      }),
    );
    expect(map!.walls).toHaveLength(MAX_IMPORT_WALLS);
    expect(map!.notes.join(" ")).toMatch(/Only the first/);
  });

  it("explains files it can't use", () => {
    expect(parseUvtt("not json").error).toMatch(/couldn't be read/);
    expect(parseUvtt(file({ image: "" })).error).toMatch(/no map picture/);
    expect(
      parseUvtt(
        file({ resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 250, y: 20 }, pixels_per_grid: 100 } }),
      ).error,
    ).toMatch(/up to 200 squares/);
  });

  it("helpers", () => {
    expect(uvttColor("ff112233")).toBe("#112233");
    expect(uvttColor("#AABBCC")).toBe("#aabbcc");
    expect(uvttColor(7)).toBeNull();
    expect(
      simplifyLine([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 1 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]);
    expect(suggestLighting({ bakedLighting: false, ambient: "#101010", lights: [] })).toBe("dark");
    expect(suggestLighting({ bakedLighting: null, ambient: null, lights: [] })).toBe("day");
    const s = storedSize(30, 20, 256);
    expect(s.cellPx).toBe(140);
    expect(s.widthPx).toBe(4200);
    const big = storedSize(200, 200, 256);
    expect(big.widthPx).toBeLessThanOrEqual(6000);
    expect(big.widthPx * big.heightPx).toBeLessThanOrEqual(16_000_000);
  });
});
