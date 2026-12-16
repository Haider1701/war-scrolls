// Line of sight on the battle map. Everything here works in squares (cells):
// a token in the middle of the top-left square sits at 0.5, 0.5, and walls and
// doors run along grid lines. All of it runs in the DM's browser only.

import type { Pt } from "./battleMap";
import { tileById } from "./battleTiles";

export type Seg = { a: Pt; b: Pt };

type FeatureLike = {
  kind: string;
  x: number;
  y: number;
  x2?: number | null;
  y2?: number | null;
  state?: string | null;
};

/** Squares of a built map that block sight (the Wall square). */
function isWallTile(tiles: Uint8Array | null | undefined, cols: number, x: number, y: number) {
  if (!tiles) return false;
  return !!tileById(tiles[y * cols + x] ?? 0).wall;
}

/**
 * Every line that blocks sight: drawn walls, closed or locked doors (secret or
 * not), the edges of wall squares on a built map, and the edge of the map.
 */
export function blockingSegments(
  cols: number,
  rows: number,
  features: FeatureLike[],
  tiles?: Uint8Array | null,
): Seg[] {
  const out: Seg[] = [
    { a: { x: 0, y: 0 }, b: { x: cols, y: 0 } },
    { a: { x: cols, y: 0 }, b: { x: cols, y: rows } },
    { a: { x: cols, y: rows }, b: { x: 0, y: rows } },
    { a: { x: 0, y: rows }, b: { x: 0, y: 0 } },
  ];
  for (const f of features) {
    if (f.x2 == null || f.y2 == null) continue;
    const blocks =
      f.kind === "wall" || ((f.kind === "door" || f.kind === "secret_door") && f.state !== "open");
    if (blocks) out.push({ a: { x: f.x, y: f.y }, b: { x: f.x2, y: f.y2 } });
  }
  if (tiles) {
    // Horizontal edges between a wall square and an open one, merged into runs.
    for (let y = 0; y <= rows; y++) {
      let start = -1;
      for (let x = 0; x <= cols; x++) {
        const edge =
          x < cols &&
          (y > 0 && isWallTile(tiles, cols, x, y - 1)) !==
            (y < rows && isWallTile(tiles, cols, x, y));
        if (edge && start < 0) start = x;
        if (!edge && start >= 0) {
          out.push({ a: { x: start, y }, b: { x, y } });
          start = -1;
        }
      }
    }
    for (let x = 0; x <= cols; x++) {
      let start = -1;
      for (let y = 0; y <= rows; y++) {
        const edge =
          y < rows &&
          (x > 0 && isWallTile(tiles, cols, x - 1, y)) !==
            (x < cols && isWallTile(tiles, cols, x, y));
        if (edge && start < 0) start = y;
        if (!edge && start >= 0) {
          out.push({ a: { x, y: start }, b: { x, y } });
          start = -1;
        }
      }
    }
  }
  return out;
}

/** How far along the ray from o toward angle the nearest segment is (Infinity if none). */
function castRay(o: Pt, dx: number, dy: number, segs: Seg[]) {
  let best = Infinity;
  for (const s of segs) {
    const ex = s.b.x - s.a.x;
    const ey = s.b.y - s.a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const ax = s.a.x - o.x;
    const ay = s.a.y - o.y;
    const t = (ax * ey - ay * ex) / den;
    const u = (ax * dy - ay * dx) / den;
    if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
  }
  return best;
}

/** The shape someone standing at o can see, as a polygon going round them. */
export function visibilityPolygon(o: Pt, segs: Seg[]): Pt[] {
  const angles: number[] = [];
  const seen = new Set<string>();
  for (const s of segs) {
    for (const p of [s.a, s.b]) {
      const k = `${p.x},${p.y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const a = Math.atan2(p.y - o.y, p.x - o.x);
      angles.push(a - 1e-4, a, a + 1e-4);
    }
  }
  angles.sort((a, b) => a - b);
  const pts: Pt[] = [];
  for (const a of angles) {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const t = castRay(o, dx, dy, segs);
    if (!Number.isFinite(t)) continue;
    pts.push({ x: o.x + dx * t, y: o.y + dy * t });
  }
  return pts;
}

export function pointInPolygon(p: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

export type Viewer = {
  x: number;
  y: number;
  /** How far they see, in squares. null = as far as walls allow. */
  range: number | null;
};

export type LightSpot = { x: number; y: number; r: number };

const SAMPLES: [number, number][] = [
  [0.5, 0.5],
  [0.2, 0.2],
  [0.8, 0.2],
  [0.2, 0.8],
  [0.8, 0.8],
];

/**
 * Squares the viewers can see. A square counts when any of five points in it is in
 * sight and either within the viewer's own range or inside a light. Wall squares
 * next to a seen square count too, so players see the walls of the room.
 */
export function sightCells(
  viewers: Viewer[],
  cols: number,
  rows: number,
  segs: Seg[],
  opts: { tiles?: Uint8Array | null; lights?: LightSpot[] } = {},
): { cells: Set<number>; polygons: Pt[][] } {
  const cells = new Set<number>();
  const polygons: Pt[][] = [];
  const lights = opts.lights ?? [];
  for (const v of viewers) {
    if (v.x < 0 || v.y < 0 || v.x > cols || v.y > rows) continue;
    const poly = visibilityPolygon(v, segs);
    if (poly.length < 3) continue;
    polygons.push(poly);
    let minX = 0;
    let minY = 0;
    let maxX = cols - 1;
    let maxY = rows - 1;
    if (v.range != null && !lights.length) {
      minX = Math.max(0, Math.floor(v.x - v.range - 1));
      minY = Math.max(0, Math.floor(v.y - v.range - 1));
      maxX = Math.min(cols - 1, Math.ceil(v.x + v.range + 1));
      maxY = Math.min(rows - 1, Math.ceil(v.y + v.range + 1));
    }
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const n = cy * cols + cx;
        if (cells.has(n)) continue;
        if (isWallTile(opts.tiles, cols, cx, cy)) continue;
        for (const [sx, sy] of SAMPLES) {
          const p = { x: cx + sx, y: cy + sy };
          const near = v.range == null || Math.hypot(p.x - v.x, p.y - v.y) <= v.range + 0.5;
          const lit = !near && lights.some((l) => Math.hypot(p.x - l.x, p.y - l.y) <= l.r + 0.5);
          if ((near || lit) && pointInPolygon(p, poly)) {
            cells.add(n);
            break;
          }
        }
      }
    }
  }
  if (opts.tiles) {
    const extra: number[] = [];
    for (const n of cells) {
      const cx = n % cols;
      const cy = Math.floor(n / cols);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          if (isWallTile(opts.tiles, cols, x, y)) extra.push(y * cols + x);
        }
    }
    for (const n of extra) cells.add(n);
  }
  return { cells, polygons };
}

/** Open these squares in the fog. Returns a new fog and how many squares changed. */
export function openCells(fog: Uint8Array, cells: Iterable<number>) {
  const next = new Uint8Array(fog);
  let changed = 0;
  for (const n of cells) {
    const i = n >> 3;
    const bit = 1 << (n & 7);
    if (i < next.length && !(next[i] & bit)) {
      next[i] |= bit;
      changed++;
    }
  }
  return { fog: next, changed };
}
