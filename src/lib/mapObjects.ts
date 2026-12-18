/**
 * Things the DM can drop onto a built map in the Map Builder: houses, castles,
 * trees, campfires, stairs, furniture, and the symbols of a world map.
 *
 * Every object is drawn here with plain canvas shapes (no picture files), seen
 * from above. Positions and sizes are in grid squares. An object keeps its own
 * width and height; turned 90° or 270° its footprint on the map swaps them.
 * Pure helpers: no Supabase.
 */
import { hash } from "./battleTiles";

export type MapObject = {
  id: string;
  kind: string;
  /** Top-left corner of the footprint, in squares. */
  x: number;
  y: number;
  /** Size before turning, in squares. */
  w: number;
  h: number;
  /** 0, 90, 180 or 270. */
  rot: number;
  label?: string;
  /** Blocks sight on a battle map (fog reveals stop at it). */
  solid?: boolean;
};

export type ObjectCategory =
  | "buildings"
  | "nature"
  | "camp"
  | "furniture"
  | "dungeon"
  | "water"
  | "world";

export const OBJECT_CATEGORIES: { id: ObjectCategory; label: string; icon: string }[] = [
  { id: "buildings", label: "Buildings", icon: "🏠" },
  { id: "nature", label: "Nature", icon: "🌳" },
  { id: "camp", label: "Camp and village", icon: "🔥" },
  { id: "furniture", label: "Tavern and rooms", icon: "🍺" },
  { id: "dungeon", label: "Dungeon", icon: "💀" },
  { id: "water", label: "Water and travel", icon: "⛵" },
  { id: "world", label: "World map", icon: "🗺️" },
];

type Draw = (ctx: CanvasRenderingContext2D, W: number, H: number) => void;

export type ObjectDef = {
  id: string;
  name: string;
  category: ObjectCategory;
  w: number;
  h: number;
  /** Blocks sight by default on a battle map. */
  solid?: boolean;
  /** Words people might search for. */
  tags?: string;
  draw: Draw;
};

export const MAX_OBJECTS = 600;
export const MAX_OBJECT_SIDE = 12;

// ---------------------------------------------------------------- drawing helpers

const TAU = Math.PI * 2;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
}

/** A soft drop shadow for whatever is drawn inside `fn`. */
function shadowed(ctx: CanvasRenderingContext2D, u: number, fn: () => void) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = u * 0.12;
  ctx.shadowOffsetX = u * 0.05;
  ctx.shadowOffsetY = u * 0.07;
  fn();
  ctx.restore();
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, pts: number[]) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.5, width);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}

/** A roof seen from above: two slopes meeting at a ridge along the long side. */
function gableRoof(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  light: string,
  dark: string,
  inset = 0.06,
) {
  const u = Math.min(W, H);
  const x = -W / 2 + u * inset;
  const y = -H / 2 + u * inset;
  const w = W - u * inset * 2;
  const h = H - u * inset * 2;
  const along = w >= h;
  shadowed(ctx, u, () => {
    ctx.fillStyle = dark;
    rr(ctx, x, y, w, h, u * 0.03);
    ctx.fill();
  });
  ctx.fillStyle = light;
  if (along) ctx.fillRect(x, y, w, h / 2);
  else ctx.fillRect(x, y, w / 2, h);
  // Shingle rows.
  ctx.strokeStyle = "rgba(0,0,0,0.22)";
  ctx.lineWidth = Math.max(0.5, u * 0.015);
  ctx.beginPath();
  const step = u * 0.12;
  if (along) {
    for (let k = y + step; k < y + h; k += step) {
      ctx.moveTo(x, k);
      ctx.lineTo(x + w, k);
    }
  } else {
    for (let k = x + step; k < x + w; k += step) {
      ctx.moveTo(k, y);
      ctx.lineTo(k, y + h);
    }
  }
  ctx.stroke();
  // Ridge.
  if (along) line(ctx, "rgba(255,240,210,0.35)", u * 0.04, [x, 0, x + w, 0]);
  else line(ctx, "rgba(255,240,210,0.35)", u * 0.04, [0, y, 0, y + h]);
}

function chimney(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = "#5b4636";
  ctx.fillRect(x - s / 2, y - s / 2, s, s);
  ctx.fillStyle = "#1d1410";
  ctx.fillRect(x - s / 4, y - s / 4, s / 2, s / 2);
}

/** A tree crown made of overlapping leafy blobs. */
function crown(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  dark: string,
  light: string,
) {
  shadowed(ctx, r * 2, () => {
    ctx.fillStyle = dark;
    circle(ctx, cx, cy, r);
    ctx.fill();
  });
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + hash(seed + k) * 0.6;
    const d = r * (0.45 + hash(seed + k * 3) * 0.2);
    ctx.fillStyle = k % 2 ? dark : light;
    circle(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.42 + hash(seed + k * 7) * 0.12));
    ctx.fill();
  }
  ctx.fillStyle = light;
  circle(ctx, cx - r * 0.15, cy - r * 0.15, r * 0.45);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,220,0.12)";
  circle(ctx, cx - r * 0.3, cy - r * 0.3, r * 0.25);
  ctx.fill();
}

function pine(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  shadowed(ctx, r * 2, () => {
    ctx.fillStyle = "#1f4a2a";
    star(ctx, cx, cy, r, r * 0.55, 9);
    ctx.fill();
  });
  ctx.fillStyle = "#2e6b3a";
  star(ctx, cx, cy, r * 0.7, r * 0.38, 9, 0.3);
  ctx.fill();
  ctx.fillStyle = "#3f8a4a";
  star(ctx, cx, cy, r * 0.38, r * 0.2, 7, 0.6);
  ctx.fill();
}

function star(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ro: number,
  ri: number,
  n: number,
  spin = 0,
) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro;
    const a = spin + (i / (n * 2)) * TAU - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function rock(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed: number) {
  const pts: [number, number][] = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const d = r * (0.75 + hash(seed + i) * 0.25);
    pts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.85]);
  }
  shadowed(ctx, r * 2, () => {
    ctx.fillStyle = "#6c6660";
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  });
  ctx.fillStyle = "#8b847c";
  ctx.beginPath();
  ctx.moveTo(pts[4][0], pts[4][1]);
  for (const i of [5, 6, 7, 0]) ctx.lineTo(pts[i][0] * 0.9 + cx * 0.1, pts[i][1] * 0.9 + cy * 0.1);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();
  line(ctx, "rgba(0,0,0,0.3)", r * 0.06, [
    cx - r * 0.3,
    cy + r * 0.1,
    cx + r * 0.1,
    cy - r * 0.05,
    cx + r * 0.35,
    cy + r * 0.25,
  ]);
}

function crenellated(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  u: number,
) {
  shadowed(ctx, u, () => {
    ctx.fillStyle = "#6f6a63";
    ctx.fillRect(x, y, w, h);
  });
  ctx.fillStyle = "#837d75";
  ctx.fillRect(x + u * 0.04, y + u * 0.04, w - u * 0.08, h - u * 0.08);
  // Merlons along the edges.
  ctx.fillStyle = "#58534d";
  const m = u * 0.12;
  if (w >= h) {
    for (let k = x; k < x + w - m / 2; k += m * 2) {
      ctx.fillRect(k, y, m, h * 0.22);
      ctx.fillRect(k, y + h * 0.78, m, h * 0.22);
    }
  } else {
    for (let k = y; k < y + h - m / 2; k += m * 2) {
      ctx.fillRect(x, k, w * 0.22, m);
      ctx.fillRect(x + w * 0.78, k, w * 0.22, m);
    }
  }
}

function roundTower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  roof?: string,
) {
  shadowed(ctx, r * 2, () => {
    ctx.fillStyle = "#68625b";
    circle(ctx, cx, cy, r);
    ctx.fill();
  });
  if (roof) {
    ctx.fillStyle = roof;
    circle(ctx, cx, cy, r * 0.86);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = Math.max(0.5, r * 0.05);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    }
    ctx.stroke();
    return;
  }
  ctx.fillStyle = "#7f7a72";
  circle(ctx, cx, cy, r * 0.72);
  ctx.fill();
  ctx.fillStyle = "#544f49";
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    circle(ctx, cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86, r * 0.12);
    ctx.fill();
  }
}

function flame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.2);
  g.addColorStop(0, "rgba(255,190,80,0.55)");
  g.addColorStop(1, "rgba(255,120,30,0)");
  ctx.fillStyle = g;
  circle(ctx, cx, cy, r * 2.2);
  ctx.fill();
  ctx.fillStyle = "#e8541c";
  star(ctx, cx, cy, r, r * 0.55, 6);
  ctx.fill();
  ctx.fillStyle = "#ffb43a";
  star(ctx, cx, cy, r * 0.65, r * 0.35, 6, 0.4);
  ctx.fill();
  ctx.fillStyle = "#fff1b0";
  circle(ctx, cx, cy, r * 0.25);
  ctx.fill();
}

function planks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  u: number,
  color = "#8a6239",
  across = false,
) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(40,22,8,0.6)";
  ctx.lineWidth = Math.max(0.5, u * 0.02);
  ctx.beginPath();
  const step = u * 0.16;
  if (across)
    for (let k = y + step; k < y + h; k += step) {
      ctx.moveTo(x, k);
      ctx.lineTo(x + w, k);
    }
  else
    for (let k = x + step; k < x + w; k += step) {
      ctx.moveTo(k, y);
      ctx.lineTo(k, y + h);
    }
  ctx.stroke();
}

function chair(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.fillStyle = "#5e3f22";
  rr(ctx, cx - s / 2, cy - s / 2, s, s, s * 0.15);
  ctx.fill();
  ctx.fillStyle = "#7b5735";
  rr(ctx, cx - s * 0.35, cy - s * 0.35, s * 0.7, s * 0.7, s * 0.1);
  ctx.fill();
}

function house(ctx: CanvasRenderingContext2D, W: number, H: number, light: string, dark: string) {
  const u = Math.min(W, H);
  gableRoof(ctx, W, H, light, dark);
  chimney(ctx, W * 0.25, H >= W ? H * 0.25 : -H * 0.2, u * 0.16);
}

function mountain(
  ctx: CanvasRenderingContext2D,
  cx: number,
  by: number,
  w: number,
  h: number,
  snow = true,
) {
  ctx.fillStyle = "#6f655a";
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, by);
  ctx.lineTo(cx, by - h);
  ctx.lineTo(cx + w / 2, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#4e463e";
  ctx.beginPath();
  ctx.moveTo(cx, by - h);
  ctx.lineTo(cx + w / 2, by);
  ctx.lineTo(cx + w * 0.05, by);
  ctx.closePath();
  ctx.fill();
  if (snow) {
    ctx.fillStyle = "#eef2f5";
    ctx.beginPath();
    ctx.moveTo(cx, by - h);
    ctx.lineTo(cx - w * 0.16, by - h * 0.66);
    ctx.lineTo(cx - w * 0.05, by - h * 0.72);
    ctx.lineTo(cx + w * 0.04, by - h * 0.62);
    ctx.lineTo(cx + w * 0.16, by - h * 0.68);
    ctx.closePath();
    ctx.fill();
  }
  line(ctx, "rgba(30,25,20,0.6)", w * 0.03, [cx - w / 2, by, cx, by - h, cx + w / 2, by]);
}

function smallHouse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  roof = "#a2452f",
) {
  ctx.fillStyle = "#d8c7a4";
  ctx.fillRect(cx - s / 2, cy - s * 0.1, s, s * 0.55);
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.62, cy - s * 0.05);
  ctx.lineTo(cx, cy - s * 0.55);
  ctx.lineTo(cx + s * 0.62, cy - s * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#3a2618";
  ctx.fillRect(cx - s * 0.1, cy + s * 0.15, s * 0.2, s * 0.3);
  line(ctx, "rgba(0,0,0,0.5)", s * 0.05, [
    cx - s * 0.62,
    cy - s * 0.05,
    cx,
    cy - s * 0.55,
    cx + s * 0.62,
    cy - s * 0.05,
  ]);
}

function worldTree(ctx: CanvasRenderingContext2D, cx: number, by: number, s: number) {
  ctx.fillStyle = "#4a3020";
  ctx.fillRect(cx - s * 0.06, by - s * 0.25, s * 0.12, s * 0.25);
  ctx.fillStyle = "#2f6b35";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.35, by - s * 0.2);
  ctx.lineTo(cx, by - s);
  ctx.lineTo(cx + s * 0.35, by - s * 0.2);
  ctx.closePath();
  ctx.fill();
  line(ctx, "rgba(15,35,15,0.7)", s * 0.05, [
    cx - s * 0.35,
    by - s * 0.2,
    cx,
    by - s,
    cx + s * 0.35,
    by - s * 0.2,
    cx - s * 0.35,
    by - s * 0.2,
  ]);
}

/** Parchment-style label disc used behind world symbols so they read on any ground. */
function worldBadge(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const u = Math.min(W, H);
  ctx.fillStyle = "rgba(240,225,190,0.22)";
  rr(ctx, -W / 2 + u * 0.05, -H / 2 + u * 0.05, W - u * 0.1, H - u * 0.1, u * 0.2);
  ctx.fill();
}

// ---------------------------------------------------------------- the catalogue

export const OBJECT_DEFS: ObjectDef[] = [
  // ---------- buildings
  {
    id: "house",
    name: "House",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "home cottage building roof",
    draw: (c, W, H) => house(c, W, H, "#a2563a", "#7c3f28"),
  },
  {
    id: "cottage",
    name: "Thatched cottage",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "house home straw farm",
    draw: (c, W, H) => {
      gableRoof(c, W, H, "#c9a45a", "#9c7c3e");
      const u = Math.min(W, H);
      c.strokeStyle = "rgba(90,60,20,0.35)";
      c.lineWidth = Math.max(0.5, u * 0.02);
      c.beginPath();
      for (let i = 0; i < 18; i++) {
        const x = -W / 2 + W * hash(i * 13);
        const y = -H / 2 + H * hash(i * 17);
        c.moveTo(x, y);
        c.lineTo(x + u * 0.02, y + u * 0.1);
      }
      c.stroke();
    },
  },
  {
    id: "tavern",
    name: "Tavern",
    category: "buildings",
    w: 4,
    h: 3,
    solid: true,
    tags: "inn pub bar building",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      house(c, W, H, "#6d4a8a", "#4f3366");
      // Hanging sign with a mug.
      c.fillStyle = "#5e3f22";
      c.fillRect(-u * 0.2, H / 2 - u * 0.12, u * 0.4, u * 0.2);
      c.fillStyle = "#e0b04a";
      c.fillRect(-u * 0.08, H / 2 - u * 0.09, u * 0.12, u * 0.14);
      c.fillStyle = "#fff6d8";
      c.fillRect(-u * 0.08, H / 2 - u * 0.09, u * 0.12, u * 0.04);
    },
  },
  {
    id: "shop",
    name: "Shop with awning",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "store market smithy",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      gableRoof(c, W, H * 0.8, "#4f6f8f", "#3a5670");
      c.save();
      c.translate(0, H * 0.4);
      for (let i = 0; i < 6; i++) {
        c.fillStyle = i % 2 ? "#e9e1d0" : "#b8382f";
        c.fillRect(
          -W / 2 + u * 0.08 + (i * (W - u * 0.16)) / 6,
          -H * 0.06,
          (W - u * 0.16) / 6,
          H * 0.12,
        );
      }
      c.restore();
    },
  },
  {
    id: "barn",
    name: "Barn",
    category: "buildings",
    w: 4,
    h: 3,
    solid: true,
    tags: "farm stable",
    draw: (c, W, H) => {
      gableRoof(c, W, H, "#9e2f25", "#741f18");
      const u = Math.min(W, H);
      line(c, "#efe3cc", u * 0.04, [-W * 0.42, -H * 0.42, W * 0.42, H * 0.42]);
      line(c, "#efe3cc", u * 0.04, [-W * 0.42, H * 0.42, W * 0.42, -H * 0.42]);
    },
  },
  {
    id: "castle",
    name: "Castle",
    category: "buildings",
    w: 6,
    h: 6,
    solid: true,
    tags: "fort fortress keep stronghold",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      const t = u * 0.12;
      // Courtyard.
      c.fillStyle = "#7d766d";
      c.fillRect(-W / 2 + t, -H / 2 + t, W - t * 2, H - t * 2);
      crenellated(c, -W / 2 + t * 0.5, -H / 2 + t * 0.5, W - t, t, u * 0.5);
      crenellated(c, -W / 2 + t * 0.5, H / 2 - t * 1.5, W - t, t, u * 0.5);
      crenellated(c, -W / 2 + t * 0.5, -H / 2 + t * 0.5, t, H - t, u * 0.5);
      crenellated(c, W / 2 - t * 1.5, -H / 2 + t * 0.5, t, H - t, u * 0.5);
      // Keep.
      c.save();
      c.translate(0, -H * 0.05);
      gableRoof(c, W * 0.42, H * 0.36, "#5a5f73", "#40445a");
      c.restore();
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        roundTower(c, sx * (W / 2 - t), sy * (H / 2 - t), t * 1.3, "#3f4a6a");
      // Gate.
      c.fillStyle = "#3a2618";
      c.fillRect(-u * 0.08, H / 2 - t * 1.6, u * 0.16, t * 1.2);
    },
  },
  {
    id: "castle_wall",
    name: "Castle wall",
    category: "buildings",
    w: 4,
    h: 1,
    solid: true,
    tags: "rampart battlement fort",
    draw: (c, W, H) => crenellated(c, -W / 2, -H / 2 + H * 0.15, W, H * 0.7, Math.min(W, H) * 1.6),
  },
  {
    id: "tower",
    name: "Round tower",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "watchtower castle wizard",
    draw: (c, W, H) => roundTower(c, 0, 0, Math.min(W, H) * 0.46),
  },
  {
    id: "wizard_tower",
    name: "Wizard tower",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "mage spire magic",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      roundTower(c, 0, 0, u * 0.46, "#3b2d6b");
      c.fillStyle = "#ffe48a";
      star(c, 0, 0, u * 0.12, u * 0.05, 5);
      c.fill();
    },
  },
  {
    id: "gatehouse",
    name: "Gatehouse",
    category: "buildings",
    w: 3,
    h: 2,
    solid: true,
    tags: "gate entrance castle",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      crenellated(c, -W / 2, -H / 2 + H * 0.15, W, H * 0.7, u);
      c.fillStyle = "#3a2618";
      c.fillRect(-W * 0.14, -H / 2 + H * 0.1, W * 0.28, H * 0.8);
      c.strokeStyle = "#1a1a1a";
      c.lineWidth = Math.max(0.5, u * 0.03);
      c.beginPath();
      for (let k = -2; k <= 2; k++) {
        c.moveTo(k * W * 0.05, -H / 2 + H * 0.1);
        c.lineTo(k * W * 0.05, H / 2 - H * 0.1);
      }
      c.stroke();
      roundTower(c, -W / 2 + u * 0.3, 0, u * 0.32);
      roundTower(c, W / 2 - u * 0.3, 0, u * 0.32);
    },
  },
  {
    id: "temple",
    name: "Temple",
    category: "buildings",
    w: 4,
    h: 4,
    solid: true,
    tags: "church shrine chapel cathedral",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      gableRoof(c, W, H, "#b9b2a5", "#958d80");
      shadowed(c, u, () => {
        c.fillStyle = "#c9b27a";
        circle(c, 0, 0, u * 0.24);
        c.fill();
      });
      c.fillStyle = "#e0c98e";
      circle(c, -u * 0.05, -u * 0.05, u * 0.15);
      c.fill();
      line(c, "#f7e7b0", u * 0.04, [0, -u * 0.1, 0, u * 0.1]);
      line(c, "#f7e7b0", u * 0.04, [-u * 0.06, -u * 0.03, u * 0.06, -u * 0.03]);
    },
  },
  {
    id: "hut",
    name: "Round hut",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "yurt shack straw",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.44;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#a88848";
        circle(c, 0, 0, r);
        c.fill();
      });
      c.strokeStyle = "rgba(80,55,20,0.5)";
      c.lineWidth = Math.max(0.5, r * 0.05);
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.stroke();
      c.fillStyle = "#5e3f22";
      circle(c, 0, 0, r * 0.15);
      c.fill();
    },
  },
  {
    id: "ruins",
    name: "Ruined walls",
    category: "buildings",
    w: 3,
    h: 3,
    tags: "ruin broken old abandoned",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      const t = u * 0.14;
      c.fillStyle = "#6c655d";
      shadowed(c, u, () => {
        c.fillRect(-W / 2, -H / 2, W * 0.7, t);
        c.fillRect(-W / 2, -H / 2, t, H * 0.55);
        c.fillRect(W / 2 - t, H * 0.05, t, H * 0.45);
        c.fillRect(-W * 0.1, H / 2 - t, W * 0.6, t);
      });
      for (let i = 0; i < 9; i++)
        rock(c, -W / 2 + W * hash(i * 31), -H / 2 + H * hash(i * 37), u * 0.06, i * 11);
    },
  },
  {
    id: "windmill",
    name: "Windmill",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "mill farm",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      roundTower(c, 0, 0, u * 0.3, "#8a5a36");
      c.save();
      c.rotate(0.35);
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2);
        c.fillStyle = "#e6dcc6";
        c.fillRect(-u * 0.05, -u * 0.5, u * 0.1, u * 0.42);
        c.strokeStyle = "#5e3f22";
        c.lineWidth = Math.max(0.5, u * 0.015);
        c.strokeRect(-u * 0.05, -u * 0.5, u * 0.1, u * 0.42);
      }
      c.restore();
      c.fillStyle = "#3a2618";
      circle(c, 0, 0, u * 0.06);
      c.fill();
    },
  },
  {
    id: "well",
    name: "Well",
    category: "camp",
    w: 1,
    h: 1,
    solid: true,
    tags: "water village",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.4;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#7d766d";
        circle(c, 0, 0, r);
        c.fill();
      });
      c.fillStyle = "#1c3550";
      circle(c, 0, 0, r * 0.62);
      c.fill();
      line(c, "#5e3f22", r * 0.18, [-r, 0, r, 0]);
    },
  },
  {
    id: "market_stall",
    name: "Market stall",
    category: "camp",
    w: 2,
    h: 1,
    tags: "shop vendor trader fair",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#b8382f";
        c.fillRect(-W / 2 + u * 0.05, -H / 2 + u * 0.05, W - u * 0.1, H - u * 0.1);
      });
      for (let i = 0; i < 6; i++) {
        if (i % 2) continue;
        c.fillStyle = "#efe3cc";
        c.fillRect(
          -W / 2 + u * 0.05 + (i * (W - u * 0.1)) / 6,
          -H / 2 + u * 0.05,
          (W - u * 0.1) / 6,
          H - u * 0.1,
        );
      }
    },
  },

  // ---------- nature
  {
    id: "oak",
    name: "Big tree",
    category: "nature",
    w: 2,
    h: 2,
    tags: "oak tree forest woods",
    draw: (c, W, H) => crown(c, 0, 0, Math.min(W, H) * 0.47, 3, "#2f5f2a", "#4a8a3a"),
  },
  {
    id: "tree",
    name: "Tree",
    category: "nature",
    w: 1,
    h: 1,
    tags: "oak forest woods",
    draw: (c, W, H) => crown(c, 0, 0, Math.min(W, H) * 0.46, 9, "#335f2c", "#55933f"),
  },
  {
    id: "pine",
    name: "Pine tree",
    category: "nature",
    w: 1,
    h: 1,
    tags: "fir conifer forest snow",
    draw: (c, W, H) => pine(c, 0, 0, Math.min(W, H) * 0.48),
  },
  {
    id: "autumn_tree",
    name: "Autumn tree",
    category: "nature",
    w: 2,
    h: 2,
    tags: "fall orange leaves",
    draw: (c, W, H) => crown(c, 0, 0, Math.min(W, H) * 0.46, 21, "#9a4a1c", "#d8862e"),
  },
  {
    id: "dead_tree",
    name: "Dead tree",
    category: "nature",
    w: 1,
    h: 1,
    tags: "spooky bare haunted",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#3d2b1f";
      circle(c, 0, 0, u * 0.1);
      c.fill();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + hash(i) * 0.5;
        line(c, "#4d3727", u * 0.05, [0, 0, Math.cos(a) * u * 0.42, Math.sin(a) * u * 0.42]);
        line(c, "#4d3727", u * 0.03, [
          Math.cos(a) * u * 0.25,
          Math.sin(a) * u * 0.25,
          Math.cos(a + 0.5) * u * 0.38,
          Math.sin(a + 0.5) * u * 0.38,
        ]);
      }
    },
  },
  {
    id: "bush",
    name: "Bush",
    category: "nature",
    w: 1,
    h: 1,
    tags: "shrub hedge plant",
    draw: (c, W, H) => crown(c, 0, 0, Math.min(W, H) * 0.32, 41, "#3b6a2e", "#5c9a45"),
  },
  {
    id: "rock",
    name: "Rock",
    category: "nature",
    w: 1,
    h: 1,
    tags: "stone",
    draw: (c, W, H) => rock(c, 0, 0, Math.min(W, H) * 0.36, 5),
  },
  {
    id: "boulder",
    name: "Boulder",
    category: "nature",
    w: 2,
    h: 2,
    solid: true,
    tags: "big rock stone",
    draw: (c, W, H) => rock(c, 0, 0, Math.min(W, H) * 0.46, 17),
  },
  {
    id: "rocks",
    name: "Pile of rocks",
    category: "nature",
    w: 2,
    h: 1,
    tags: "stones rubble",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      rock(c, -W * 0.25, 0, u * 0.3, 2);
      rock(c, W * 0.15, -H * 0.1, u * 0.35, 7);
      rock(c, W * 0.32, H * 0.2, u * 0.2, 13);
    },
  },
  {
    id: "log",
    name: "Fallen log",
    category: "nature",
    w: 2,
    h: 1,
    tags: "tree trunk wood",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#5a3d24";
        rr(c, -W / 2 + u * 0.1, -H * 0.22, W - u * 0.2, H * 0.44, H * 0.22);
        c.fill();
      });
      line(c, "rgba(30,18,8,0.5)", u * 0.03, [-W * 0.35, -H * 0.05, W * 0.3, -H * 0.08]);
      c.fillStyle = "#c79a64";
      circle(c, W / 2 - u * 0.14, 0, H * 0.2);
      c.fill();
    },
  },
  {
    id: "stump",
    name: "Tree stump",
    category: "nature",
    w: 1,
    h: 1,
    tags: "wood",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.28;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#5a3d24";
        circle(c, 0, 0, r);
        c.fill();
      });
      c.fillStyle = "#c79a64";
      circle(c, 0, 0, r * 0.8);
      c.fill();
      c.strokeStyle = "rgba(90,55,25,0.6)";
      c.lineWidth = Math.max(0.5, r * 0.06);
      for (const k of [0.25, 0.5]) {
        circle(c, 0, 0, r * k);
        c.stroke();
      }
    },
  },
  {
    id: "flowers",
    name: "Flowers",
    category: "nature",
    w: 1,
    h: 1,
    tags: "garden plants meadow",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      const cols = ["#e85a8a", "#f2d04a", "#ffffff", "#9a6ae0"];
      for (let i = 0; i < 9; i++) {
        c.fillStyle = cols[i % 4];
        circle(c, (hash(i * 3) - 0.5) * u * 0.8, (hash(i * 5) - 0.5) * u * 0.8, u * 0.06);
        c.fill();
      }
    },
  },
  {
    id: "mushrooms",
    name: "Mushrooms",
    category: "nature",
    w: 1,
    h: 1,
    tags: "fungi fey forest",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 5; i++) {
        const x = (hash(i * 7) - 0.5) * u * 0.6;
        const y = (hash(i * 11) - 0.5) * u * 0.6;
        c.fillStyle = "#c0392b";
        circle(c, x, y, u * (0.08 + hash(i) * 0.06));
        c.fill();
        c.fillStyle = "#fff";
        circle(c, x - u * 0.02, y - u * 0.02, u * 0.02);
        c.fill();
      }
    },
  },
  {
    id: "crystal",
    name: "Crystals",
    category: "nature",
    w: 1,
    h: 1,
    tags: "gem magic cave",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 4; i++) {
        c.save();
        c.rotate(i * 1.6);
        c.fillStyle = i % 2 ? "#7fd1ff" : "#b48cff";
        c.beginPath();
        c.moveTo(0, -u * 0.42);
        c.lineTo(u * 0.08, 0);
        c.lineTo(-u * 0.08, 0);
        c.closePath();
        c.fill();
        c.restore();
      }
    },
  },
  {
    id: "cactus",
    name: "Cactus",
    category: "nature",
    w: 1,
    h: 1,
    tags: "desert",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.3;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#3f7a3a";
        star(c, 0, 0, r, r * 0.8, 8);
        c.fill();
      });
      c.fillStyle = "#e85a8a";
      circle(c, 0, 0, r * 0.2);
      c.fill();
    },
  },
  {
    id: "hedge",
    name: "Hedge",
    category: "nature",
    w: 3,
    h: 1,
    solid: true,
    tags: "bush garden fence",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      const n = Math.max(2, Math.round(W / (u * 0.6)));
      for (let i = 0; i < n; i++)
        crown(
          c,
          -W / 2 + ((i + 0.5) * W) / n,
          0,
          Math.min(H * 0.42, (W / n) * 0.65),
          i * 5,
          "#2f5a28",
          "#48823a",
        );
    },
  },

  // ---------- camp and village
  {
    id: "campfire",
    name: "Campfire",
    category: "camp",
    w: 1,
    h: 1,
    tags: "fire camp bonfire light",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        c.fillStyle = "#6c6660";
        circle(c, Math.cos(a) * u * 0.32, Math.sin(a) * u * 0.32, u * 0.08);
        c.fill();
      }
      line(c, "#5a3d24", u * 0.08, [-u * 0.22, -u * 0.12, u * 0.22, u * 0.12]);
      line(c, "#4d3420", u * 0.08, [-u * 0.22, u * 0.12, u * 0.22, -u * 0.12]);
      flame(c, 0, 0, u * 0.16);
    },
  },
  {
    id: "tent",
    name: "Tent",
    category: "camp",
    w: 2,
    h: 2,
    tags: "camp canvas army",
    draw: (c, W, H) => gableRoof(c, W, H, "#d9cba8", "#b3a37f", 0.1),
  },
  {
    id: "bedroll",
    name: "Bedroll",
    category: "camp",
    w: 1,
    h: 2,
    tags: "sleep camp",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#5b6f3a";
        rr(c, -W * 0.35, -H * 0.45, W * 0.7, H * 0.9, u * 0.15);
        c.fill();
      });
      c.fillStyle = "#d8c7a4";
      rr(c, -W * 0.28, -H * 0.4, W * 0.56, H * 0.18, u * 0.08);
      c.fill();
    },
  },
  {
    id: "wagon",
    name: "Wagon",
    category: "camp",
    w: 2,
    h: 1,
    tags: "cart caravan horse",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#2a1a0c";
      for (const sx of [-0.28, 0.28])
        for (const sy of [-0.48, 0.48])
          c.fillRect(W * sx - u * 0.12, H * sy - u * 0.06, u * 0.24, u * 0.12);
      shadowed(c, u, () => planks(c, -W * 0.4, -H * 0.4, W * 0.8, H * 0.8, u));
      line(c, "#5e3f22", u * 0.06, [W * 0.4, 0, W * 0.5, 0]);
    },
  },
  {
    id: "covered_wagon",
    name: "Covered wagon",
    category: "camp",
    w: 2,
    h: 1,
    tags: "caravan cart",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#2a1a0c";
      for (const sx of [-0.28, 0.28])
        for (const sy of [-0.48, 0.48])
          c.fillRect(W * sx - u * 0.12, H * sy - u * 0.06, u * 0.24, u * 0.12);
      shadowed(c, u, () => {
        c.fillStyle = "#e6dcc6";
        rr(c, -W * 0.4, -H * 0.42, W * 0.8, H * 0.84, u * 0.2);
        c.fill();
      });
      c.strokeStyle = "rgba(90,70,40,0.5)";
      c.lineWidth = Math.max(0.5, u * 0.03);
      c.beginPath();
      for (let k = -2; k <= 2; k++) {
        c.moveTo(k * W * 0.14, -H * 0.42);
        c.lineTo(k * W * 0.14, H * 0.42);
      }
      c.stroke();
    },
  },
  {
    id: "haystack",
    name: "Hay bale",
    category: "camp",
    w: 1,
    h: 1,
    tags: "farm straw",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#d4b04a";
        rr(c, -u * 0.38, -u * 0.3, u * 0.76, u * 0.6, u * 0.08);
        c.fill();
      });
      line(c, "#8a6a22", u * 0.04, [-u * 0.38, -u * 0.08, u * 0.38, -u * 0.08]);
      line(c, "#8a6a22", u * 0.04, [-u * 0.38, u * 0.12, u * 0.38, u * 0.12]);
    },
  },
  {
    id: "fence",
    name: "Wooden fence",
    category: "camp",
    w: 3,
    h: 1,
    tags: "farm pen rail",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      line(c, "#7b5735", u * 0.07, [-W / 2 + u * 0.05, -u * 0.06, W / 2 - u * 0.05, -u * 0.06]);
      line(c, "#7b5735", u * 0.07, [-W / 2 + u * 0.05, u * 0.08, W / 2 - u * 0.05, u * 0.08]);
      const n = Math.max(2, Math.round(W / u) + 1);
      for (let i = 0; i < n; i++) {
        c.fillStyle = "#5e3f22";
        c.fillRect(
          -W / 2 + u * 0.02 + (i * (W - u * 0.16)) / (n - 1),
          -u * 0.12,
          u * 0.12,
          u * 0.26,
        );
      }
    },
  },
  {
    id: "stone_wall",
    name: "Low stone wall",
    category: "camp",
    w: 3,
    h: 1,
    tags: "fence field",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      const n = Math.max(3, Math.round((W / u) * 3));
      for (let i = 0; i < n; i++)
        rock(
          c,
          -W / 2 + ((i + 0.5) * W) / n,
          (hash(i) - 0.5) * u * 0.08,
          Math.min(u * 0.2, W / n / 1.6),
          i * 3,
        );
    },
  },
  {
    id: "signpost",
    name: "Signpost",
    category: "camp",
    w: 1,
    h: 1,
    tags: "sign road direction",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#5e3f22";
      circle(c, 0, 0, u * 0.07);
      c.fill();
      c.fillStyle = "#a07a4a";
      c.fillRect(-u * 0.35, -u * 0.18, u * 0.5, u * 0.14);
      c.fillRect(-u * 0.1, u * 0.05, u * 0.45, u * 0.14);
    },
  },
  {
    id: "barrel",
    name: "Barrel",
    category: "camp",
    w: 1,
    h: 1,
    tags: "keg ale storage",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.32;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#7b5735";
        circle(c, 0, 0, r);
        c.fill();
      });
      c.strokeStyle = "#3a2a1a";
      c.lineWidth = Math.max(0.5, r * 0.1);
      circle(c, 0, 0, r * 0.88);
      c.stroke();
      circle(c, 0, 0, r * 0.55);
      c.stroke();
    },
  },
  {
    id: "crate",
    name: "Crate",
    category: "camp",
    w: 1,
    h: 1,
    tags: "box storage cargo",
    draw: (c, W, H) => {
      const u = Math.min(W, H) * 0.7;
      shadowed(c, u, () => planks(c, -u / 2, -u / 2, u, u, u * 1.4, "#9a7445"));
      c.strokeStyle = "#4d3420";
      c.lineWidth = Math.max(0.5, u * 0.07);
      c.strokeRect(-u / 2, -u / 2, u, u);
      line(c, "#4d3420", u * 0.07, [-u / 2, -u / 2, u / 2, u / 2]);
    },
  },
  {
    id: "sacks",
    name: "Sacks",
    category: "camp",
    w: 1,
    h: 1,
    tags: "grain flour bag",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (const [x, y] of [
        [-0.15, -0.1],
        [0.15, -0.05],
        [0, 0.17],
      ]) {
        shadowed(c, u * 0.5, () => {
          c.fillStyle = "#c2a878";
          circle(c, x * u, y * u, u * 0.18);
          c.fill();
        });
      }
    },
  },
  {
    id: "platform",
    name: "Wooden platform",
    category: "camp",
    w: 3,
    h: 3,
    tags: "stage scaffold deck raised",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.save();
      c.shadowColor = "rgba(0,0,0,0.55)";
      c.shadowBlur = u * 0.08;
      c.shadowOffsetX = u * 0.08;
      c.shadowOffsetY = u * 0.1;
      planks(c, -W / 2 + u * 0.04, -H / 2 + u * 0.04, W - u * 0.08, H - u * 0.08, u * 0.5);
      c.restore();
      c.strokeStyle = "#4d3420";
      c.lineWidth = Math.max(0.5, u * 0.03);
      c.strokeRect(-W / 2 + u * 0.04, -H / 2 + u * 0.04, W - u * 0.08, H - u * 0.08);
      c.fillStyle = "#3a2618";
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        c.fillRect(
          sx * (W / 2 - u * 0.1) - u * 0.04,
          sy * (H / 2 - u * 0.1) - u * 0.04,
          u * 0.08,
          u * 0.08,
        );
    },
  },
  {
    id: "stone_platform",
    name: "Stone platform",
    category: "camp",
    w: 3,
    h: 3,
    tags: "dais raised stage",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.save();
      c.shadowColor = "rgba(0,0,0,0.55)";
      c.shadowBlur = u * 0.08;
      c.shadowOffsetX = u * 0.08;
      c.shadowOffsetY = u * 0.1;
      c.fillStyle = "#8b857c";
      c.fillRect(-W / 2 + u * 0.04, -H / 2 + u * 0.04, W - u * 0.08, H - u * 0.08);
      c.restore();
      c.strokeStyle = "rgba(0,0,0,0.3)";
      c.lineWidth = Math.max(0.5, u * 0.02);
      const s = u / 3;
      c.beginPath();
      for (let k = -W / 2 + s; k < W / 2; k += s) {
        c.moveTo(k, -H / 2 + u * 0.04);
        c.lineTo(k, H / 2 - u * 0.04);
      }
      for (let k = -H / 2 + s; k < H / 2; k += s) {
        c.moveTo(-W / 2 + u * 0.04, k);
        c.lineTo(W / 2 - u * 0.04, k);
      }
      c.stroke();
    },
  },
  {
    id: "statue",
    name: "Statue",
    category: "camp",
    w: 1,
    h: 1,
    solid: true,
    tags: "monument sculpture hero",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#9a948b";
        c.fillRect(-u * 0.4, -u * 0.4, u * 0.8, u * 0.8);
      });
      c.fillStyle = "#c4beb4";
      circle(c, 0, -u * 0.05, u * 0.16);
      c.fill();
      c.fillRect(-u * 0.24, u * 0.05, u * 0.48, u * 0.16);
    },
  },
  {
    id: "fountain",
    name: "Fountain",
    category: "camp",
    w: 2,
    h: 2,
    tags: "plaza water town square",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.46;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#9a948b";
        circle(c, 0, 0, r);
        c.fill();
      });
      c.fillStyle = "#4f8fb0";
      circle(c, 0, 0, r * 0.82);
      c.fill();
      c.fillStyle = "#b9b2a5";
      circle(c, 0, 0, r * 0.25);
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.5)";
      c.lineWidth = Math.max(0.5, r * 0.03);
      for (const k of [0.4, 0.6]) {
        circle(c, 0, 0, r * k);
        c.stroke();
      }
    },
  },
  {
    id: "brazier",
    name: "Brazier or torch",
    category: "camp",
    w: 1,
    h: 1,
    tags: "light fire torch lamp",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#3a3330";
      circle(c, 0, 0, u * 0.2);
      c.fill();
      flame(c, 0, 0, u * 0.12);
    },
  },
  {
    id: "grave",
    name: "Gravestone",
    category: "camp",
    w: 1,
    h: 1,
    tags: "tomb cemetery graveyard",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "rgba(60,45,30,0.5)";
      c.fillRect(-u * 0.18, -u * 0.1, u * 0.36, u * 0.5);
      shadowed(c, u, () => {
        c.fillStyle = "#8b857c";
        rr(c, -u * 0.2, -u * 0.42, u * 0.4, u * 0.28, u * 0.12);
        c.fill();
      });
      line(c, "#4e4a45", u * 0.03, [0, -u * 0.36, 0, -u * 0.2]);
      line(c, "#4e4a45", u * 0.03, [-u * 0.07, -u * 0.31, u * 0.07, -u * 0.31]);
    },
  },
  {
    id: "anvil",
    name: "Anvil and forge",
    category: "camp",
    w: 2,
    h: 1,
    tags: "smithy blacksmith",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#6c6660";
        rr(c, -W / 2 + u * 0.1, -H * 0.38, W * 0.45, H * 0.76, u * 0.08);
        c.fill();
      });
      flame(c, -W / 2 + u * 0.1 + W * 0.225, 0, u * 0.14);
      c.fillStyle = "#2c2c30";
      c.fillRect(W * 0.12, -u * 0.1, W * 0.3, u * 0.2);
    },
  },

  // ---------- tavern and rooms
  {
    id: "table",
    name: "Long table",
    category: "furniture",
    w: 2,
    h: 1,
    tags: "dining feast bench",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () =>
        planks(c, -W / 2 + u * 0.12, -H * 0.28, W - u * 0.24, H * 0.56, u, "#8a6239", true),
      );
      c.fillStyle = "#e0d8c8";
      circle(c, -W * 0.15, 0, u * 0.08);
      c.fill();
      circle(c, W * 0.15, 0, u * 0.08);
      c.fill();
    },
  },
  {
    id: "round_table",
    name: "Round table with chairs",
    category: "furniture",
    w: 2,
    h: 2,
    tags: "tavern dining",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        chair(c, Math.cos(a) * u * 0.36, Math.sin(a) * u * 0.36, u * 0.18);
      }
      shadowed(c, u, () => {
        c.fillStyle = "#8a6239";
        circle(c, 0, 0, u * 0.26);
        c.fill();
      });
      c.fillStyle = "#e0b04a";
      circle(c, u * 0.06, 0, u * 0.05);
      c.fill();
    },
  },
  {
    id: "chair",
    name: "Chair or stool",
    category: "furniture",
    w: 1,
    h: 1,
    tags: "seat",
    draw: (c, W, H) => chair(c, 0, 0, Math.min(W, H) * 0.42),
  },
  {
    id: "bar",
    name: "Bar counter",
    category: "furniture",
    w: 4,
    h: 1,
    tags: "tavern inn pub counter",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#5e3f22";
        c.fillRect(-W / 2 + u * 0.05, -H * 0.3, W - u * 0.1, H * 0.6);
      });
      c.fillStyle = "#7b5735";
      c.fillRect(-W / 2 + u * 0.05, -H * 0.3, W - u * 0.1, H * 0.25);
      for (let i = 0; i < 5; i++) {
        c.fillStyle = "#e0b04a";
        circle(c, -W / 2 + ((i + 0.5) * W) / 5, H * 0.1, u * 0.07);
        c.fill();
      }
    },
  },
  {
    id: "bed",
    name: "Bed",
    category: "furniture",
    w: 1,
    h: 2,
    tags: "bedroom inn sleep",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#5e3f22";
        c.fillRect(-W * 0.42, -H * 0.46, W * 0.84, H * 0.92);
      });
      c.fillStyle = "#7a2430";
      c.fillRect(-W * 0.38, -H * 0.15, W * 0.76, H * 0.58);
      c.fillStyle = "#efe7d6";
      c.fillRect(-W * 0.32, -H * 0.4, W * 0.64, H * 0.2);
    },
  },
  {
    id: "chest",
    name: "Treasure chest",
    category: "furniture",
    w: 1,
    h: 1,
    tags: "loot gold box",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => planks(c, -u * 0.36, -u * 0.24, u * 0.72, u * 0.48, u * 0.8, "#7b5735"));
      c.strokeStyle = "#c9a24a";
      c.lineWidth = Math.max(0.5, u * 0.05);
      c.strokeRect(-u * 0.36, -u * 0.24, u * 0.72, u * 0.48);
      c.fillStyle = "#e0c060";
      c.fillRect(-u * 0.06, -u * 0.06, u * 0.12, u * 0.12);
    },
  },
  {
    id: "bookshelf",
    name: "Bookshelf",
    category: "furniture",
    w: 2,
    h: 1,
    tags: "library books study",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#4d3420";
        c.fillRect(-W / 2 + u * 0.05, -H * 0.35, W - u * 0.1, H * 0.5);
      });
      const cols = ["#8b1a1a", "#1f4a7a", "#2e6b3a", "#c9a24a", "#5a2a6a"];
      const n = Math.round((W / u) * 8);
      for (let i = 0; i < n; i++) {
        c.fillStyle = cols[i % cols.length];
        c.fillRect(
          -W / 2 + u * 0.08 + (i * (W - u * 0.16)) / n,
          -H * 0.3,
          (W - u * 0.16) / n - 1,
          H * 0.38,
        );
      }
    },
  },
  {
    id: "fireplace",
    name: "Fireplace",
    category: "furniture",
    w: 2,
    h: 1,
    tags: "hearth fire warm",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#6c6660";
        c.fillRect(-W / 2 + u * 0.05, -H / 2 + u * 0.05, W - u * 0.1, H * 0.55);
      });
      c.fillStyle = "#1a1210";
      c.fillRect(-W * 0.25, -H * 0.2, W * 0.5, H * 0.3);
      flame(c, 0, -H * 0.05, u * 0.13);
    },
  },
  {
    id: "rug",
    name: "Rug",
    category: "furniture",
    w: 2,
    h: 3,
    tags: "carpet mat",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#7a2430";
      c.fillRect(-W * 0.45, -H * 0.45, W * 0.9, H * 0.9);
      c.strokeStyle = "#d8a84a";
      c.lineWidth = Math.max(0.5, u * 0.04);
      c.strokeRect(-W * 0.38, -H * 0.38, W * 0.76, H * 0.76);
      c.fillStyle = "#1f4a7a";
      c.beginPath();
      c.moveTo(0, -H * 0.25);
      c.lineTo(W * 0.22, 0);
      c.lineTo(0, H * 0.25);
      c.lineTo(-W * 0.22, 0);
      c.closePath();
      c.fill();
    },
  },
  {
    id: "throne",
    name: "Throne",
    category: "furniture",
    w: 1,
    h: 1,
    tags: "king queen royal court",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#c9a24a";
        rr(c, -u * 0.36, -u * 0.4, u * 0.72, u * 0.8, u * 0.1);
        c.fill();
      });
      c.fillStyle = "#8b1a1a";
      c.fillRect(-u * 0.24, -u * 0.1, u * 0.48, u * 0.4);
      c.fillStyle = "#e0c060";
      c.fillRect(-u * 0.36, -u * 0.4, u * 0.72, u * 0.18);
    },
  },
  {
    id: "desk",
    name: "Desk",
    category: "furniture",
    w: 2,
    h: 1,
    tags: "study office scroll",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () =>
        planks(c, -W / 2 + u * 0.1, -H * 0.32, W - u * 0.2, H * 0.64, u, "#6e4a2a", true),
      );
      c.fillStyle = "#efe3c4";
      c.fillRect(-W * 0.2, -H * 0.15, u * 0.3, u * 0.22);
      chair(c, W * 0.2, H * 0.48, u * 0.26);
    },
  },
  {
    id: "kitchen",
    name: "Cooking pot",
    category: "furniture",
    w: 1,
    h: 1,
    tags: "cauldron stew kitchen witch",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      flame(c, 0, 0, u * 0.18);
      c.fillStyle = "#2c2c30";
      circle(c, 0, 0, u * 0.26);
      c.fill();
      c.fillStyle = "#5f8f48";
      circle(c, 0, 0, u * 0.2);
      c.fill();
    },
  },

  // ---------- dungeon
  {
    id: "stairs_down",
    name: "Stairs going down",
    category: "dungeon",
    w: 1,
    h: 2,
    tags: "steps staircase cellar basement",
    draw: (c, W, H) => {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const v = 120 - i * 16;
        c.fillStyle = `rgb(${v},${v - 6},${v - 12})`;
        c.fillRect(-W * 0.42, -H / 2 + (i * H) / n, W * 0.84, H / n);
        line(c, "rgba(0,0,0,0.5)", Math.min(W, H) * 0.03, [
          -W * 0.42,
          -H / 2 + ((i + 1) * H) / n,
          W * 0.42,
          -H / 2 + ((i + 1) * H) / n,
        ]);
      }
      line(c, "#3a332d", Math.min(W, H) * 0.08, [-W * 0.45, -H / 2, -W * 0.45, H / 2]);
      line(c, "#3a332d", Math.min(W, H) * 0.08, [W * 0.45, -H / 2, W * 0.45, H / 2]);
    },
  },
  {
    id: "stairs_up",
    name: "Stairs going up",
    category: "dungeon",
    w: 1,
    h: 2,
    tags: "steps staircase upstairs",
    draw: (c, W, H) => {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const v = 90 + i * 14;
        c.fillStyle = `rgb(${v},${v - 6},${v - 12})`;
        c.fillRect(-W * 0.42, -H / 2 + (i * H) / n, W * 0.84, H / n);
        line(c, "rgba(255,240,220,0.3)", Math.min(W, H) * 0.03, [
          -W * 0.42,
          -H / 2 + (i * H) / n,
          W * 0.42,
          -H / 2 + (i * H) / n,
        ]);
      }
      line(c, "#3a332d", Math.min(W, H) * 0.08, [-W * 0.45, -H / 2, -W * 0.45, H / 2]);
      line(c, "#3a332d", Math.min(W, H) * 0.08, [W * 0.45, -H / 2, W * 0.45, H / 2]);
    },
  },
  {
    id: "spiral_stairs",
    name: "Spiral stairs",
    category: "dungeon",
    w: 2,
    h: 2,
    tags: "tower steps staircase",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.46;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#5d564e";
        circle(c, 0, 0, r);
        c.fill();
      });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        const v = 80 + i * 9;
        c.fillStyle = `rgb(${v},${v - 6},${v - 12})`;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, r * 0.92, a, a + TAU / 10);
        c.closePath();
        c.fill();
      }
      c.fillStyle = "#3a332d";
      circle(c, 0, 0, r * 0.18);
      c.fill();
    },
  },
  {
    id: "ladder",
    name: "Ladder",
    category: "dungeon",
    w: 1,
    h: 1,
    tags: "climb hatch",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      line(c, "#7b5735", u * 0.07, [-u * 0.2, -u * 0.45, -u * 0.2, u * 0.45]);
      line(c, "#7b5735", u * 0.07, [u * 0.2, -u * 0.45, u * 0.2, u * 0.45]);
      for (let k = -3; k <= 3; k++)
        line(c, "#9a7445", u * 0.05, [-u * 0.2, k * u * 0.13, u * 0.2, k * u * 0.13]);
    },
  },
  {
    id: "pillar",
    name: "Pillar",
    category: "dungeon",
    w: 1,
    h: 1,
    solid: true,
    tags: "column hall temple",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.34;
      shadowed(c, r * 2, () => {
        c.fillStyle = "#8b857c";
        circle(c, 0, 0, r);
        c.fill();
      });
      c.fillStyle = "#aaa39a";
      circle(c, -r * 0.15, -r * 0.15, r * 0.6);
      c.fill();
    },
  },
  {
    id: "altar",
    name: "Altar",
    category: "dungeon",
    w: 2,
    h: 1,
    tags: "shrine ritual sacrifice temple",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#9a948b";
        c.fillRect(-W / 2 + u * 0.1, -H * 0.35, W - u * 0.2, H * 0.7);
      });
      c.fillStyle = "#7a1a1a";
      c.fillRect(-W * 0.2, -H * 0.35, W * 0.4, H * 0.7);
      flame(c, -W * 0.36, 0, u * 0.08);
      flame(c, W * 0.36, 0, u * 0.08);
    },
  },
  {
    id: "sarcophagus",
    name: "Sarcophagus",
    category: "dungeon",
    w: 1,
    h: 2,
    tags: "coffin tomb crypt",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#8b857c";
        c.beginPath();
        c.moveTo(-W * 0.3, -H * 0.45);
        c.lineTo(W * 0.3, -H * 0.45);
        c.lineTo(W * 0.4, -H * 0.15);
        c.lineTo(W * 0.25, H * 0.45);
        c.lineTo(-W * 0.25, H * 0.45);
        c.lineTo(-W * 0.4, -H * 0.15);
        c.closePath();
        c.fill();
      });
      line(c, "#5d564e", u * 0.05, [0, -H * 0.35, 0, H * 0.3]);
      line(c, "#5d564e", u * 0.05, [-W * 0.18, -H * 0.15, W * 0.18, -H * 0.15]);
    },
  },
  {
    id: "bones",
    name: "Bones",
    category: "dungeon",
    w: 1,
    h: 1,
    tags: "skeleton skull remains",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#e8e0cc";
      circle(c, -u * 0.12, -u * 0.1, u * 0.14);
      c.fill();
      c.fillStyle = "#2a2420";
      circle(c, -u * 0.17, -u * 0.12, u * 0.03);
      c.fill();
      circle(c, -u * 0.07, -u * 0.12, u * 0.03);
      c.fill();
      line(c, "#e8e0cc", u * 0.06, [-u * 0.05, u * 0.2, u * 0.32, -u * 0.05]);
      line(c, "#e8e0cc", u * 0.06, [0, u * 0.32, u * 0.3, u * 0.2]);
    },
  },
  {
    id: "cage",
    name: "Cage",
    category: "dungeon",
    w: 1,
    h: 1,
    tags: "prison cell jail",
    draw: (c, W, H) => {
      const u = Math.min(W, H) * 0.8;
      c.strokeStyle = "#3a3a40";
      c.lineWidth = Math.max(0.5, u * 0.06);
      c.strokeRect(-u / 2, -u / 2, u, u);
      c.beginPath();
      for (let k = -2; k <= 2; k++) {
        c.moveTo((k * u) / 6, -u / 2);
        c.lineTo((k * u) / 6, u / 2);
      }
      c.stroke();
    },
  },
  {
    id: "magic_circle",
    name: "Magic circle",
    category: "dungeon",
    w: 2,
    h: 2,
    tags: "portal summoning rune ritual",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.44;
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, "rgba(160,110,255,0.45)");
      g.addColorStop(1, "rgba(160,110,255,0.05)");
      c.fillStyle = g;
      circle(c, 0, 0, r);
      c.fill();
      c.strokeStyle = "#c9a0ff";
      c.lineWidth = Math.max(0.5, r * 0.04);
      circle(c, 0, 0, r);
      c.stroke();
      circle(c, 0, 0, r * 0.75);
      c.stroke();
      star(c, 0, 0, r * 0.75, r * 0.3, 5);
      c.stroke();
    },
  },
  {
    id: "treasure",
    name: "Pile of treasure",
    category: "dungeon",
    w: 1,
    h: 1,
    tags: "gold coins hoard loot",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 16; i++) {
        c.fillStyle = i % 5 ? "#e0b84a" : "#f6e08a";
        circle(c, (hash(i * 3) - 0.5) * u * 0.6, (hash(i * 7) - 0.5) * u * 0.5, u * 0.07);
        c.fill();
      }
      c.fillStyle = "#d23a5a";
      circle(c, u * 0.1, -u * 0.05, u * 0.05);
      c.fill();
    },
  },
  {
    id: "web",
    name: "Spider web",
    category: "dungeon",
    w: 2,
    h: 2,
    tags: "spider cobweb",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.46;
      c.strokeStyle = "rgba(235,235,235,0.7)";
      c.lineWidth = Math.max(0.5, r * 0.02);
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.stroke();
      for (const k of [0.3, 0.55, 0.8]) {
        c.beginPath();
        for (let i = 0; i <= 8; i++) {
          const a = (i / 8) * TAU;
          if (i) c.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
          else c.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
        }
        c.stroke();
      }
    },
  },
  {
    id: "lever",
    name: "Lever",
    category: "dungeon",
    w: 1,
    h: 1,
    tags: "switch puzzle trap",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#4a4440";
      c.fillRect(-u * 0.2, -u * 0.12, u * 0.4, u * 0.24);
      line(c, "#9a948b", u * 0.06, [0, 0, u * 0.22, -u * 0.3]);
      c.fillStyle = "#b8382f";
      circle(c, u * 0.22, -u * 0.3, u * 0.07);
      c.fill();
    },
  },
  {
    id: "rubble",
    name: "Rubble",
    category: "dungeon",
    w: 2,
    h: 2,
    tags: "collapse debris stones",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 12; i++)
        rock(
          c,
          (hash(i * 5) - 0.5) * W * 0.75,
          (hash(i * 9) - 0.5) * H * 0.75,
          u * (0.06 + hash(i) * 0.08),
          i * 7,
        );
    },
  },

  // ---------- water and travel
  {
    id: "bridge",
    name: "Bridge",
    category: "water",
    w: 3,
    h: 1,
    tags: "crossing river planks",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => planks(c, -W / 2, -H * 0.38, W, H * 0.76, u * 1.4, "#8a6239"));
      line(c, "#4d3420", u * 0.08, [-W / 2, -H * 0.4, W / 2, -H * 0.4]);
      line(c, "#4d3420", u * 0.08, [-W / 2, H * 0.4, W / 2, H * 0.4]);
    },
  },
  {
    id: "stone_bridge",
    name: "Stone bridge",
    category: "water",
    w: 3,
    h: 1,
    tags: "crossing river arch",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#8b857c";
        c.fillRect(-W / 2, -H * 0.4, W, H * 0.8);
      });
      c.fillStyle = "#7d766d";
      c.fillRect(-W / 2, -H * 0.28, W, H * 0.56);
      line(c, "#5d564e", u * 0.1, [-W / 2, -H * 0.38, W / 2, -H * 0.38]);
      line(c, "#5d564e", u * 0.1, [-W / 2, H * 0.38, W / 2, H * 0.38]);
    },
  },
  {
    id: "dock",
    name: "Dock",
    category: "water",
    w: 3,
    h: 2,
    tags: "pier harbour harbor jetty port",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () =>
        planks(c, -W / 2, -H / 2 + u * 0.05, W, H - u * 0.1, u * 0.6, "#8a6239", true),
      );
      c.fillStyle = "#3a2618";
      for (let i = 0; i < 4; i++) {
        circle(c, -W / 2 + ((i + 0.5) * W) / 4, H / 2 - u * 0.05, u * 0.06);
        c.fill();
      }
    },
  },
  {
    id: "rowboat",
    name: "Rowboat",
    category: "water",
    w: 2,
    h: 1,
    tags: "boat canoe",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#6e4a2a";
        c.beginPath();
        c.moveTo(-W * 0.45, 0);
        c.quadraticCurveTo(-W * 0.2, -H * 0.45, W * 0.3, -H * 0.3);
        c.lineTo(W * 0.45, 0);
        c.lineTo(W * 0.3, H * 0.3);
        c.quadraticCurveTo(-W * 0.2, H * 0.45, -W * 0.45, 0);
        c.fill();
      });
      line(c, "#a07a4a", u * 0.06, [-W * 0.05, -H * 0.3, -W * 0.05, H * 0.3]);
      line(c, "#a07a4a", u * 0.06, [W * 0.2, -H * 0.25, W * 0.2, H * 0.25]);
    },
  },
  {
    id: "ship",
    name: "Sailing ship",
    category: "water",
    w: 5,
    h: 2,
    solid: true,
    tags: "galleon pirate boat",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      shadowed(c, u, () => {
        c.fillStyle = "#5e3f22";
        c.beginPath();
        c.moveTo(-W * 0.48, 0);
        c.quadraticCurveTo(-W * 0.3, -H * 0.48, W * 0.3, -H * 0.4);
        c.lineTo(W * 0.48, 0);
        c.lineTo(W * 0.3, H * 0.4);
        c.quadraticCurveTo(-W * 0.3, H * 0.48, -W * 0.48, 0);
        c.fill();
      });
      planks(c, -W * 0.3, -H * 0.3, W * 0.55, H * 0.6, u, "#9a7445", true);
      for (const x of [-0.15, 0.12]) {
        c.fillStyle = "#efe7d6";
        c.fillRect(W * x - u * 0.06, -H * 0.42, u * 0.12, H * 0.84);
        c.fillStyle = "#3a2618";
        circle(c, W * x, 0, u * 0.06);
        c.fill();
      }
    },
  },
  {
    id: "lilypads",
    name: "Lily pads",
    category: "water",
    w: 1,
    h: 1,
    tags: "pond swamp frog",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 4; i++) {
        const x = (hash(i * 7) - 0.5) * u * 0.6;
        const y = (hash(i * 9) - 0.5) * u * 0.6;
        c.fillStyle = "#4f8a3a";
        c.beginPath();
        c.moveTo(x, y);
        c.arc(x, y, u * 0.13, 0.4, TAU - 0.1);
        c.closePath();
        c.fill();
      }
      c.fillStyle = "#f2b6c8";
      circle(c, 0, 0, u * 0.05);
      c.fill();
    },
  },
  {
    id: "reeds",
    name: "Reeds",
    category: "water",
    w: 1,
    h: 1,
    tags: "swamp marsh river bank",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      for (let i = 0; i < 9; i++) {
        const x = (hash(i * 3) - 0.5) * u * 0.7;
        const y = (hash(i * 5) - 0.5) * u * 0.7;
        line(c, "#6f8a3a", u * 0.03, [x, y, x + u * 0.03, y - u * 0.2]);
        c.fillStyle = "#5a3d24";
        c.fillRect(x + u * 0.01, y - u * 0.22, u * 0.04, u * 0.07);
      }
    },
  },

  // ---------- world map
  {
    id: "w_mountain",
    name: "Mountain",
    category: "world",
    w: 2,
    h: 2,
    tags: "peak mountains range",
    draw: (c, W, H) => mountain(c, 0, H * 0.4, W * 0.9, H * 0.8),
  },
  {
    id: "w_mountains",
    name: "Mountain range",
    category: "world",
    w: 4,
    h: 2,
    tags: "mountains peaks range",
    draw: (c, W, H) => {
      mountain(c, -W * 0.25, H * 0.42, W * 0.45, H * 0.7);
      mountain(c, W * 0.25, H * 0.42, W * 0.45, H * 0.75);
      mountain(c, 0, H * 0.45, W * 0.5, H * 0.88);
    },
  },
  {
    id: "w_hills",
    name: "Hills",
    category: "world",
    w: 2,
    h: 1,
    tags: "hill downs",
    draw: (c, W, H) => {
      for (const [x, s] of [
        [-0.22, 0.42],
        [0.2, 0.5],
      ]) {
        c.fillStyle = "#6f8a3a";
        c.beginPath();
        c.ellipse(W * x, H * 0.35, W * s * 0.5, H * 0.6, 0, Math.PI, TAU);
        c.fill();
        c.strokeStyle = "rgba(30,40,15,0.7)";
        c.lineWidth = Math.max(0.5, Math.min(W, H) * 0.05);
        c.stroke();
      }
    },
  },
  {
    id: "w_forest",
    name: "Forest",
    category: "world",
    w: 2,
    h: 2,
    tags: "woods trees",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      const spots = [
        [-0.25, -0.05],
        [0.15, -0.15],
        [0.3, 0.2],
        [-0.1, 0.25],
        [-0.35, 0.35],
        [0.05, 0.42],
      ];
      for (const [x, y] of spots) worldTree(c, W * x, H * y + u * 0.1, u * 0.4);
    },
  },
  {
    id: "w_village",
    name: "Village",
    category: "world",
    w: 2,
    h: 2,
    tags: "town hamlet settlement",
    draw: (c, W, H) => {
      worldBadge(c, W, H);
      const u = Math.min(W, H);
      smallHouse(c, -u * 0.2, -u * 0.05, u * 0.32);
      smallHouse(c, u * 0.2, -u * 0.12, u * 0.3, "#6d4a8a");
      smallHouse(c, 0, u * 0.25, u * 0.34, "#4f6f8f");
    },
  },
  {
    id: "w_city",
    name: "City",
    category: "world",
    w: 3,
    h: 3,
    tags: "town capital walled",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.strokeStyle = "#5d564e";
      c.lineWidth = Math.max(0.5, u * 0.05);
      c.fillStyle = "rgba(240,225,190,0.25)";
      circle(c, 0, 0, u * 0.46);
      c.fill();
      c.stroke();
      smallHouse(c, -u * 0.18, -u * 0.12, u * 0.24);
      smallHouse(c, u * 0.15, -u * 0.18, u * 0.24, "#4f6f8f");
      smallHouse(c, u * 0.2, u * 0.15, u * 0.24, "#6d4a8a");
      smallHouse(c, -u * 0.15, u * 0.2, u * 0.24, "#a2563a");
      c.fillStyle = "#7d766d";
      c.fillRect(-u * 0.05, -u * 0.38, u * 0.1, u * 0.22);
      c.fillStyle = "#b8382f";
      c.beginPath();
      c.moveTo(-u * 0.08, -u * 0.38);
      c.lineTo(0, -u * 0.48);
      c.lineTo(u * 0.08, -u * 0.38);
      c.fill();
    },
  },
  {
    id: "w_castle",
    name: "Castle (map symbol)",
    category: "world",
    w: 2,
    h: 2,
    tags: "fort keep kingdom",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      worldBadge(c, W, H);
      c.fillStyle = "#8b857c";
      c.fillRect(-u * 0.3, -u * 0.05, u * 0.6, u * 0.35);
      c.fillRect(-u * 0.38, -u * 0.25, u * 0.18, u * 0.55);
      c.fillRect(u * 0.2, -u * 0.25, u * 0.18, u * 0.55);
      c.fillRect(-u * 0.1, -u * 0.35, u * 0.2, u * 0.4);
      c.fillStyle = "#5d564e";
      for (const x of [-0.38, -0.29, 0.2, 0.29, -0.1, 0.0])
        c.fillRect(u * x, u * (x === -0.1 || x === 0 ? -0.42 : -0.32), u * 0.08, u * 0.07);
      c.fillStyle = "#3a2618";
      c.fillRect(-u * 0.07, u * 0.12, u * 0.14, u * 0.18);
      c.fillStyle = "#b8382f";
      c.beginPath();
      c.moveTo(0, -u * 0.42);
      c.lineTo(0, -u * 0.5);
      c.lineTo(u * 0.12, -u * 0.46);
      c.closePath();
      c.fill();
    },
  },
  {
    id: "w_tower",
    name: "Tower (map symbol)",
    category: "world",
    w: 1,
    h: 1,
    tags: "wizard watchtower",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#8b857c";
      c.fillRect(-u * 0.12, -u * 0.25, u * 0.24, u * 0.65);
      c.fillStyle = "#3b2d6b";
      c.beginPath();
      c.moveTo(-u * 0.18, -u * 0.25);
      c.lineTo(0, -u * 0.48);
      c.lineTo(u * 0.18, -u * 0.25);
      c.closePath();
      c.fill();
    },
  },
  {
    id: "w_port",
    name: "Port town",
    category: "world",
    w: 2,
    h: 2,
    tags: "harbour harbor coast ship",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      worldBadge(c, W, H);
      smallHouse(c, -u * 0.15, -u * 0.12, u * 0.3);
      smallHouse(c, u * 0.18, -u * 0.18, u * 0.26, "#4f6f8f");
      c.fillStyle = "#5e3f22";
      c.beginPath();
      c.moveTo(-u * 0.2, u * 0.22);
      c.lineTo(u * 0.25, u * 0.22);
      c.lineTo(u * 0.15, u * 0.38);
      c.lineTo(-u * 0.12, u * 0.38);
      c.closePath();
      c.fill();
      c.fillStyle = "#efe7d6";
      c.beginPath();
      c.moveTo(u * 0.02, u * 0.2);
      c.lineTo(u * 0.02, -u * 0.02);
      c.lineTo(u * 0.18, u * 0.18);
      c.closePath();
      c.fill();
    },
  },
  {
    id: "w_cave",
    name: "Cave entrance",
    category: "world",
    w: 1,
    h: 1,
    tags: "cavern lair den",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      mountain(c, 0, u * 0.42, u * 0.9, u * 0.7, false);
      c.fillStyle = "#0b0806";
      c.beginPath();
      c.ellipse(0, u * 0.35, u * 0.17, u * 0.2, 0, Math.PI, TAU);
      c.fill();
    },
  },
  {
    id: "w_dungeon",
    name: "Dungeon (skull)",
    category: "world",
    w: 1,
    h: 1,
    tags: "danger lair skull",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#e8e0cc";
      circle(c, 0, -u * 0.05, u * 0.3);
      c.fill();
      c.fillRect(-u * 0.16, u * 0.15, u * 0.32, u * 0.18);
      c.fillStyle = "#1a1412";
      circle(c, -u * 0.11, -u * 0.07, u * 0.08);
      c.fill();
      circle(c, u * 0.11, -u * 0.07, u * 0.08);
      c.fill();
      for (const x of [-0.08, 0, 0.08]) c.fillRect(u * x - u * 0.015, u * 0.17, u * 0.03, u * 0.14);
    },
  },
  {
    id: "w_ruins",
    name: "Ruins (map symbol)",
    category: "world",
    w: 1,
    h: 1,
    tags: "ancient broken",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#9a948b";
      c.fillRect(-u * 0.35, -u * 0.2, u * 0.12, u * 0.55);
      c.fillRect(u * 0.22, -u * 0.05, u * 0.12, u * 0.4);
      c.fillRect(-u * 0.05, -u * 0.35, u * 0.12, u * 0.7);
      c.fillRect(-u * 0.38, -u * 0.27, u * 0.5, u * 0.09);
    },
  },
  {
    id: "w_camp",
    name: "Camp (map symbol)",
    category: "world",
    w: 1,
    h: 1,
    tags: "tent rest",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#d9cba8";
      c.beginPath();
      c.moveTo(-u * 0.35, u * 0.3);
      c.lineTo(0, -u * 0.3);
      c.lineTo(u * 0.35, u * 0.3);
      c.closePath();
      c.fill();
      c.fillStyle = "#5e3f22";
      c.beginPath();
      c.moveTo(-u * 0.08, u * 0.3);
      c.lineTo(0, u * 0.05);
      c.lineTo(u * 0.08, u * 0.3);
      c.closePath();
      c.fill();
    },
  },
  {
    id: "w_volcano",
    name: "Volcano",
    category: "world",
    w: 2,
    h: 2,
    tags: "lava fire mountain",
    draw: (c, W, H) => {
      mountain(c, 0, H * 0.42, W * 0.9, H * 0.7, false);
      flame(c, 0, -H * 0.28, Math.min(W, H) * 0.1);
      line(c, "#e8541c", Math.min(W, H) * 0.05, [0, -H * 0.25, -W * 0.08, 0, -W * 0.04, H * 0.2]);
    },
  },
  {
    id: "w_lighthouse",
    name: "Lighthouse",
    category: "world",
    w: 1,
    h: 1,
    tags: "coast beacon",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.fillStyle = "#efe7d6";
      c.beginPath();
      c.moveTo(-u * 0.14, u * 0.4);
      c.lineTo(-u * 0.08, -u * 0.25);
      c.lineTo(u * 0.08, -u * 0.25);
      c.lineTo(u * 0.14, u * 0.4);
      c.closePath();
      c.fill();
      c.fillStyle = "#b8382f";
      c.fillRect(-u * 0.12, 0, u * 0.24, u * 0.1);
      flame(c, 0, -u * 0.3, u * 0.08);
    },
  },
  {
    id: "w_shipwreck",
    name: "Shipwreck",
    category: "world",
    w: 1,
    h: 1,
    tags: "wreck sea treasure",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.save();
      c.rotate(-0.4);
      c.fillStyle = "#5e3f22";
      c.beginPath();
      c.moveTo(-u * 0.35, 0);
      c.lineTo(u * 0.35, 0);
      c.lineTo(u * 0.2, u * 0.18);
      c.lineTo(-u * 0.25, u * 0.18);
      c.closePath();
      c.fill();
      line(c, "#3a2618", u * 0.05, [0, 0, 0, -u * 0.35]);
      c.restore();
    },
  },
  {
    id: "w_compass",
    name: "Compass rose",
    category: "world",
    w: 2,
    h: 2,
    tags: "north direction decoration",
    draw: (c, W, H) => {
      const r = Math.min(W, H) * 0.45;
      c.fillStyle = "rgba(240,225,190,0.25)";
      circle(c, 0, 0, r);
      c.fill();
      c.fillStyle = "#c9a24a";
      star(c, 0, 0, r, r * 0.18, 4);
      c.fill();
      c.fillStyle = "#7a5a2a";
      star(c, 0, 0, r * 0.6, r * 0.12, 4, Math.PI / 4);
      c.fill();
      c.fillStyle = "#b8382f";
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(r * 0.12, -r * 0.15);
      c.lineTo(-r * 0.12, -r * 0.15);
      c.closePath();
      c.fill();
    },
  },
  {
    id: "w_x",
    name: "X marks the spot",
    category: "world",
    w: 1,
    h: 1,
    tags: "treasure goal quest",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      line(c, "#b8382f", u * 0.12, [-u * 0.3, -u * 0.3, u * 0.3, u * 0.3]);
      line(c, "#b8382f", u * 0.12, [-u * 0.3, u * 0.3, u * 0.3, -u * 0.3]);
    },
  },
  {
    id: "w_sea_monster",
    name: "Sea monster",
    category: "world",
    w: 2,
    h: 1,
    tags: "kraken serpent ocean danger",
    draw: (c, W, H) => {
      const u = Math.min(W, H);
      c.strokeStyle = "#2e6b5a";
      c.lineWidth = Math.max(0.5, u * 0.16);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(-W * 0.42, H * 0.2);
      c.bezierCurveTo(-W * 0.3, -H * 0.4, -W * 0.15, -H * 0.4, -W * 0.05, H * 0.2);
      c.bezierCurveTo(W * 0.05, -H * 0.3, W * 0.2, -H * 0.3, W * 0.3, H * 0.15);
      c.stroke();
      c.fillStyle = "#2e6b5a";
      circle(c, W * 0.38, -H * 0.05, u * 0.15);
      c.fill();
      c.fillStyle = "#ffe48a";
      circle(c, W * 0.41, -H * 0.1, u * 0.04);
      c.fill();
    },
  },
];

const BY_ID = new Map(OBJECT_DEFS.map((d) => [d.id, d]));

export function objectDef(kind: string): ObjectDef | undefined {
  return BY_ID.get(kind);
}

/** The squares an object covers once turned. */
export function footprint(o: Pick<MapObject, "w" | "h" | "rot">) {
  const turned = ((Math.round(o.rot / 90) % 4) + 4) % 2 === 1;
  return turned ? { w: o.h, h: o.w } : { w: o.w, h: o.h };
}

/** Keep an object's size and spot on the map. */
export function fitObject(o: MapObject, cols: number, rows: number): MapObject {
  const w = Math.max(1, Math.min(MAX_OBJECT_SIDE, Math.round(o.w)));
  const h = Math.max(1, Math.min(MAX_OBJECT_SIDE, Math.round(o.h)));
  const rot = (((Math.round(o.rot / 90) % 4) + 4) % 4) * 90;
  const fp = footprint({ w, h, rot });
  const x = Math.max(0, Math.min(Math.max(0, cols - fp.w), Math.round(o.x)));
  const y = Math.max(0, Math.min(Math.max(0, rows - fp.h), Math.round(o.y)));
  return { ...o, w, h, rot, x, y };
}

let seq = 0;
export function newObjectId() {
  seq = (seq + 1) % 1_000_000;
  return `${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Make a new object of a kind, centred on a square. */
export function makeObject(
  kind: string,
  at: { x: number; y: number },
  cols: number,
  rows: number,
): MapObject | null {
  const def = objectDef(kind);
  if (!def) return null;
  return fitObject(
    {
      id: newObjectId(),
      kind,
      x: Math.floor(at.x - def.w / 2 + 0.5),
      y: Math.floor(at.y - def.h / 2 + 0.5),
      w: def.w,
      h: def.h,
      rot: 0,
      solid: !!def.solid,
    },
    cols,
    rows,
  );
}

/** The top-most object under a point (in squares), or null. */
export function objectAt(objects: MapObject[], p: { x: number; y: number }): MapObject | null {
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    const fp = footprint(o);
    if (p.x >= o.x && p.x < o.x + fp.w && p.y >= o.y && p.y < o.y + fp.h) return o;
  }
  return null;
}

/** Draw one object at `px` pixels a square. */
export function drawObject(ctx: CanvasRenderingContext2D, o: MapObject, px: number) {
  const def = objectDef(o.kind);
  if (!def) return;
  const fp = footprint(o);
  ctx.save();
  ctx.translate((o.x + fp.w / 2) * px, (o.y + fp.h / 2) * px);
  ctx.rotate((o.rot * Math.PI) / 180);
  try {
    def.draw(ctx, o.w * px, o.h * px);
  } finally {
    ctx.restore();
  }
  if (o.label) drawLabel(ctx, o.label, (o.x + fp.w / 2) * px, (o.y + fp.h) * px, px);
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  by: number,
  px: number,
) {
  const size = Math.max(9, Math.round(px * 0.32));
  ctx.save();
  ctx.font = `600 ${size}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = Math.max(2, size * 0.25);
  ctx.strokeStyle = "rgba(20,12,6,0.85)";
  ctx.fillStyle = "#f6e7c4";
  ctx.strokeText(text, cx, by - size * 0.1);
  ctx.fillText(text, cx, by - size * 0.1);
  ctx.restore();
}

export function drawObjects(ctx: CanvasRenderingContext2D, objects: MapObject[], px: number) {
  for (const o of objects) drawObject(ctx, o, px);
}

/** Read the saved objects file. Anything broken or unknown is dropped. */
export function parseObjects(raw: unknown, cols: number, rows: number): MapObject[] {
  const inner = (raw as { objects?: unknown } | null)?.objects;
  const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray(inner) ? inner : [];
  const out: MapObject[] = [];
  for (const item of list.slice(0, MAX_OBJECTS)) {
    const r = item as Record<string, unknown> | null;
    if (!r || typeof r !== "object" || typeof r.kind !== "string" || !objectDef(r.kind)) continue;
    const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
    out.push(
      fitObject(
        {
          id: typeof r.id === "string" && r.id ? r.id.slice(0, 40) : newObjectId(),
          kind: r.kind,
          x: n(r.x, 0),
          y: n(r.y, 0),
          w: n(r.w, 1),
          h: n(r.h, 1),
          rot: n(r.rot, 0),
          label: typeof r.label === "string" && r.label.trim() ? r.label.slice(0, 40) : undefined,
          solid: !!r.solid,
        },
        cols,
        rows,
      ),
    );
  }
  return out;
}

export function objectsToJson(objects: MapObject[]): string {
  return JSON.stringify({ version: 1, objects: objects.slice(0, MAX_OBJECTS) });
}

/**
 * Wall lines (in squares) around every object that blocks sight, merged so
 * neighbouring objects don't leave walls between them.
 */
export function solidWalls(
  objects: MapObject[],
  cols: number,
  rows: number,
): [number, number, number, number][] {
  const solid = new Uint8Array(cols * rows);
  for (const o of objects) {
    if (!o.solid) continue;
    const fp = footprint(o);
    for (let y = o.y; y < Math.min(rows, o.y + fp.h); y++)
      for (let x = o.x; x < Math.min(cols, o.x + fp.w); x++) solid[y * cols + x] = 1;
  }
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= cols || y >= rows ? 0 : solid[y * cols + x];
  const out: [number, number, number, number][] = [];
  // Horizontal edges: runs along each row line.
  for (let y = 0; y <= rows; y++) {
    let start = -1;
    for (let x = 0; x <= cols; x++) {
      const edge = x < cols && at(x, y - 1) !== at(x, y);
      if (edge && start < 0) start = x;
      if (!edge && start >= 0) {
        out.push([start, y, x, y]);
        start = -1;
      }
    }
  }
  for (let x = 0; x <= cols; x++) {
    let start = -1;
    for (let y = 0; y <= rows; y++) {
      const edge = y < rows && at(x - 1, y) !== at(x, y);
      if (edge && start < 0) start = y;
      if (!edge && start >= 0) {
        out.push([x, start, x, y]);
        start = -1;
      }
    }
  }
  return out;
}

export function searchObjects(q: string, category?: ObjectCategory | "all"): ObjectDef[] {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return OBJECT_DEFS.filter((d) => {
    if (category && category !== "all" && !words.length && d.category !== category) return false;
    if (!words.length) return true;
    const hay = `${d.name} ${d.tags ?? ""} ${d.category}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
