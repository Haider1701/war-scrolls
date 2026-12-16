/**
 * Maps built square by square. One byte per square says what the ground is;
 * the DM's browser turns that into a picture. Pure helpers (no Supabase).
 */
import { clamp, type Pt } from "./battleMap";

export type TileType = {
  id: number;
  name: string;
  color: string;
  speck: string;
  wall?: boolean;
  liquid?: boolean;
};

export const TILE_TYPES: TileType[] = [
  { id: 0, name: "Nothing", color: "#0b0806", speck: "#0b0806" },
  { id: 1, name: "Stone floor", color: "#6d655c", speck: "#5d564e" },
  { id: 2, name: "Wall", color: "#2d2723", speck: "#3a332d", wall: true },
  { id: 3, name: "Wooden floor", color: "#7b5735", speck: "#664629" },
  { id: 4, name: "Grass", color: "#4d7a3a", speck: "#5f8f48" },
  { id: 5, name: "Dirt", color: "#7a6243", speck: "#6a5438" },
  { id: 6, name: "Water", color: "#2f628e", speck: "#4a7fab", liquid: true },
  { id: 7, name: "Deep water", color: "#1b3b62", speck: "#28507d", liquid: true },
  { id: 8, name: "Sand", color: "#c7b07a", speck: "#b39b66" },
  { id: 9, name: "Lava", color: "#c2411a", speck: "#f08a2a", liquid: true },
  { id: 10, name: "Pit", color: "#050404", speck: "#120d0a" },
  { id: 11, name: "Rubble", color: "#5b524a", speck: "#7a6f63" },
];

export const TILE_PX = 64;
export const MAX_BUILD_SIDE = 80;

export function tileById(id: number): TileType {
  return TILE_TYPES[id] ?? TILE_TYPES[0];
}

export function newTiles(cols: number, rows: number, fill = 1): Uint8Array {
  return new Uint8Array(cols * rows).fill(clamp(fill, 0, TILE_TYPES.length - 1));
}

export function tilesFromHex(
  hex: string | null | undefined,
  cols: number,
  rows: number,
): Uint8Array | null {
  if (!hex) return null;
  const clean = hex.replace(/^\\x/, "");
  if (clean.length !== cols * rows * 2) return null;
  const out = new Uint8Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  return out;
}

export function tilesToHex(tiles: Uint8Array): string {
  let s = "\\x";
  for (const b of tiles) s += b.toString(16).padStart(2, "0");
  return s;
}

/** Paint a round brush of squares. Changes `tiles` in place; returns whether anything changed. */
export function paintTiles(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  p: Pt,
  radius: number,
  type: number,
): boolean {
  let changed = false;
  const r = Math.max(0.5, radius);
  const x0 = Math.max(0, Math.floor(p.x - r));
  const x1 = Math.min(cols - 1, Math.floor(p.x + r));
  const y0 = Math.max(0, Math.floor(p.y - r));
  const y1 = Math.min(rows - 1, Math.floor(p.y + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > r) continue;
      const i = y * cols + x;
      if (tiles[i] !== type) {
        tiles[i] = type;
        changed = true;
      }
    }
  }
  return changed;
}

/** Fill a box of squares. Returns a new array. */
export function fillTilesRect(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  a: Pt,
  b: Pt,
  type: number,
): Uint8Array {
  const out = new Uint8Array(tiles);
  const x0 = clamp(Math.floor(Math.min(a.x, b.x)), 0, cols - 1);
  const x1 = clamp(Math.ceil(Math.max(a.x, b.x)) - 1, 0, cols - 1);
  const y0 = clamp(Math.floor(Math.min(a.y, b.y)), 0, rows - 1);
  const y1 = clamp(Math.ceil(Math.max(a.y, b.y)) - 1, 0, rows - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out[y * cols + x] = type;
  return out;
}

/** A small repeatable random number per square, so the picture looks the same every time. */
export function hash(n: number) {
  let h = (n | 0) * 374761393;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Draw the built map at `px` pixels a square. Walls get a shadow on their open sides. */
export function drawTiles(
  ctx: CanvasRenderingContext2D,
  tiles: Uint8Array,
  cols: number,
  rows: number,
  px = TILE_PX,
) {
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= cols || y >= rows ? 2 : tiles[y * cols + x];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const t = tileById(at(x, y));
      const X = x * px;
      const Y = y * px;
      ctx.fillStyle = t.color;
      ctx.fillRect(X, Y, px, px);
      if (t.id === 0 || t.id === 10) continue;
      // Speckles for texture.
      ctx.fillStyle = t.speck;
      const n = t.liquid ? 3 : 7;
      for (let k = 0; k < n; k++) {
        const r1 = hash(y * 7919 + x * 104729 + k * 31);
        const r2 = hash(x * 7919 + y * 104729 + k * 17);
        const s = t.liquid ? px * 0.35 : px * (0.04 + 0.06 * hash(k + x + y * 13));
        if (t.liquid) ctx.fillRect(X + r1 * (px - s), Y + r2 * px, s, Math.max(1, px * 0.03));
        else ctx.fillRect(X + r1 * (px - s), Y + r2 * (px - s), s, s);
      }
      if (t.id === 1 || t.id === 3) {
        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = Math.max(1, px * 0.02);
        ctx.strokeRect(X + 0.5, Y + 0.5, px - 1, px - 1);
        if (t.id === 3) {
          ctx.beginPath();
          for (let k = 1; k < 4; k++) {
            ctx.moveTo(X, Y + (k * px) / 4);
            ctx.lineTo(X + px, Y + (k * px) / 4);
          }
          ctx.stroke();
        }
      }
    }
  }
  // Walls: light top edge and a shadow onto the floor next to them.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!tileById(at(x, y)).wall) continue;
      const X = x * px;
      const Y = y * px;
      ctx.fillStyle = "rgba(255,240,220,0.10)";
      ctx.fillRect(X, Y, px, Math.max(2, px * 0.08));
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      if (!tileById(at(x, y + 1)).wall) ctx.fillRect(X, Y + px, px, Math.max(2, px * 0.12));
      if (!tileById(at(x + 1, y)).wall) ctx.fillRect(X + px, Y, Math.max(2, px * 0.1), px);
    }
  }
}
