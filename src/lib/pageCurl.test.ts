import { describe, expect, it } from "vitest";
import { clipPolygon, cornerAt, easeTurn, foldAt } from "./pageCurl";

const W = 400;
const H = 600;

function area(poly: { x: number; y: number }[]) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

function apply(m: number[], p: { x: number; y: number }) {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

describe("cornerAt", () => {
  it("starts at the bottom-right corner and lands on the far side of the spine", () => {
    expect(cornerAt(0, W, H)).toEqual({ x: W, y: H });
    const end = cornerAt(1, W, H);
    expect(end.x).toBeCloseTo(-W);
    expect(end.y).toBeCloseTo(H);
  });
  it("lifts as it crosses and stays bound to the spine", () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const p = cornerAt(t, W, H);
      expect(p.y).toBeLessThanOrEqual(H + 1e-9);
      expect(Math.hypot(p.x, p.y - H)).toBeLessThanOrEqual(W + 1e-6);
    }
    expect(cornerAt(0.5, W, H).y).toBeLessThan(H);
  });
});

describe("easeTurn", () => {
  it("runs from 0 to 1", () => {
    expect(easeTurn(0)).toBe(0);
    expect(easeTurn(1)).toBe(1);
    expect(easeTurn(0.5)).toBeGreaterThan(0.5);
    expect(easeTurn(2)).toBe(1);
  });
});

describe("foldAt", () => {
  it("folds nothing before the corner moves", () => {
    expect(foldAt(W, H, { x: W, y: H })).toBeNull();
  });
  it("splits the page into a flat part and a lifted part", () => {
    const f = foldAt(W, H, cornerAt(0.3, W, H))!;
    expect(area(f.flat) + area(f.lifted)).toBeCloseTo(W * H, 3);
    expect(area(f.lifted)).toBeGreaterThan(0);
  });
  it("mirrors the lifted corner onto the moving corner", () => {
    const p = cornerAt(0.4, W, H);
    const f = foldAt(W, H, p)!;
    const moved = apply(f.mirror, { x: W, y: H });
    expect(moved.x).toBeCloseTo(p.x);
    expect(moved.y).toBeCloseTo(p.y);
  });
  it("has the whole page lifted at the end, folded along the spine", () => {
    const f = foldAt(W, H, cornerAt(1, W, H))!;
    expect(area(f.lifted)).toBeCloseTo(W * H, 0);
    expect(area(f.flat)).toBeCloseTo(0, 0);
  });
});

describe("clipPolygon", () => {
  it("keeps the half that is asked for", () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(area(clipPolygon(sq, (p) => 5 - p.x))).toBeCloseTo(50);
  });
});

describe("easeTurn start", () => {
  it("is already moving in the first frames, so the old page never just sits there", () => {
    expect(easeTurn(0.05)).toBeGreaterThan(0.05);
    for (let i = 0; i < 10; i++) expect(easeTurn((i + 1) / 10)).toBeGreaterThan(easeTurn(i / 10));
  });
});
