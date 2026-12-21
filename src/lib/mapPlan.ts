/**
 * A small helper for laying out built maps in code: paint grounds in boxes,
 * blobs and roads, build rooms with walls and doors, and put or scatter
 * objects without stacking them on top of each other. Used for the maps
 * that come with the premade campaigns. Pure (no Supabase, no canvas).
 */
import { fitObject, footprint, objectDef, type MapObject } from "./mapObjects";

/** Ground ids (see TILE_TYPES in battleTiles). */
export const G = {
  stone: 1,
  wall: 2,
  wood: 3,
  grass: 4,
  dirt: 5,
  water: 6,
  deep: 7,
  sand: 8,
  lava: 9,
  pit: 10,
  rubble: 11,
  mud: 12,
  swamp: 13,
  snow: 14,
  ice: 15,
  cobble: 16,
  road: 17,
  farm: 18,
  marble: 19,
  carpet: 20,
  tallgrass: 21,
  shallow: 22,
  cave: 23,
  bridge: 24,
  ash: 25,
  gravel: 26,
  forest: 27,
  rock: 28,
  tiles: 29,
} as const;

type Pt = [number, number];
type PutOpts = { w?: number; h?: number; rot?: number; label?: string; solid?: boolean };

export class MapPlan {
  readonly tiles: Uint8Array;
  readonly objects: MapObject[] = [];
  private seq = 0;
  private seed: number;

  constructor(
    readonly cols: number,
    readonly rows: number,
    fill: number,
    seed = 1,
  ) {
    this.tiles = new Uint8Array(cols * rows).fill(fill);
    this.seed = seed;
  }

  /** A repeatable random number, 0..1. */
  rnd(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return -1;
    return this.tiles[y * this.cols + x];
  }

  set(x: number, y: number, t: number) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    this.tiles[y * this.cols + x] = t;
  }

  rect(x: number, y: number, w: number, h: number, t: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, t);
    return this;
  }

  /** A rough round patch; `rough` 0..1 makes the edge ragged. */
  blob(cx: number, cy: number, rx: number, ry: number, t: number, rough = 0.25) {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1 - rough * 0.5 + this.hash(x, y) * rough) this.set(x, y, t);
      }
    return this;
  }

  /** A road or river through points, `width` squares wide. */
  path(points: Pt[], width: number, t: number, wobble = 0) {
    const r = width / 2;
    for (let k = 0; k < points.length - 1; k++) {
      const [ax, ay] = points[k];
      const [bx, by] = points[k + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 3);
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const w = wobble ? (this.hash(Math.round(ax + f * 10), k * 7 + i) - 0.5) * wobble : 0;
        const cx = ax + (bx - ax) * f + w;
        const cy = ay + (by - ay) * f + w;
        for (let y = Math.floor(cy - r); y <= cy + r; y++)
          for (let x = Math.floor(cx - r); x <= cx + r; x++)
            if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r + 0.15) this.set(x, y, t);
      }
    }
    return this;
  }

  /** Sprinkle a ground over a box (for patches of tall grass, rubble…). */
  speckle(x: number, y: number, w: number, h: number, t: number, density: number, onlyOn?: number) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++)
        if (
          this.hash(i * 3, j * 5) < density &&
          (onlyOn === undefined || this.get(i, j) === onlyOn)
        )
          this.set(i, j, t);
    return this;
  }

  /** A room: walls round the edge, floor inside, gaps for doors. */
  room(
    x: number,
    y: number,
    w: number,
    h: number,
    floor: number,
    doors: Pt[] = [],
    wall: number = G.wall,
  ) {
    this.rect(x, y, w, h, wall);
    this.rect(x + 1, y + 1, w - 2, h - 2, floor);
    for (const [dx, dy] of doors) this.set(dx, dy, floor);
    return this;
  }

  /** Put an object with its top-left corner at (x, y). Unknown kinds throw, so typos show up in tests. */
  put(kind: string, x: number, y: number, opts: PutOpts = {}): MapObject {
    const def = objectDef(kind);
    if (!def) throw new Error(`Unknown map object: ${kind}`);
    const o = fitObject(
      {
        id: `p${(this.seq++).toString(36)}`,
        kind,
        x,
        y,
        w: opts.w ?? def.w,
        h: opts.h ?? def.h,
        rot: opts.rot ?? 0,
        label: opts.label,
        solid: opts.solid ?? !!def.solid,
      },
      this.cols,
      this.rows,
    );
    this.objects.push(o);
    return o;
  }

  /** True when an object's footprint at (x,y) would overlap another or sit on a forbidden ground. */
  blocked(x: number, y: number, w: number, h: number, avoid: number[] = []) {
    if (x < 0 || y < 0 || x + w > this.cols || y + h > this.rows) return true;
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) if (avoid.includes(this.get(i, j))) return true;
    return this.objects.some((o) => {
      const f = footprint(o);
      return x < o.x + f.w && x + w > o.x && y < o.y + f.h && y + h > o.y;
    });
  }

  /** Scatter objects over a box, skipping spots that are taken or on grounds in `avoid`. */
  scatter(
    kinds: string[],
    x: number,
    y: number,
    w: number,
    h: number,
    count: number,
    avoid: number[] = [],
  ) {
    let placed = 0;
    for (let tries = 0; tries < count * 12 && placed < count; tries++) {
      const kind = kinds[Math.floor(this.rnd() * kinds.length)];
      const def = objectDef(kind);
      if (!def) throw new Error(`Unknown map object: ${kind}`);
      const px = x + Math.floor(this.rnd() * Math.max(1, w - def.w + 1));
      const py = y + Math.floor(this.rnd() * Math.max(1, h - def.h + 1));
      if (this.blocked(px, py, def.w, def.h, avoid)) continue;
      this.put(kind, px, py);
      placed++;
    }
    return placed;
  }

  private hash(x: number, y: number) {
    let n = (x * 374761393 + y * 668265263 + 12345) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
}
