import { describe, expect, it } from "vitest";
import {
  activeCombatantId,
  areaCells,
  cellIndex,
  cellOpen,
  conePoints,
  countOpen,
  describeArea,
  distanceFeet,
  fitGrid,
  fogBrush,
  fogFromHex,
  fogRect,
  fogSize,
  fogToHex,
  formatFeet,
  fromStoredPoints,
  guessCellPx,
  newFog,
  pointOpen,
  simplifyPath,
  snapToken,
  tokensInArea,
  toStoredPoints,
} from "./battleMap";

describe("grid", () => {
  it("fits whole cells and stays within limits", () => {
    expect(fitGrid({ widthPx: 1000, heightPx: 700, cellPx: 100 })).toEqual({ cols: 10, rows: 7 });
    expect(fitGrid({ widthPx: 1000, heightPx: 700, cellPx: 100, offsetX: 50 })).toEqual({
      cols: 9,
      rows: 7,
    });
    expect(fitGrid({ widthPx: 100000, heightPx: 5, cellPx: 8 })).toEqual({ cols: 200, rows: 1 });
  });
  it("guesses a cell size that never needs more than 200 cells", () => {
    expect(guessCellPx(3000, 2000)).toBe(100);
    expect(Math.ceil(12000 / guessCellPx(12000, 100))).toBeLessThanOrEqual(200);
    expect(guessCellPx(50, 50)).toBe(8);
  });
  it("snaps odd tokens to cell middles and even ones to corners", () => {
    expect(snapToken({ x: 3.2, y: 4.9 }, 1, 10, 10)).toEqual({ x: 3.5, y: 4.5 });
    expect(snapToken({ x: 3.2, y: 4.9 }, 2, 10, 10)).toEqual({ x: 3, y: 5 });
    expect(snapToken({ x: 9.9, y: 0.1 }, 2, 10, 10)).toEqual({ x: 9, y: 1 });
    expect(snapToken({ x: 0.2, y: 0.2 }, 3, 10, 10)).toEqual({ x: 1.5, y: 1.5 });
  });
});

describe("fog", () => {
  it("matches Postgres bit order and round-trips through hex", () => {
    const f = newFog(10, 10);
    expect(f.length).toBe(fogSize(10, 10));
    const g = fogRect(f, 10, 10, { x: 0, y: 0 }, { x: 0, y: 0 }, true);
    expect(fogToHex(g).slice(0, 4)).toBe("\\x01");
    const h = fogRect(f, 10, 10, { x: 9, y: 0 }, { x: 9, y: 0 }, true);
    // cell 9 -> byte 1, bit 1
    expect(fogToHex(h).slice(2, 6)).toBe("0002");
    expect(fogFromHex(fogToHex(h), 10, 10)).toEqual(h);
    expect(cellOpen(h, 10, 10, 9, 0)).toBe(true);
    expect(cellOpen(h, 10, 10, 8, 0)).toBe(false);
  });
  it("treats a fog of the wrong size as all hidden", () => {
    expect(countOpen(fogFromHex("\\xff", 10, 10), 10, 10)).toBe(0);
    expect(countOpen(fogFromHex(null, 3, 3), 3, 3)).toBe(0);
  });
  it("opens all cells without setting padding bits", () => {
    const f = newFog(3, 3, true);
    expect(countOpen(f, 3, 3)).toBe(9);
    expect(f[1]).toBe(1);
  });
  it("reveals rectangles and brush circles", () => {
    const r = fogRect(newFog(10, 10), 10, 10, { x: 7.5, y: 2.2 }, { x: 2.1, y: 0 }, true);
    expect(countOpen(r, 10, 10)).toBe(6 * 3);
    const b = newFog(10, 10);
    expect(fogBrush(b, 10, 10, { x: 5, y: 5 }, 1, true)).toBe(true);
    expect(countOpen(b, 10, 10)).toBe(4);
    expect(fogBrush(b, 10, 10, { x: 5, y: 5 }, 1, true)).toBe(false);
    fogBrush(b, 10, 10, { x: 5, y: 5 }, 1, false);
    expect(countOpen(b, 10, 10)).toBe(0);
  });
  it("checks points against the fog", () => {
    const r = fogRect(newFog(4, 4), 4, 4, { x: 0, y: 0 }, { x: 1, y: 1 }, true);
    expect(pointOpen(r, 4, 4, { x: 1.9, y: 0.5 })).toBe(true);
    expect(pointOpen(r, 4, 4, { x: 2, y: 0.5 })).toBe(false);
    expect(pointOpen(r, 4, 4, { x: -1, y: 0 })).toBe(false);
  });
});

describe("distance", () => {
  it("counts diagonals as one square in 5e", () => {
    expect(distanceFeet({ x: 0.5, y: 0.5 }, { x: 3.5, y: 2.5 }, 5)).toBe(15);
  });
  it("makes every second diagonal cost double with the alternating rule", () => {
    expect(distanceFeet({ x: 0.5, y: 0.5 }, { x: 3.5, y: 3.5 }, 5, "alternating")).toBe(20);
    expect(distanceFeet({ x: 0.5, y: 0.5 }, { x: 4.5, y: 1.5 }, 5, "alternating")).toBe(20);
  });
  it("measures a straight ruler line", () => {
    expect(distanceFeet({ x: 0, y: 0 }, { x: 3, y: 4 }, 5, "straight")).toBe(25);
  });
  it("formats feet and miles", () => {
    expect(formatFeet(30)).toBe("30 ft");
    expect(formatFeet(5280)).toBe("1 mi");
    expect(formatFeet(7920)).toBe("1.5 mi");
  });
});

describe("spell areas", () => {
  const cols = 20;
  const rows = 20;
  it("covers a 20 ft radius circle", () => {
    const cells = areaCells("circle", { x: 10, y: 10 }, { x: 14, y: 10 }, cols, rows);
    expect(cells).toContain(cellIndex(9, 9, cols));
    expect(cells).toContain(cellIndex(13, 10, cols));
    expect(cells).not.toContain(cellIndex(14, 14, cols));
    expect(describeArea("circle", { x: 10, y: 10 }, { x: 14, y: 10 }, 5)).toBe("20 ft radius");
  });
  it("covers a 15 ft cone that widens as it goes", () => {
    const cells = areaCells("cone", { x: 10, y: 10 }, { x: 13, y: 10 }, cols, rows);
    expect(cells).toContain(cellIndex(10, 10, cols));
    expect(cells).toContain(cellIndex(12, 11, cols));
    expect(cells).not.toContain(cellIndex(9, 10, cols));
    expect(cells).not.toContain(cellIndex(10, 12, cols));
    const pts = conePoints({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(pts[1]).toEqual({ x: 4, y: 2 });
  });
  it("covers a cube between two corners", () => {
    expect(areaCells("square", { x: 2, y: 2 }, { x: 4, y: 4 }, cols, rows)).toHaveLength(4);
  });
  it("covers a line one cell wide", () => {
    const cells = areaCells("ray", { x: 0, y: 0.5 }, { x: 6, y: 0.5 }, cols, rows);
    expect(cells).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("stays on the map", () => {
    const cells = areaCells("circle", { x: 0, y: 0 }, { x: 3, y: 0 }, 4, 4);
    expect(Math.max(...cells)).toBeLessThan(16);
  });
  it("finds tokens caught in an area", () => {
    const t = [
      { id: "a", x: 10.5, y: 10.5 },
      { id: "b", x: 18.5, y: 18.5 },
    ];
    expect(
      tokensInArea(t, "circle", { x: 10, y: 10 }, { x: 12, y: 10 }, cols, rows).map((x) => x.id),
    ).toEqual(["a"]);
  });
});

describe("drawing", () => {
  it("drops points on a straight line", () => {
    const line = Array.from({ length: 50 }, (_, i) => ({ x: i / 10, y: 1 }));
    expect(simplifyPath(line)).toEqual([line[0], line[49]]);
  });
  it("keeps corners", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
    ];
    expect(simplifyPath(pts)).toEqual([pts[0], pts[2], pts[3]]);
  });
  it("stores at most 400 points, rounded and on the map", () => {
    const many = Array.from({ length: 2000 }, (_, i) => ({
      x: 5 + Math.sin(i / 7) * 4,
      y: (i / 2000) * 12,
    }));
    const stored = toStoredPoints(many, 10, 10);
    expect(stored.length).toBeLessThanOrEqual(400);
    for (const [x, y] of stored) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(10);
    }
    expect(fromStoredPoints(stored)[0]).toEqual({ x: stored[0][0], y: stored[0][1] });
    expect(fromStoredPoints("junk")).toEqual([]);
  });
});

describe("combat", () => {
  it("picks the fighter at the turn index in turn order", () => {
    const rows = [
      { id: "b", turn_order: 1 },
      { id: "a", turn_order: 0 },
    ];
    expect(activeCombatantId(rows, 0)).toBe("a");
    expect(activeCombatantId(rows, 5)).toBe("b");
    expect(activeCombatantId([], 0)).toBeNull();
  });
});

describe("cone size", () => {
  it("widens column by column for a 15 ft cone from a grid corner", () => {
    const cells = areaCells("cone", { x: 10, y: 10 }, { x: 13, y: 10 }, 20, 20);
    const byCol = new Map<number, number>();
    for (const c of cells) byCol.set(c % 20, (byCol.get(c % 20) ?? 0) + 1);
    expect([...byCol.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [10, 2],
      [11, 2],
      [12, 4],
    ]);
  });
});
