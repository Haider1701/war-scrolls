import { describe, expect, it } from "vitest";
import { blockingSegments, sightCells, visibilityPolygon, type Seg } from "./battleSight";

/** A cave-like map: many short wall pieces in loose rings, like a Dungeondraft cave edge. */
function cave(cols: number, rows: number, pieces: number): Seg[] {
  const segs = blockingSegments(cols, rows, []);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < pieces; i++) {
    const x = 1 + rnd() * (cols - 2);
    const y = 1 + rnd() * (rows - 2);
    const a = rnd() * Math.PI * 2;
    const l = 0.2 + rnd() * 0.6;
    segs.push({ a: { x, y }, b: { x: x + Math.cos(a) * l, y: y + Math.sin(a) * l } });
  }
  return segs;
}

describe("line of sight on big maps", () => {
  it("the wall index gives the same shape as testing every wall", () => {
    const segs = cave(60, 40, 600);
    for (const o of [
      { x: 30.5, y: 20.5 },
      { x: 2.5, y: 3.5 },
      { x: 58.2, y: 38.9 },
    ]) {
      const fast = visibilityPolygon(o, segs);
      const slow = visibilityPolygon(o, segs, { noIndex: true });
      expect(fast.length).toBe(slow.length);
      for (let i = 0; i < fast.length; i++) {
        expect(fast[i].x).toBeCloseTo(slow[i].x, 6);
        expect(fast[i].y).toBeCloseTo(slow[i].y, 6);
      }
    }
  });

  it("a light's reach gives the same shape near the light", () => {
    const segs = cave(60, 40, 600);
    const o = { x: 20.5, y: 20.5 };
    const near = visibilityPolygon(o, segs, { range: 6 });
    const all = visibilityPolygon(o, segs, { noIndex: true });
    // Every point of the short-reach shape is either where the full shape stops or on its box.
    for (const p of near) {
      const onBox = Math.abs(Math.abs(p.x - o.x) - 6) < 1e-6 || Math.abs(Math.abs(p.y - o.y) - 6) < 1e-6;
      const a = Math.atan2(p.y - o.y, p.x - o.x);
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      // The full shape reaches at least as far in that direction.
      const far = all.reduce((best, q) => {
        const qa = Math.atan2(q.y - o.y, q.x - o.x);
        return Math.abs(qa - a) < 2e-4 ? Math.max(best, Math.hypot(q.x - o.x, q.y - o.y)) : best;
      }, 0);
      expect(onBox || far === 0 || far >= d - 1e-6).toBe(true);
    }
  });

  it("2,000 wall pieces stay quick", () => {
    const segs = cave(100, 100, 2000);
    const t0 = performance.now();
    const { cells } = sightCells(
      [
        { x: 50.5, y: 50.5, range: null },
        { x: 20.5, y: 70.5, range: 12 },
      ],
      100,
      100,
      segs,
    );
    const ms = performance.now() - t0;
    expect(cells.size).toBeGreaterThan(0);
    // Testing every wall took several seconds here; the index takes a small fraction of that.
    expect(ms).toBeLessThan(3000);
  });
});
