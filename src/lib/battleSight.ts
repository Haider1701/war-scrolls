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

/** Hit distance along the ray o + t·(dx, dy) to one segment (Infinity if it misses). */
function hitSeg(o: Pt, dx: number, dy: number, s: Seg) {
  const ex = s.b.x - s.a.x;
  const ey = s.b.y - s.a.y;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const ax = s.a.x - o.x;
  const ay = s.a.y - o.y;
  const t = (ax * ey - ay * ex) / den;
  const u = (ax * dy - ay * dx) / den;
  return t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : Infinity;
}

/** How far along the ray from o toward angle the nearest segment is (Infinity if none). */
function castRay(o: Pt, dx: number, dy: number, segs: Seg[]) {
  let best = Infinity;
  for (const s of segs) {
    const t = hitSeg(o, dx, dy, s);
    if (t < best) best = t;
  }
  return best;
}

/**
 * Walls sorted into buckets of a few squares, so a ray only tests the walls in
 * the buckets it passes through. Maps imported from Dungeondraft can have
 * thousands of short wall pieces; testing every ray against every wall would
 * freeze a phone.
 */
export type SegIndex = {
  segs: Seg[];
  size: number;
  minX: number;
  minY: number;
  w: number;
  h: number;
  buckets: number[][];
  stamp: Int32Array;
  ray: number;
};

const BUCKET = 4;

export function indexSegments(segs: Seg[], size = BUCKET): SegIndex {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of segs) {
    minX = Math.min(minX, s.a.x, s.b.x);
    minY = Math.min(minY, s.a.y, s.b.y);
    maxX = Math.max(maxX, s.a.x, s.b.x);
    maxY = Math.max(maxY, s.a.y, s.b.y);
  }
  if (!Number.isFinite(minX)) {
    minX = minY = 0;
    maxX = maxY = 1;
  }
  const w = Math.max(1, Math.floor((maxX - minX) / size) + 1);
  const h = Math.max(1, Math.floor((maxY - minY) / size) + 1);
  const buckets: number[][] = Array.from({ length: w * h }, () => []);
  segs.forEach((s, i) => {
    const x0 = Math.floor((Math.min(s.a.x, s.b.x) - minX) / size);
    const x1 = Math.floor((Math.max(s.a.x, s.b.x) - minX) / size);
    const y0 = Math.floor((Math.min(s.a.y, s.b.y) - minY) / size);
    const y1 = Math.floor((Math.max(s.a.y, s.b.y) - minY) / size);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) buckets[y * w + x].push(i);
  });
  return { segs, size, minX, minY, w, h, buckets, stamp: new Int32Array(segs.length), ray: 0 };
}

/** castRay, but walking the buckets along the ray (a grid walk) and stopping at the first hit. */
function castRayIndexed(o: Pt, dx: number, dy: number, idx: SegIndex) {
  const { size, minX, minY, w, h, buckets, segs, stamp } = idx;
  const ray = ++idx.ray;
  // Start where the ray enters the indexed area (the origin may sit outside it).
  let t0 = 0;
  const lx = (o.x - minX) / size;
  const ly = (o.y - minY) / size;
  if (lx < 0 || ly < 0 || lx >= w || ly >= h) {
    let tmin = -Infinity;
    let tmax = Infinity;
    for (const [p, d, hi] of [
      [lx, dx, w],
      [ly, dy, h],
    ] as const) {
      if (Math.abs(d) < 1e-12) {
        if (p < 0 || p >= hi) return Infinity;
        continue;
      }
      const a = (0 - p) / d;
      const b = (hi - p) / d;
      tmin = Math.max(tmin, Math.min(a, b));
      tmax = Math.min(tmax, Math.max(a, b));
    }
    if (tmax < Math.max(0, tmin)) return Infinity;
    t0 = Math.max(0, tmin) + 1e-9;
  }
  let cx = Math.min(w - 1, Math.max(0, Math.floor(lx + dx * t0)));
  let cy = Math.min(h - 1, Math.max(0, Math.floor(ly + dy * t0)));
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const nextX = (cx + (dx > 0 ? 1 : 0) - lx) / (dx || 1e-30);
  const nextY = (cy + (dy > 0 ? 1 : 0) - ly) / (dy || 1e-30);
  let tMaxX = Math.abs(dx) < 1e-12 ? Infinity : nextX;
  let tMaxY = Math.abs(dy) < 1e-12 ? Infinity : nextY;
  const tDX = Math.abs(dx) < 1e-12 ? Infinity : 1 / Math.abs(dx);
  const tDY = Math.abs(dy) < 1e-12 ? Infinity : 1 / Math.abs(dy);
  let best = Infinity;
  for (let guard = 0; guard < w + h + 4; guard++) {
    for (const i of buckets[cy * w + cx]) {
      if (stamp[i] === ray) continue;
      stamp[i] = ray;
      const t = hitSeg(o, dx, dy, segs[i]);
      if (t < best) best = t;
    }
    // t here is in squares; the grid walk's t is in buckets.
    const exit = Math.min(tMaxX, tMaxY) * size;
    if (best <= exit) return best;
    if (tMaxX < tMaxY) {
      cx += stepX;
      tMaxX += tDX;
    } else {
      cy += stepY;
      tMaxY += tDY;
    }
    if (cx < 0 || cy < 0 || cx >= w || cy >= h) break;
  }
  return best;
}

export type PolygonOpts = {
  /**
   * Only walls within this many squares matter (a light's reach). The shape is
   * then cut to a square box of that size around the viewer, which is fine
   * because nothing past the reach is lit anyway.
   */
  range?: number | null;
  /** A ready index of the same walls, when many shapes share them. */
  index?: SegIndex;
  /** Test every wall for every ray (for tests that check the index). */
  noIndex?: boolean;
};

/** Walls with at least one part inside the box of `range` squares around o, plus that box. */
function wallsInReach(o: Pt, segs: Seg[], range: number): Seg[] {
  const x0 = o.x - range;
  const x1 = o.x + range;
  const y0 = o.y - range;
  const y1 = o.y + range;
  const out: Seg[] = [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  for (const s of segs) {
    if (Math.max(s.a.x, s.b.x) < x0 || Math.min(s.a.x, s.b.x) > x1) continue;
    if (Math.max(s.a.y, s.b.y) < y0 || Math.min(s.a.y, s.b.y) > y1) continue;
    out.push(s);
  }
  return out;
}

/** Above this many walls the bucket index pays for itself. */
const INDEX_FROM = 48;

/** The shape someone standing at o can see, as a polygon going round them. */
export function visibilityPolygon(o: Pt, segs: Seg[], opts: PolygonOpts = {}): Pt[] {
  const range = opts.range != null && opts.range > 0 ? opts.range : null;
  const use = range != null ? wallsInReach(o, segs, range) : segs;
  const idx = opts.noIndex
    ? null
    : range == null && opts.index && opts.index.segs === segs
      ? opts.index
      : use.length > INDEX_FROM
        ? indexSegments(use)
        : null;
  const angles: number[] = [];
  const seen = new Set<string>();
  for (const s of use) {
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
    const t = idx ? castRayIndexed(o, dx, dy, idx) : castRay(o, dx, dy, use);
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
  const index = segs.length > INDEX_FROM ? indexSegments(segs) : undefined;
  for (const v of viewers) {
    if (v.x < 0 || v.y < 0 || v.x > cols || v.y > rows) continue;
    // With no lights, nothing past the viewer's own range counts, so far walls can be skipped.
    const reach = v.range != null && !lights.length ? v.range + 1.5 : null;
    const poly = visibilityPolygon(v, segs, { range: reach, index });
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
