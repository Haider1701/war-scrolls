/**
 * Maps built square by square. One byte per square says what the ground is;
 * the DM's browser turns that into a picture. Pure helpers (no Supabase).
 */
import { clamp, type Pt } from "./battleMap";
import { drawGroundArt } from "./mapArt";

export type TileType = {
  id: number;
  name: string;
  color: string;
  speck: string;
  wall?: boolean;
  liquid?: boolean;
  group?: "basic" | "outdoor" | "town" | "indoor" | "water";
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
  // Added with the Map Builder. Only id 2 is a wall: the server's sight check knows that one.
  { id: 12, name: "Mud", color: "#4e3a26", speck: "#3d2c1b", group: "outdoor" },
  { id: 13, name: "Swamp", color: "#3f4a2c", speck: "#2f5a4a", group: "outdoor" },
  { id: 14, name: "Snow", color: "#e4e9ee", speck: "#c9d3dc", group: "outdoor" },
  { id: 15, name: "Ice", color: "#a9d3e6", speck: "#d6eef7", group: "outdoor" },
  { id: 16, name: "Cobblestone road", color: "#7d766d", speck: "#5f5952", group: "town" },
  { id: 17, name: "Dirt road", color: "#8f7550", speck: "#a3895f", group: "town" },
  { id: 18, name: "Farmland", color: "#6b5233", speck: "#7f9a3e", group: "outdoor" },
  { id: 19, name: "Marble floor", color: "#d9d3c7", speck: "#b9b1a3", group: "indoor" },
  { id: 20, name: "Carpet", color: "#7a2430", speck: "#a3394a", group: "indoor" },
  { id: 21, name: "Tall grass", color: "#5d8a3a", speck: "#79a84b", group: "outdoor" },
  {
    id: 22,
    name: "Shallow water",
    color: "#4f8fb0",
    speck: "#7ab4cf",
    liquid: true,
    group: "water",
  },
  { id: 23, name: "Cave floor", color: "#4a423c", speck: "#3a332e", group: "indoor" },
  { id: 24, name: "Wooden bridge", color: "#8a6239", speck: "#5e3f22", group: "town" },
  { id: 25, name: "Ash", color: "#3c3836", speck: "#5a5450", group: "outdoor" },
  { id: 26, name: "Gravel", color: "#8b857c", speck: "#a29b90", group: "outdoor" },
  { id: 27, name: "Forest floor", color: "#3e5a2c", speck: "#5b4a2a", group: "outdoor" },
  { id: 28, name: "Mountain rock", color: "#5f5a55", speck: "#8a847d", group: "outdoor" },
  { id: 29, name: "Tiled floor", color: "#8a7a64", speck: "#6e604e", group: "indoor" },
];

/** How the Map Builder sorts the kinds of ground. */
export const TILE_GROUPS: { id: NonNullable<TileType["group"]>; label: string }[] = [
  { id: "basic", label: "Basic" },
  { id: "outdoor", label: "Outdoors" },
  { id: "town", label: "Roads and town" },
  { id: "indoor", label: "Indoors" },
  { id: "water", label: "Water and danger" },
];

export function tileGroup(t: TileType): NonNullable<TileType["group"]> {
  if (t.group) return t.group;
  if (t.liquid || t.id === 10) return "water";
  if (t.id === 4 || t.id === 5 || t.id === 8 || t.id === 11) return "outdoor";
  return "basic";
}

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

/** Extra patterns for the kinds of ground that need more than speckles. */
function drawGroundDetail(
  ctx: CanvasRenderingContext2D,
  id: number,
  x: number,
  y: number,
  X: number,
  Y: number,
  px: number,
) {
  const r = (k: number) => hash(y * 7919 + x * 104729 + k * 61);
  const lw = Math.max(1, px * 0.03);
  switch (id) {
    case 16: {
      // Cobbles: rounded stones with dark gaps.
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = lw;
      const n = 3;
      const s = px / n;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const off = j % 2 ? s / 2 : 0;
          ctx.fillStyle = r(i + j * 5) > 0.5 ? "#857e74" : "#736c63";
          ctx.beginPath();
          ctx.ellipse(
            X + ((i * s + off) % px) + s / 2,
            Y + j * s + s / 2,
            s * 0.44,
            s * 0.4,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.stroke();
        }
      break;
    }
    case 17:
    case 12: {
      // Ruts and puddles.
      ctx.strokeStyle = id === 12 ? "rgba(30,20,10,0.45)" : "rgba(80,60,35,0.5)";
      ctx.lineWidth = lw * 2;
      ctx.beginPath();
      ctx.moveTo(X, Y + px * 0.3);
      ctx.lineTo(X + px, Y + px * (0.3 + (r(1) - 0.5) * 0.1));
      ctx.moveTo(X, Y + px * 0.72);
      ctx.lineTo(X + px, Y + px * (0.72 + (r(2) - 0.5) * 0.1));
      ctx.stroke();
      if (id === 12 && r(3) > 0.55) {
        ctx.fillStyle = "rgba(60,80,90,0.45)";
        ctx.beginPath();
        ctx.ellipse(
          X + px * (0.3 + r(4) * 0.4),
          Y + px * (0.3 + r(5) * 0.4),
          px * 0.22,
          px * 0.12,
          r(6) * 3,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      break;
    }
    case 13: {
      ctx.fillStyle = "rgba(40,80,70,0.55)";
      ctx.beginPath();
      ctx.ellipse(
        X + px * (0.25 + r(1) * 0.5),
        Y + px * (0.25 + r(2) * 0.5),
        px * 0.28,
        px * 0.16,
        r(3) * 3,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.strokeStyle = "#6f8a3a";
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const bx = X + px * r(k + 7);
        const by = Y + px * (0.5 + r(k + 9) * 0.45);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + px * 0.04, by - px * 0.25);
      }
      ctx.stroke();
      break;
    }
    case 15: {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(X + px * r(1), Y);
      ctx.lineTo(X + px * r(2), Y + px);
      ctx.stroke();
      break;
    }
    case 18: {
      ctx.strokeStyle = "rgba(40,28,14,0.6)";
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      for (let k = 1; k < 4; k++) {
        ctx.moveTo(X, Y + (k * px) / 4);
        ctx.lineTo(X + px, Y + (k * px) / 4);
      }
      ctx.stroke();
      ctx.fillStyle = "#86a845";
      for (let k = 0; k < 4; k++)
        for (let i = 0; i < 4; i++)
          ctx.fillRect(X + (i + 0.35) * (px / 4), Y + (k + 0.15) * (px / 4), px * 0.06, px * 0.12);
      break;
    }
    case 19: {
      ctx.strokeStyle = "rgba(120,110,95,0.35)";
      ctx.lineWidth = lw;
      ctx.strokeRect(X + 0.5, Y + 0.5, px - 1, px - 1);
      ctx.beginPath();
      ctx.moveTo(X + px * r(1), Y + px * 0.1);
      ctx.quadraticCurveTo(X + px * 0.5, Y + px * r(2), X + px * r(3), Y + px * 0.9);
      ctx.stroke();
      break;
    }
    case 20: {
      ctx.strokeStyle = "rgba(230,190,90,0.35)";
      ctx.lineWidth = lw;
      ctx.strokeRect(X + px * 0.12, Y + px * 0.12, px * 0.76, px * 0.76);
      ctx.beginPath();
      ctx.moveTo(X + px * 0.5, Y + px * 0.3);
      ctx.lineTo(X + px * 0.7, Y + px * 0.5);
      ctx.lineTo(X + px * 0.5, Y + px * 0.7);
      ctx.lineTo(X + px * 0.3, Y + px * 0.5);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 21:
    case 27: {
      ctx.strokeStyle = id === 21 ? "#8cbc55" : "#2c4420";
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const bx = X + px * r(k + 11);
        const by = Y + px * (0.3 + r(k + 13) * 0.7);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - px * 0.05, by - px * 0.22);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + px * 0.05, by - px * 0.2);
      }
      ctx.stroke();
      break;
    }
    case 24: {
      ctx.strokeStyle = "rgba(40,25,10,0.7)";
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let k = 0; k <= 4; k++) {
        ctx.moveTo(X + (k * px) / 4, Y);
        ctx.lineTo(X + (k * px) / 4, Y + px);
      }
      ctx.stroke();
      ctx.fillStyle = "#2a1a0c";
      ctx.fillRect(X + px * 0.1, Y + px * 0.1, px * 0.05, px * 0.05);
      ctx.fillRect(X + px * 0.6, Y + px * 0.8, px * 0.05, px * 0.05);
      break;
    }
    case 28: {
      ctx.strokeStyle = "rgba(20,18,16,0.45)";
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      ctx.moveTo(X + px * r(1) * 0.4, Y + px * 0.2);
      ctx.lineTo(X + px * 0.5, Y + px * (0.4 + r(2) * 0.2));
      ctx.lineTo(X + px * (0.6 + r(3) * 0.4), Y + px * 0.85);
      ctx.stroke();
      break;
    }
    case 29: {
      ctx.strokeStyle = "rgba(40,30,20,0.45)";
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(X + px / 2, Y);
      ctx.lineTo(X + px / 2, Y + px);
      ctx.moveTo(X, Y + px / 2);
      ctx.lineTo(X + px, Y + px / 2);
      ctx.stroke();
      ctx.strokeRect(X + 0.5, Y + 0.5, px - 1, px - 1);
      break;
    }
  }
}

/** Draw the built map at `px` pixels a square. Walls get a shadow on their open sides. */
export function drawTiles(
  ctx: CanvasRenderingContext2D,
  tiles: Uint8Array,
  cols: number,
  rows: number,
  px = TILE_PX,
) {
  // The painted look: textures, soft borders, shores and raised walls.
  if (drawGroundArt(ctx, tiles, cols, rows, px, tileById)) return;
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
      drawGroundDetail(ctx, t.id, x, y, X, Y, px);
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
