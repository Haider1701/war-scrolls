/**
 * More things for the Map Builder: houses of every kind, churches and keeps,
 * walls and fences, ponds and lava, more trees and plants, village and
 * dungeon dressing, and monsters as painted miniatures. Also new paintings
 * for a few of the first objects (same ids, so saved maps keep working).
 * Drawn around (0,0) in a W×H pixel box, seen from above, light from the top left.
 */
import type { ObjectDef } from "./mapObjects";
import { fillTexture } from "./mapArt";
import {
  ball,
  battlement,
  blob,
  building,
  chimneyHQ,
  crownHQ,
  disc,
  fire,
  hsh,
  mini,
  pineHQ,
  pool,
  rockHQ,
  roof,
  rrect,
  stoneBox,
  stroke,
  TAU,
  tone,
  towerHQ,
  tuft,
  wing,
} from "./mapPaint";

type C = CanvasRenderingContext2D;
const U = (W: number, H: number) => Math.min(W, H);

// ---------------------------------------------------------------- small pieces

function planksBox(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  color = "#7b5332",
  across = false,
) {
  c.fillStyle = tone(color, -0.5);
  c.fillRect(x, y, w, h);
  const n = Math.max(2, Math.round((across ? h : w) / Math.max(3, Math.min(w, h) * 0.22)));
  for (let i = 0; i < n; i++) {
    const t = hsh(i * 7.7 + w);
    c.fillStyle = tone(color, (t - 0.5) * 0.25);
    if (across) c.fillRect(x + 0.6, y + (i * h) / n + 0.6, w - 1.2, h / n - 1.2);
    else c.fillRect(x + (i * w) / n + 0.6, y + 0.6, w / n - 1.2, h - 1.2);
  }
  c.fillStyle = "rgba(255,235,200,0.12)";
  c.fillRect(x, y, w, Math.max(1, h * 0.08));
}

function barrelTop(c: C, x: number, y: number, r: number) {
  ball(c, x, y, r, "#7a4f2c", 0.25, -0.5);
  c.strokeStyle = "#2b2b2b";
  c.lineWidth = Math.max(0.6, r * 0.12);
  disc(c, x, y, r * 0.88);
  c.stroke();
  stroke(c, "rgba(30,15,5,0.5)", r * 0.06, [x - r * 0.6, y, x + r * 0.6, y]);
}

function torchLight(c: C, x: number, y: number, r: number) {
  c.fillStyle = "#3a2a1c";
  disc(c, x, y, r * 0.45);
  c.fill();
  fire(c, x, y, r * 0.55);
}

function candle(c: C, x: number, y: number, r: number) {
  ball(c, x, y, r * 0.45, "#efe3c4", 0.3, -0.3);
  const g = c.createRadialGradient(x, y, 0, x, y, r * 2);
  g.addColorStop(0, "rgba(255,220,120,0.5)");
  g.addColorStop(1, "rgba(255,200,90,0)");
  c.fillStyle = g;
  disc(c, x, y, r * 2);
  c.fill();
  c.fillStyle = "#fff4b0";
  disc(c, x, y, r * 0.18);
  c.fill();
}

function gravestone(c: C, x: number, y: number, s: number, seed: number) {
  c.save();
  c.translate(x, y);
  c.rotate((hsh(seed) - 0.5) * 0.3);
  c.fillStyle = "#3a3833";
  rrect(c, -s * 0.32, -s * 0.42, s * 0.64, s * 0.5, s * 0.25);
  c.fill();
  stoneBox(c, -s * 0.3, -s * 0.4, s * 0.6, s * 0.34, s, "stone");
  c.fillStyle = "rgba(92,70,46,0.5)";
  rrect(c, -s * 0.28, -s * 0.06, s * 0.56, s * 0.5, s * 0.2);
  c.fill();
  stroke(c, "rgba(0,0,0,0.35)", s * 0.04, [0, -s * 0.32, 0, -s * 0.16]);
  c.restore();
}

// ---------------------------------------------------------------- people and creatures

type Humanoid = {
  skin: string;
  cloth: string;
  wide?: number;
  weapon?: "sword" | "axe" | "club" | "staff" | "spear" | "claws" | "none";
  ears?: boolean;
  hood?: string;
  cape?: string;
  hat?: string;
  head?: number;
  horns?: boolean;
};

/** A figure seen from above, facing up: shoulders, arms, head, gear. */
function humanoid(c: C, r: number, h: Humanoid) {
  const w = h.wide ?? 1;
  if (h.cape) {
    c.fillStyle = h.cape;
    c.beginPath();
    c.moveTo(-r * 0.5 * w, -r * 0.05);
    c.quadraticCurveTo(-r * 0.8 * w, r * 0.7, 0, r * 0.85);
    c.quadraticCurveTo(r * 0.8 * w, r * 0.7, r * 0.5 * w, -r * 0.05);
    c.closePath();
    c.fill();
    c.fillStyle = "rgba(0,0,0,0.25)";
    c.beginPath();
    c.moveTo(0, r * 0.05);
    c.quadraticCurveTo(r * 0.5 * w, r * 0.6, 0, r * 0.85);
    c.closePath();
    c.fill();
  }
  // Arms.
  for (const s of [-1, 1]) {
    ball(c, s * r * 0.52 * w, -r * 0.12, r * 0.17 * w, h.cloth, 0.25, -0.45);
    ball(c, s * r * 0.5 * w, -r * 0.36, r * 0.12 * w, h.skin, 0.3, -0.4);
  }
  // Shoulders and body.
  c.save();
  c.scale(w, 0.55);
  ball(c, 0, r * 0.05, r * 0.52, h.cloth, 0.28, -0.5);
  c.restore();
  // Weapon in the right hand.
  const hx = r * 0.5 * w;
  const hy = -r * 0.36;
  switch (h.weapon) {
    case "sword":
      stroke(c, "#d7dde2", r * 0.07, [hx, hy, hx + r * 0.05, hy - r * 0.6]);
      stroke(c, "#6b4a22", r * 0.08, [hx - r * 0.1, hy + r * 0.02, hx + r * 0.1, hy - r * 0.02]);
      break;
    case "axe":
      stroke(c, "#5e3f22", r * 0.07, [hx, hy + r * 0.1, hx + r * 0.05, hy - r * 0.55]);
      c.fillStyle = "#b9c0c6";
      c.beginPath();
      c.moveTo(hx + r * 0.05, hy - r * 0.55);
      c.quadraticCurveTo(hx + r * 0.35, hy - r * 0.5, hx + r * 0.3, hy - r * 0.3);
      c.lineTo(hx + r * 0.04, hy - r * 0.38);
      c.closePath();
      c.fill();
      break;
    case "club":
      stroke(c, "#6b4a28", r * 0.12, [hx, hy, hx + r * 0.08, hy - r * 0.55]);
      ball(c, hx + r * 0.09, hy - r * 0.55, r * 0.1, "#7a5432");
      break;
    case "staff":
      stroke(c, "#5e3f22", r * 0.06, [hx, hy + r * 0.3, hx, hy - r * 0.6]);
      ball(c, hx, hy - r * 0.62, r * 0.09, "#8fd0ff", 0.5, -0.2);
      break;
    case "spear":
      stroke(c, "#6b4a28", r * 0.05, [hx, hy + r * 0.4, hx, hy - r * 0.75]);
      c.fillStyle = "#c7cdd2";
      c.beginPath();
      c.moveTo(hx, hy - r * 0.95);
      c.lineTo(hx + r * 0.06, hy - r * 0.72);
      c.lineTo(hx - r * 0.06, hy - r * 0.72);
      c.closePath();
      c.fill();
      break;
    case "claws":
      for (const s of [-1, 1])
        for (let k = -1; k <= 1; k++)
          stroke(c, "#e8e0d0", r * 0.03, [
            s * r * 0.5 * w + k * r * 0.05,
            -r * 0.42,
            s * r * 0.52 * w + k * r * 0.07,
            -r * 0.55,
          ]);
      break;
    default:
      break;
  }
  // Head.
  const hr = r * 0.25 * (h.head ?? 1);
  if (h.ears)
    for (const s of [-1, 1]) {
      c.fillStyle = tone(h.skin, -0.15);
      c.beginPath();
      c.moveTo(s * hr * 0.7, -hr * 0.2);
      c.lineTo(s * hr * 1.9, -hr * 0.6);
      c.lineTo(s * hr * 0.8, hr * 0.3);
      c.closePath();
      c.fill();
    }
  if (h.horns)
    for (const s of [-1, 1])
      stroke(c, "#d9cfb8", hr * 0.3, [
        s * hr * 0.5,
        -hr * 0.6,
        s * hr * 1.1,
        -hr * 1.3,
        s * hr * 0.9,
        -hr * 1.6,
      ]);
  ball(c, 0, -r * 0.06, hr, h.hood ?? h.skin, 0.35, -0.45);
  if (h.hood) {
    c.fillStyle = "rgba(0,0,0,0.55)";
    disc(c, 0, -r * 0.14, hr * 0.5);
    c.fill();
  }
  if (h.hat) {
    ball(c, 0, -r * 0.06, hr * 1.55, h.hat, 0.25, -0.5);
    ball(c, 0, -r * 0.06, hr * 0.8, tone(h.hat, -0.1), 0.3, -0.4);
  }
}

/** A four-legged beast from above: body, head, legs, tail. */
function beast(
  c: C,
  r: number,
  fur: string,
  opts: { long?: number; tail?: number; head?: number; snout?: boolean; ears?: boolean } = {},
) {
  const L = opts.long ?? 1;
  // Legs.
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    ball(c, sx * r * 0.3, sy * r * 0.42 * L, r * 0.12, tone(fur, -0.3));
  // Tail.
  stroke(c, tone(fur, -0.2), r * 0.1 * (opts.tail ?? 1), [
    0,
    r * 0.55 * L,
    r * 0.12,
    r * 0.8 * L,
    r * 0.05,
    r * 0.98 * L,
  ]);
  // Body.
  c.save();
  c.scale(0.55, L);
  ball(c, 0, r * 0.08, r * 0.62, fur, 0.3, -0.45);
  c.restore();
  // Fur strokes.
  for (let i = 0; i < 10; i++) {
    const y = -r * 0.3 * L + (i / 10) * r * 0.75 * L;
    stroke(c, tone(fur, -0.3, 0.6), r * 0.025, [-r * 0.15, y, 0, y + r * 0.05, r * 0.15, y]);
  }
  // Head.
  const hr = r * 0.22 * (opts.head ?? 1);
  const hy = -r * 0.5 * L;
  if (opts.ears)
    for (const s of [-1, 1]) {
      c.fillStyle = tone(fur, -0.25);
      c.beginPath();
      c.moveTo(s * hr * 0.3, hy - hr * 0.3);
      c.lineTo(s * hr * 0.9, hy - hr * 1.2);
      c.lineTo(s * hr * 1, hy);
      c.closePath();
      c.fill();
    }
  ball(c, 0, hy, hr, fur, 0.35, -0.4);
  if (opts.snout) ball(c, 0, hy - hr * 0.9, hr * 0.5, tone(fur, -0.1), 0.3, -0.4);
  c.fillStyle = "#ffd23a";
  disc(c, -hr * 0.4, hy - hr * 0.35, hr * 0.14);
  c.fill();
  disc(c, hr * 0.4, hy - hr * 0.35, hr * 0.14);
  c.fill();
}

const FOE = "#a3262a";
const BEAST = "#8a5a1a";
const UNDEAD = "#5b5f78";

function monster(
  id: string,
  name: string,
  size: number,
  tags: string,
  ring: string,
  body: (c: C, r: number) => void,
): ObjectDef {
  return {
    id,
    name,
    category: "monsters",
    w: size,
    h: size,
    tags: `monster creature enemy foe token mini ${tags}`,
    lift: 1,
    draw: (c, W, H) => mini(c, U(W, H) * 0.47, ring, (g, r) => body(g, r * 1.3)),
  };
}

// ---------------------------------------------------------------- the list

export const MORE_OBJECTS: ObjectDef[] = [
  // ---- buildings
  {
    id: "stone_house",
    name: "Stone house",
    category: "buildings",
    w: 3,
    h: 2,
    solid: true,
    tags: "home cottage slate grey building",
    draw: (c, W, H) => building(c, W, H, "#4d5866", "slate", { seed: 4 }),
  },
  {
    id: "timber_house",
    name: "Timber house",
    category: "buildings",
    w: 3,
    h: 2,
    solid: true,
    tags: "home tudor village wooden building",
    draw: (c, W, H) => building(c, W, H, "#8a3b2a", "tile", { seed: 7 }),
  },
  {
    id: "wood_shack",
    name: "Wooden shack",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    tags: "hut poor shed cabin",
    draw: (c, W, H) => building(c, W, H, "#6e4c2e", "wood", { chimney: false, seed: 9 }),
  },
  {
    id: "longhouse",
    name: "Longhouse",
    category: "buildings",
    w: 6,
    h: 2,
    solid: true,
    tags: "hall viking great hall feast",
    draw: (c, W, H) => {
      building(c, W, H, "#b8954e", "thatch", { chimney: false, seed: 13 });
      const u = U(W, H);
      for (const x of [-W * 0.22, W * 0.22]) chimneyHQ(c, x, 0, u * 0.14);
    },
  },
  {
    id: "manor",
    name: "Manor house",
    category: "buildings",
    w: 5,
    h: 4,
    solid: true,
    tags: "mansion noble estate rich lord",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.fillStyle = "#cdbb9a";
      c.fillRect(-W / 2, -H / 2, W, H * 0.5);
      c.fillRect(-W / 2, -H / 2, W * 0.36, H);
      roof(c, -W / 2, -H / 2, W, H * 0.48, "#3f4a5c", "slate", 21);
      roof(c, -W / 2, -H / 2 + H * 0.3, W * 0.36, H * 0.7, "#3f4a5c", "slate", 22);
      chimneyHQ(c, W * 0.3, -H * 0.36, u * 0.12);
      chimneyHQ(c, -W * 0.34, H * 0.25, u * 0.12);
      // Garden patch in the corner.
      c.beginPath();
      c.rect(-W * 0.1, H * 0.05, W * 0.58, H * 0.42);
      fillTexture(c, "grass", u * 0.35);
      for (let i = 0; i < 3; i++)
        crownHQ(c, W * (0.02 + i * 0.16), H * 0.3, u * 0.08, 30 + i, "#2f5a2a", "#7fb05a", 6);
    },
  },
  {
    id: "inn",
    name: "Inn (big)",
    category: "buildings",
    w: 5,
    h: 4,
    solid: true,
    tags: "tavern pub hostel rooms",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.fillStyle = "#cdbb9a";
      c.fillRect(-W / 2, -H / 2, W, H * 0.55);
      c.fillRect(W * 0.12, -H / 2, W * 0.38, H);
      roof(c, -W / 2, -H / 2, W, H * 0.52, "#7a2f22", "tile", 31);
      roof(c, W * 0.12, -H / 2 + H * 0.3, W * 0.38, H * 0.7, "#7a2f22", "tile", 32);
      chimneyHQ(c, -W * 0.3, -H * 0.3, u * 0.13);
      // Hanging sign.
      c.fillStyle = "#4a2f1a";
      c.fillRect(-W * 0.3, H * 0.04, u * 0.3, u * 0.14);
      c.fillStyle = "#e0b04a";
      disc(c, -W * 0.3 + u * 0.15, H * 0.04 + u * 0.07, u * 0.05);
      c.fill();
      barrelTop(c, -W * 0.38, H * 0.25, u * 0.07);
      barrelTop(c, -W * 0.28, H * 0.3, u * 0.07);
    },
  },
  {
    id: "blacksmith",
    name: "Blacksmith",
    category: "buildings",
    w: 3,
    h: 3,
    solid: true,
    tags: "smithy forge armory weapons",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.fillStyle = "#cdbb9a";
      c.fillRect(-W / 2, -H / 2, W, H * 0.6);
      roof(c, -W / 2, -H / 2, W, H * 0.58, "#4a4f57", "slate", 41);
      chimneyHQ(c, W * 0.28, -H * 0.3, u * 0.16);
      // Open yard with anvil and coals.
      c.beginPath();
      c.rect(-W / 2, H * 0.1, W, H * 0.4);
      fillTexture(c, "dirt", u * 0.4);
      c.fillStyle = "#2b2b2f";
      c.fillRect(-W * 0.3, H * 0.22, u * 0.22, u * 0.1);
      c.fillRect(-W * 0.26, H * 0.2, u * 0.12, u * 0.14);
      c.fillStyle = "#3a2a1c";
      disc(c, W * 0.2, H * 0.3, u * 0.12);
      c.fill();
      fire(c, W * 0.2, H * 0.3, u * 0.07);
    },
  },
  {
    id: "stable",
    name: "Stable",
    category: "buildings",
    w: 4,
    h: 2,
    solid: true,
    tags: "horses barn farm stalls",
    draw: (c, W, H) => {
      const u = U(W, H);
      roof(c, -W / 2, -H / 2, W, H * 0.6, "#6e4c2e", "wood", 51);
      c.beginPath();
      c.rect(-W / 2, H * 0.1, W, H * 0.4);
      fillTexture(c, "mud", u * 0.4);
      for (let i = 0; i <= 4; i++)
        stroke(c, "#4a2f1a", u * 0.04, [
          -W / 2 + (i * W) / 4,
          H * 0.1,
          -W / 2 + (i * W) / 4,
          H * 0.48,
        ]);
      stroke(c, "#4a2f1a", u * 0.04, [-W / 2, H * 0.48, W / 2, H * 0.48]);
      for (let i = 0; i < 3; i++) {
        c.fillStyle = "#d4b055";
        blob(c, -W * 0.36 + i * W * 0.25, H * 0.3, u * 0.08, u * 0.06, i, 0.4);
        c.fill();
      }
    },
  },
  {
    id: "chapel",
    name: "Church",
    category: "buildings",
    w: 4,
    h: 6,
    solid: true,
    tags: "chapel temple holy priest religion bell tower",
    draw: (c, W, H) => {
      const u = U(W, H);
      const nave = W * 0.5;
      roof(c, -nave / 2, -H / 2 + H * 0.12, nave, H * 0.88, "#3e4552", "slate", 61);
      roof(c, -W / 2, -H * 0.12, W, H * 0.22, "#3e4552", "slate", 62);
      // Bell tower at the front.
      const t = nave * 0.7;
      stoneBox(c, -t / 2, H / 2 - t * 1.05, t, t, u * 0.5);
      c.save();
      c.translate(0, H / 2 - t * 0.55);
      c.fillStyle = "#2f3440";
      c.beginPath();
      c.moveTo(-t * 0.42, -t * 0.42);
      c.lineTo(t * 0.42, -t * 0.42);
      c.lineTo(t * 0.42, t * 0.42);
      c.lineTo(-t * 0.42, t * 0.42);
      c.closePath();
      c.fill();
      for (let k = 0; k < 4; k++) {
        c.fillStyle = tone("#3e4552", k === 0 || k === 3 ? 0.15 : -0.25);
        c.beginPath();
        c.moveTo(0, 0);
        const a = (k * Math.PI) / 2 - Math.PI * 0.75;
        c.lineTo(Math.cos(a) * t * 0.6, Math.sin(a) * t * 0.6);
        c.lineTo(Math.cos(a + Math.PI / 2) * t * 0.6, Math.sin(a + Math.PI / 2) * t * 0.6);
        c.closePath();
        c.fill();
      }
      stroke(c, "#e6c66a", t * 0.06, [0, -t * 0.2, 0, t * 0.2]);
      stroke(c, "#e6c66a", t * 0.06, [-t * 0.12, -t * 0.08, t * 0.12, -t * 0.08]);
      c.restore();
    },
  },
  {
    id: "cathedral",
    name: "Cathedral",
    category: "buildings",
    w: 7,
    h: 10,
    solid: true,
    tags: "church big holy temple abbey",
    draw: (c, W, H) => {
      const u = U(W, H);
      const nave = W * 0.42;
      for (const s of [-1, 1])
        roof(
          c,
          s * nave * 0.5 - (s > 0 ? 0 : W * 0.18),
          -H * 0.3,
          W * 0.18,
          H * 0.66,
          "#4b5160",
          "slate",
          70 + s,
        );
      roof(c, -nave / 2, -H / 2 + H * 0.06, nave, H * 0.84, "#3b404d", "slate", 72);
      roof(c, -W / 2, -H * 0.18, W, H * 0.16, "#3b404d", "slate", 73);
      for (const s of [-1, 1])
        towerHQ(c, s * nave * 0.38, H / 2 - u * 0.2, u * 0.17, "#2e3340", 74 + s);
      // Rose window glint at the crossing.
      const g = c.createRadialGradient(0, -H * 0.1, 0, 0, -H * 0.1, u * 0.14);
      g.addColorStop(0, "#ffe9a8");
      g.addColorStop(0.5, "#c9663a");
      g.addColorStop(1, "#3b404d");
      c.fillStyle = g;
      disc(c, 0, -H * 0.1, u * 0.12);
      c.fill();
    },
  },
  {
    id: "keep",
    name: "Castle keep",
    category: "buildings",
    w: 5,
    h: 5,
    solid: true,
    tags: "castle fort tower stronghold lord",
    lift: 3,
    draw: (c, W, H) => {
      const u = U(W, H);
      stoneBox(c, -W / 2 + u * 0.1, -H / 2 + u * 0.1, W - u * 0.2, H - u * 0.2, u * 0.4, "stone");
      battlement(c, -W / 2 + u * 0.1, -H / 2 + u * 0.1, W - u * 0.2, u * 0.12, u * 0.5);
      battlement(c, -W / 2 + u * 0.1, H / 2 - u * 0.22, W - u * 0.2, u * 0.12, u * 0.5);
      battlement(c, -W / 2 + u * 0.1, -H / 2 + u * 0.1, u * 0.12, H - u * 0.2, u * 0.5);
      battlement(c, W / 2 - u * 0.22, -H / 2 + u * 0.1, u * 0.12, H - u * 0.2, u * 0.5);
      roof(c, -W * 0.22, -H * 0.22, W * 0.44, H * 0.44, "#3d4458", "slate", 81);
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        towerHQ(
          c,
          sx * (W / 2 - u * 0.16),
          sy * (H / 2 - u * 0.16),
          u * 0.16,
          "#3d4458",
          82 + sx + sy * 3,
        );
    },
  },
  {
    id: "square_tower",
    name: "Watchtower",
    category: "buildings",
    w: 2,
    h: 2,
    solid: true,
    lift: 3,
    tags: "guard lookout tower square",
    draw: (c, W, H) => {
      const u = U(W, H);
      stoneBox(c, -W / 2 + u * 0.06, -H / 2 + u * 0.06, W - u * 0.12, H - u * 0.12, u * 0.5);
      battlement(c, -W / 2 + u * 0.06, -H / 2 + u * 0.06, W - u * 0.12, u * 0.14, u * 0.5);
      battlement(c, -W / 2 + u * 0.06, H / 2 - u * 0.2, W - u * 0.12, u * 0.14, u * 0.5);
      planksBox(c, -u * 0.25, -u * 0.25, u * 0.5, u * 0.5, "#6b4a2b");
      torchLight(c, 0, 0, u * 0.12);
    },
  },
  {
    id: "mausoleum",
    name: "Mausoleum",
    category: "buildings",
    w: 3,
    h: 3,
    solid: true,
    tags: "tomb crypt grave cemetery dead vampire",
    draw: (c, W, H) => {
      const u = U(W, H);
      stoneBox(
        c,
        -W / 2 + u * 0.05,
        -H / 2 + u * 0.05,
        W - u * 0.1,
        H - u * 0.1,
        u * 0.4,
        "marble",
        "rgba(40,40,50,0.35)",
      );
      roof(c, -W / 2 + u * 0.12, -H / 2 + u * 0.12, W - u * 0.24, H * 0.7, "#5c5e66", "slate", 91);
      for (const s of [-1, 1]) {
        ball(c, s * W * 0.32, H * 0.36, u * 0.08, "#9a9a9e");
      }
      c.fillStyle = "#16120e";
      c.fillRect(-u * 0.14, H / 2 - u * 0.28, u * 0.28, u * 0.22);
    },
  },
  {
    id: "burned_house",
    name: "Burned house",
    category: "buildings",
    w: 3,
    h: 2,
    tags: "ruin fire ash destroyed raid",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.beginPath();
      c.rect(-W / 2, -H / 2, W, H);
      fillTexture(c, "ash", u * 0.4);
      const t = u * 0.1;
      c.fillStyle = "#24201c";
      c.fillRect(-W / 2, -H / 2, W * 0.8, t);
      c.fillRect(-W / 2, -H / 2, t, H);
      c.fillRect(W / 2 - t, -H * 0.1, t, H * 0.6);
      for (let i = 0; i < 7; i++) {
        const x = (hsh(i * 3) - 0.5) * W * 0.8;
        const y = (hsh(i * 5) - 0.5) * H * 0.8;
        stroke(c, "#1a120c", u * 0.07, [
          x,
          y,
          x + (hsh(i) - 0.5) * u * 0.6,
          y + (hsh(i * 2) - 0.5) * u * 0.4,
        ]);
      }
      for (let i = 0; i < 3; i++) {
        const g = c.createRadialGradient(
          -W * 0.2 + i * W * 0.2,
          0,
          0,
          -W * 0.2 + i * W * 0.2,
          0,
          u * 0.12,
        );
        g.addColorStop(0, "rgba(255,120,40,0.7)");
        g.addColorStop(1, "rgba(255,80,20,0)");
        c.fillStyle = g;
        disc(c, -W * 0.2 + i * W * 0.2, 0, u * 0.12);
        c.fill();
      }
    },
  },
  {
    id: "ruined_house",
    name: "Ruined house",
    category: "buildings",
    w: 3,
    h: 3,
    tags: "ruin abandoned broken old haunted",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.beginPath();
      c.rect(-W / 2 + u * 0.08, -H / 2 + u * 0.08, W - u * 0.16, H - u * 0.16);
      fillTexture(c, "wood", u * 0.45);
      c.fillStyle = "rgba(20,15,10,0.35)";
      c.fillRect(-W / 2, -H / 2, W, H);
      roof(c, -W / 2, -H / 2, W * 0.55, H, "#6a3a2a", "tile", 101);
      for (let i = 0; i < 8; i++)
        rockHQ(
          c,
          (hsh(i * 7) - 0.2) * W * 0.6,
          (hsh(i * 9) - 0.5) * H * 0.8,
          u * 0.05,
          i,
          "#6d655c",
          false,
        );
      for (let i = 0; i < 4; i++)
        stroke(c, "#3b2616", u * 0.05, [
          W * 0.1 + i * u * 0.1,
          -H * 0.3,
          W * 0.15 + i * u * 0.08,
          H * 0.2,
        ]);
    },
  },
  {
    id: "shrine",
    name: "Roadside shrine",
    category: "buildings",
    w: 1,
    h: 1,
    tags: "altar holy prayer statue small",
    draw: (c, W, H) => {
      const u = U(W, H);
      roof(c, -W * 0.42, -H * 0.42, W * 0.84, H * 0.84, "#5a3b22", "wood", 111);
      candle(c, -u * 0.15, u * 0.3, u * 0.1);
      candle(c, u * 0.15, u * 0.3, u * 0.1);
    },
  },

  // ---- walls and fences
  {
    id: "stone_wall_long",
    name: "Stone wall",
    category: "walls",
    w: 4,
    h: 1,
    solid: true,
    tags: "wall barrier town",
    draw: (c, W, H) => {
      const u = U(W, H);
      stoneBox(c, -W / 2, -H * 0.3, W, H * 0.6, u * 0.6, "wall");
      c.fillStyle = "rgba(255,240,220,0.12)";
      c.fillRect(-W / 2, -H * 0.3, W, H * 0.12);
    },
  },
  {
    id: "brick_wall",
    name: "Brick wall",
    category: "walls",
    w: 4,
    h: 1,
    solid: true,
    tags: "wall red town",
    draw: (c, W, H) => {
      const h = H * 0.5;
      c.fillStyle = "#3a1d15";
      c.fillRect(-W / 2, -h / 2, W, h);
      const bh = h / 3;
      for (let r = 0; r < 3; r++)
        for (let x = -W / 2 - (r % 2) * bh; x < W / 2; x += bh * 2) {
          c.fillStyle = tone("#9a4a33", (hsh(r * 31 + x) - 0.5) * 0.3);
          c.fillRect(
            Math.max(-W / 2, x + 0.6),
            -h / 2 + r * bh + 0.6,
            Math.min(bh * 2 - 1.2, W / 2 - x - 0.6),
            bh - 1.2,
          );
        }
      c.fillStyle = "rgba(255,230,200,0.15)";
      c.fillRect(-W / 2, -h / 2, W, bh * 0.4);
    },
  },
  {
    id: "palisade",
    name: "Wooden palisade",
    category: "walls",
    w: 4,
    h: 1,
    solid: true,
    tags: "stockade fort log wall camp",
    draw: (c, W, H) => {
      const r = H * 0.22;
      for (let x = -W / 2 + r; x <= W / 2 - r + 0.1; x += r * 1.8) {
        ball(c, x, 0, r, "#7a5432", 0.3, -0.5);
        c.fillStyle = "#3a2414";
        disc(c, x, 0, r * 0.35);
        c.fill();
      }
    },
  },
  {
    id: "iron_fence",
    name: "Iron fence",
    category: "walls",
    w: 4,
    h: 1,
    tags: "railing cemetery gate manor",
    draw: (c, W, H) => {
      const u = U(W, H);
      stroke(c, "#1c1d20", u * 0.08, [-W / 2, 0, W / 2, 0]);
      for (let x = -W / 2 + u * 0.1; x < W / 2; x += u * 0.22) {
        c.fillStyle = "#2b2d33";
        disc(c, x, 0, u * 0.07);
        c.fill();
        c.fillStyle = "#8a8f99";
        disc(c, x - u * 0.02, -u * 0.02, u * 0.025);
        c.fill();
      }
    },
  },
  {
    id: "wall_corner",
    name: "Wall corner",
    category: "walls",
    w: 2,
    h: 2,
    solid: true,
    tags: "corner wall turn stone",
    draw: (c, W, H) => {
      const u = U(W, H);
      const t = u * 0.3;
      stoneBox(c, -W / 2, -H / 2 + u * 0.1, W, t, u * 0.5, "wall");
      stoneBox(c, -W / 2 + u * 0.1, -H / 2 + u * 0.1, t, H - u * 0.1, u * 0.5, "wall");
    },
  },
  {
    id: "wooden_gate",
    name: "Wooden gate",
    category: "walls",
    w: 2,
    h: 1,
    tags: "door entrance gate fence",
    draw: (c, W, H) => {
      const u = U(W, H);
      planksBox(c, -W / 2 + u * 0.15, -H * 0.18, W - u * 0.3, H * 0.36, "#7b5332");
      stroke(c, "#2b2b2b", u * 0.06, [-W / 2 + u * 0.2, -H * 0.05, W / 2 - u * 0.2, -H * 0.05]);
      for (const s of [-1, 1]) ball(c, s * (W / 2 - u * 0.12), 0, u * 0.14, "#6d655c");
    },
  },
  {
    id: "portcullis",
    name: "Portcullis gate",
    category: "walls",
    w: 2,
    h: 1,
    solid: true,
    tags: "castle gate iron bars entrance",
    draw: (c, W, H) => {
      const u = U(W, H);
      for (const s of [-1, 1])
        stoneBox(c, s > 0 ? W / 2 - u * 0.4 : -W / 2, -H * 0.4, u * 0.4, H * 0.8, u * 0.5, "wall");
      c.fillStyle = "#0e0c0a";
      c.fillRect(-W / 2 + u * 0.4, -H * 0.2, W - u * 0.8, H * 0.4);
      for (let x = -W / 2 + u * 0.48; x < W / 2 - u * 0.4; x += u * 0.14)
        stroke(c, "#5d6068", u * 0.04, [x, -H * 0.2, x, H * 0.2]);
      stroke(c, "#5d6068", u * 0.04, [-W / 2 + u * 0.4, 0, W / 2 - u * 0.4, 0]);
    },
  },
  {
    id: "archway",
    name: "Stone archway",
    category: "walls",
    w: 3,
    h: 1,
    tags: "arch gate entrance ruin",
    draw: (c, W, H) => {
      const u = U(W, H);
      for (const s of [-1, 1])
        stoneBox(c, s > 0 ? W / 2 - u * 0.5 : -W / 2, -H * 0.4, u * 0.5, H * 0.8, u * 0.5, "stone");
      c.globalAlpha = 0.85;
      stoneBox(c, -W / 2 + u * 0.3, -H * 0.18, W - u * 0.6, H * 0.36, u * 0.4, "stone");
      c.globalAlpha = 1;
      ball(c, 0, 0, u * 0.1, "#8a837b");
    },
  },
  {
    id: "broken_wall",
    name: "Broken wall",
    category: "walls",
    w: 4,
    h: 1,
    solid: true,
    tags: "ruin rubble wall old",
    draw: (c, W, H) => {
      const u = U(W, H);
      stoneBox(c, -W / 2, -H * 0.28, W * 0.38, H * 0.56, u * 0.6, "wall");
      stoneBox(c, W * 0.1, -H * 0.28, W * 0.4, H * 0.56, u * 0.6, "wall");
      for (let i = 0; i < 6; i++)
        rockHQ(
          c,
          -W * 0.1 + (hsh(i * 3) - 0.5) * W * 0.25,
          (hsh(i * 5) - 0.5) * H * 0.7,
          u * 0.1,
          i * 4,
          "#5d574f",
          false,
        );
    },
  },

  // ---- nature
  {
    id: "oak_big",
    name: "Great oak",
    category: "nature",
    w: 4,
    h: 4,
    lift: 3,
    tags: "tree huge old forest canopy",
    draw: (c, W, H) => crownHQ(c, 0, 0, U(W, H) * 0.48, 201, "#1e4220", "#79ad4e", 12),
  },
  {
    id: "birch",
    name: "Birch tree",
    category: "nature",
    w: 1,
    h: 1,
    lift: 3,
    tags: "tree light forest white",
    draw: (c, W, H) => crownHQ(c, 0, 0, U(W, H) * 0.46, 211, "#4f7a2c", "#c4dc7a", 7),
  },
  {
    id: "willow",
    name: "Willow",
    category: "nature",
    w: 3,
    h: 3,
    lift: 3,
    tags: "tree river droop swamp weeping",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.47;
      crownHQ(c, 0, 0, r, 221, "#3c5e2a", "#a6c46a", 10);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * TAU;
        stroke(c, i % 2 ? "rgba(170,200,110,0.65)" : "rgba(80,120,50,0.6)", r * 0.03, [
          Math.cos(a) * r * 0.35,
          Math.sin(a) * r * 0.35,
          Math.cos(a) * r * 0.98,
          Math.sin(a) * r * 0.98,
        ]);
      }
    },
  },
  {
    id: "cherry_tree",
    name: "Blossom tree",
    category: "nature",
    w: 2,
    h: 2,
    lift: 3,
    tags: "tree pink flowers cherry spring garden",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.46;
      crownHQ(c, 0, 0, r, 231, "#9c3f6a", "#ffc6dc", 9);
      for (let i = 0; i < 18; i++) {
        c.fillStyle = i % 2 ? "#fff0f6" : "#ffb3cf";
        disc(c, (hsh(i * 3) - 0.5) * r * 1.6, (hsh(i * 7) - 0.5) * r * 1.6, r * 0.04);
        c.fill();
      }
    },
  },
  {
    id: "palm",
    name: "Palm tree",
    category: "nature",
    w: 2,
    h: 2,
    lift: 3,
    tags: "tree beach desert tropical island",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.47;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.3;
        c.save();
        c.rotate(a);
        c.fillStyle = i % 2 ? "#3e7a34" : "#2f6a2c";
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(r * 0.5, -r * 0.22, r, 0);
        c.quadraticCurveTo(r * 0.5, r * 0.18, 0, 0);
        c.fill();
        for (let k = 1; k < 8; k++)
          stroke(c, "rgba(120,170,80,0.7)", r * 0.015, [
            (k / 8) * r,
            0,
            (k / 8) * r + r * 0.05,
            -r * 0.1,
          ]);
        c.restore();
      }
      ball(c, 0, 0, r * 0.12, "#7a5a2a");
    },
  },
  {
    id: "spooky_tree",
    name: "Twisted dead tree",
    category: "nature",
    w: 2,
    h: 2,
    lift: 3,
    tags: "dead haunted gothic horror spooky bare",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.48;
      ball(c, 0, 0, r * 0.16, "#2e241c");
      const branch = (x: number, y: number, a: number, l: number, w: number, d: number) => {
        if (d > 4 || l < r * 0.05) return;
        const x2 = x + Math.cos(a) * l;
        const y2 = y + Math.sin(a) * l;
        stroke(c, d < 2 ? "#3a2c22" : "#2a201a", w, [
          x,
          y,
          (x + x2) / 2 + Math.sin(a) * l * 0.15,
          (y + y2) / 2 - Math.cos(a) * l * 0.15,
          x2,
          y2,
        ]);
        branch(x2, y2, a - 0.5 + hsh(d * 13 + l) * 0.3, l * 0.62, w * 0.6, d + 1);
        branch(x2, y2, a + 0.45 - hsh(d * 7 + l) * 0.3, l * 0.58, w * 0.6, d + 1);
      };
      for (let i = 0; i < 5; i++) branch(0, 0, (i / 5) * TAU + 0.4, r * 0.45, r * 0.1, 0);
    },
  },
  {
    id: "thorn_bush",
    name: "Thorn bush",
    category: "nature",
    w: 1,
    h: 1,
    tags: "bramble bush briar hedge spiky",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.45;
      crownHQ(c, 0, 0, r, 241, "#2c3a1c", "#6a7a3a", 7);
      for (let i = 0; i < 14; i++) {
        const a = hsh(i * 3) * TAU;
        stroke(c, "#4a3222", r * 0.05, [
          Math.cos(a) * r * 0.3,
          Math.sin(a) * r * 0.3,
          Math.cos(a) * r * 1.05,
          Math.sin(a) * r * 1.05,
        ]);
      }
      for (let i = 0; i < 5; i++) {
        c.fillStyle = "#7a1a2a";
        disc(c, (hsh(i * 9) - 0.5) * r, (hsh(i * 11) - 0.5) * r, r * 0.07);
        c.fill();
      }
    },
  },
  {
    id: "grass_patch",
    name: "Tall grass patch",
    category: "nature",
    w: 2,
    h: 2,
    lift: 0,
    tags: "grass meadow field weeds wild",
    draw: (c, W, H) => {
      const u = U(W, H);
      for (let i = 0; i < 22; i++)
        tuft(
          c,
          (hsh(i * 3) - 0.5) * W * 0.8,
          (hsh(i * 7) - 0.5) * H * 0.8,
          u * (0.1 + hsh(i) * 0.06),
          i,
          i % 3 ? "#5f9142" : "#86ac4e",
        );
    },
  },
  {
    id: "grass_tufts",
    name: "Grass tufts",
    category: "nature",
    w: 1,
    h: 1,
    lift: 0,
    tags: "grass small weeds detail",
    draw: (c, W, H) => {
      const u = U(W, H);
      for (let i = 0; i < 4; i++)
        tuft(
          c,
          (hsh(i * 5 + 1) - 0.5) * W * 0.6,
          (hsh(i * 9 + 2) - 0.5) * H * 0.6,
          u * 0.18,
          i + 40,
        );
    },
  },
  {
    id: "fern",
    name: "Ferns",
    category: "nature",
    w: 1,
    h: 1,
    tags: "plant forest undergrowth jungle",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.45;
      for (let i = 0; i < 7; i++) {
        c.save();
        c.rotate((i / 7) * TAU + 0.2);
        stroke(c, "#2f5a26", r * 0.05, [0, 0, r * 0.95, 0]);
        for (let k = 1; k < 9; k++) {
          const x = (k / 9) * r * 0.95;
          const l = r * 0.2 * (1 - k / 10);
          stroke(c, k % 2 ? "#4f8a3a" : "#6aa24a", r * 0.035, [
            x,
            0,
            x + l * 0.4,
            -l,
            x,
            0,
            x + l * 0.4,
            l,
          ]);
        }
        c.restore();
      }
    },
  },
  {
    id: "flower_patch",
    name: "Flower bed",
    category: "nature",
    w: 2,
    h: 2,
    lift: 0,
    tags: "flowers garden colour meadow",
    draw: (c, W, H) => {
      const u = U(W, H);
      blob(c, 0, 0, W * 0.46, H * 0.46, 251, 0.2);
      fillTexture(c, "forest", u * 0.4);
      const cols = ["#e85a7a", "#f2c84a", "#9b6be0", "#ffffff", "#ff8a3a"];
      for (let i = 0; i < 40; i++) {
        const x = (hsh(i * 3) - 0.5) * W * 0.8;
        const y = (hsh(i * 7) - 0.5) * H * 0.8;
        if ((x * x) / (W * W) + (y * y) / (H * H) > 0.17) continue;
        c.fillStyle = "#3d6a2a";
        disc(c, x + u * 0.01, y + u * 0.015, u * 0.03);
        c.fill();
        for (let p = 0; p < 5; p++) {
          c.fillStyle = cols[i % cols.length];
          const a = (p / 5) * TAU;
          disc(c, x + Math.cos(a) * u * 0.018, y + Math.sin(a) * u * 0.018, u * 0.016);
          c.fill();
        }
        c.fillStyle = "#ffe46a";
        disc(c, x, y, u * 0.01);
        c.fill();
      }
    },
  },
  {
    id: "giant_mushroom",
    name: "Giant mushroom",
    category: "nature",
    w: 2,
    h: 2,
    lift: 3,
    tags: "fungus feywild underdark magic glowing",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.46;
      ball(c, 0, 0, r, "#8a2f5a", 0.35, -0.45);
      for (let i = 0; i < 9; i++) {
        const a = hsh(i * 3) * TAU;
        const d = hsh(i * 5) * r * 0.75;
        ball(c, Math.cos(a) * d, Math.sin(a) * d, r * (0.06 + hsh(i) * 0.06), "#f1dbe8", 0.3, -0.2);
      }
      c.strokeStyle = "rgba(255,200,240,0.35)";
      c.lineWidth = Math.max(1, r * 0.04);
      disc(c, 0, 0, r * 1.05);
      c.stroke();
    },
  },
  {
    id: "mushroom_ring",
    name: "Fairy ring",
    category: "nature",
    w: 2,
    h: 2,
    lift: 1,
    tags: "mushrooms circle fey magic witch",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.42;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        ball(
          c,
          Math.cos(a) * r,
          Math.sin(a) * r,
          r * (0.08 + hsh(i) * 0.05),
          i % 3 ? "#d8c7a4" : "#b8382f",
          0.4,
          -0.4,
        );
      }
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, "rgba(190,255,220,0.25)");
      g.addColorStop(1, "rgba(190,255,220,0)");
      c.fillStyle = g;
      disc(c, 0, 0, r);
      c.fill();
    },
  },
  {
    id: "mossy_boulder",
    name: "Mossy boulders",
    category: "nature",
    w: 2,
    h: 2,
    solid: true,
    tags: "rock stone boulder moss cover",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.45;
      rockHQ(c, -r * 0.25, -r * 0.1, r * 0.62, 301, "#6d675f");
      rockHQ(c, r * 0.4, r * 0.35, r * 0.42, 302, "#77716a");
      rockHQ(c, r * 0.45, -r * 0.45, r * 0.3, 303, "#827b72");
    },
  },
  {
    id: "log_pile",
    name: "Log pile",
    category: "camp",
    w: 2,
    h: 1,
    tags: "wood firewood lumber timber",
    draw: (c, W, H) => {
      const r = H * 0.2;
      for (let row = 0; row < 2; row++)
        for (let x = -W / 2 + r * (1 + row); x < W / 2 - r * 0.5; x += r * 2.05) {
          const y = -H * 0.18 + row * r * 1.7;
          ball(c, x, y, r, "#8a6034", 0.25, -0.4);
          c.strokeStyle = "rgba(60,35,15,0.6)";
          c.lineWidth = Math.max(0.5, r * 0.08);
          disc(c, x, y, r * 0.55);
          c.stroke();
          disc(c, x, y, r * 0.25);
          c.stroke();
        }
    },
  },
  {
    id: "pumpkin_patch",
    name: "Pumpkin patch",
    category: "camp",
    w: 2,
    h: 2,
    lift: 0,
    tags: "farm harvest autumn field halloween gourd",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.beginPath();
      c.rect(-W / 2, -H / 2, W, H);
      fillTexture(c, "farm", u * 0.4);
      for (let i = 0; i < 9; i++) {
        const x = (hsh(i * 3) - 0.5) * W * 0.75;
        const y = (hsh(i * 7) - 0.5) * H * 0.75;
        const r = u * (0.07 + hsh(i) * 0.05);
        stroke(c, "#3f6a2a", u * 0.015, [x, y, x + r * 1.5, y - r]);
        ball(c, x, y, r, "#d8761e", 0.35, -0.45);
        c.strokeStyle = "rgba(120,50,10,0.5)";
        c.lineWidth = Math.max(0.5, r * 0.08);
        c.beginPath();
        c.ellipse(x, y, r * 0.4, r * 0.95, 0, 0, TAU);
        c.stroke();
        c.fillStyle = "#4a6a2a";
        disc(c, x, y - r * 0.8, r * 0.18);
        c.fill();
      }
    },
  },
  {
    id: "corn_field",
    name: "Cornfield",
    category: "camp",
    w: 3,
    h: 3,
    lift: 0,
    tags: "farm crops wheat field maze scarecrow",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.beginPath();
      c.rect(-W / 2, -H / 2, W, H);
      fillTexture(c, "farm", u * 0.3);
      for (let y = -H / 2 + u * 0.06; y < H / 2; y += u * 0.12)
        for (let x = -W / 2 + u * 0.05; x < W / 2; x += u * 0.1)
          tuft(
            c,
            x + (hsh(x + y) - 0.5) * u * 0.03,
            y,
            u * 0.06,
            x * 3 + y,
            hsh(x * y) > 0.5 ? "#c9b04a" : "#8aa040",
          );
    },
  },
  {
    id: "scarecrow",
    name: "Scarecrow",
    category: "camp",
    w: 1,
    h: 1,
    tags: "farm field straw crows horror harvest",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.45;
      stroke(c, "#5e3f22", r * 0.12, [-r * 0.95, 0, r * 0.95, 0]);
      for (const s of [-1, 1]) {
        c.fillStyle = "#d4b055";
        c.beginPath();
        c.moveTo(s * r * 0.95, 0);
        c.lineTo(s * r * 1.05, -r * 0.15);
        c.lineTo(s * r * 1.1, r * 0.12);
        c.closePath();
        c.fill();
      }
      c.save();
      c.scale(1, 0.6);
      ball(c, 0, 0, r * 0.45, "#6b5a3a", 0.25, -0.45);
      c.restore();
      ball(c, 0, 0, r * 0.38, "#4a3a2a", 0.2, -0.5);
      ball(c, 0, 0, r * 0.22, "#7a6644", 0.25, -0.4);
    },
  },
  {
    id: "lava_crack",
    name: "Lava crack",
    category: "water",
    w: 4,
    h: 1,
    lift: 0,
    tags: "lava fire volcano fissure magma danger",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.beginPath();
      c.moveTo(-W / 2, 0);
      const pts: [number, number][] = [];
      for (let i = 0; i <= 10; i++) pts.push([-W / 2 + (i / 10) * W, (hsh(i * 3) - 0.5) * H * 0.4]);
      pts.forEach(([x, y]) => c.lineTo(x, y - H * (0.12 + hsh(x) * 0.1)));
      for (let i = pts.length - 1; i >= 0; i--)
        c.lineTo(pts[i][0], pts[i][1] + H * (0.12 + hsh(pts[i][0] + 1) * 0.1));
      c.closePath();
      c.fillStyle = "#140805";
      c.fill();
      c.save();
      c.scale(1, 0.7);
      fillTexture(c, "lava", u * 0.8);
      c.restore();
      c.save();
      c.globalCompositeOperation = "lighter";
      for (const [x, y] of pts) {
        const g = c.createRadialGradient(x, y, 0, x, y, u * 0.6);
        g.addColorStop(0, "rgba(255,110,30,0.25)");
        g.addColorStop(1, "rgba(255,80,20,0)");
        c.fillStyle = g;
        disc(c, x, y, u * 0.6);
        c.fill();
      }
      c.restore();
    },
  },

  // ---- water and lava
  {
    id: "pond",
    name: "Pond",
    category: "water",
    w: 3,
    h: 3,
    lift: 0,
    tags: "water lake pool fish",
    draw: (c, W, H) => {
      pool(c, W * 0.47, H * 0.47, 401);
      const u = U(W, H);
      for (let i = 0; i < 3; i++) {
        c.fillStyle = "#3f7a34";
        disc(c, W * (0.1 + i * 0.08), -H * (0.15 - i * 0.07), u * 0.05);
        c.fill();
      }
    },
  },
  {
    id: "lake",
    name: "Lake",
    category: "water",
    w: 6,
    h: 5,
    lift: 0,
    tags: "water big pool loch",
    draw: (c, W, H) => pool(c, W * 0.48, H * 0.47, 411),
  },
  {
    id: "lava_pool",
    name: "Lava pool",
    category: "water",
    w: 3,
    h: 3,
    lift: 0,
    tags: "lava magma fire volcano danger",
    draw: (c, W, H) => {
      const u = U(W, H);
      const g = c.createRadialGradient(0, 0, u * 0.3, 0, 0, u * 0.55);
      g.addColorStop(0, "rgba(255,110,30,0.4)");
      g.addColorStop(1, "rgba(255,80,20,0)");
      c.fillStyle = g;
      disc(c, 0, 0, u * 0.55);
      c.fill();
      pool(c, W * 0.44, H * 0.44, 421, "lava");
    },
  },
  {
    id: "hot_spring",
    name: "Hot spring",
    category: "water",
    w: 2,
    h: 2,
    lift: 0,
    tags: "water steam bath spring",
    draw: (c, W, H) => pool(c, W * 0.46, H * 0.46, 431, "hot"),
  },
  {
    id: "swamp_pool",
    name: "Bog",
    category: "water",
    w: 3,
    h: 2,
    lift: 0,
    tags: "swamp marsh mire water hag",
    draw: (c, W, H) => {
      pool(c, W * 0.47, H * 0.46, 441, "swamp");
      const u = U(W, H);
      for (let i = 0; i < 6; i++)
        tuft(c, (hsh(i * 4) - 0.5) * W * 0.8, (hsh(i * 6) - 0.5) * H * 0.7, u * 0.1, i, "#6a7a3a");
    },
  },
  {
    id: "stream",
    name: "Stream",
    category: "water",
    w: 4,
    h: 1,
    lift: 0,
    tags: "river brook creek water",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.beginPath();
      const band = (k: number) => {
        c.beginPath();
        c.moveTo(-W / 2, -H * k);
        c.bezierCurveTo(-W * 0.2, -H * (k + 0.12), W * 0.2, -H * (k - 0.2), W / 2, -H * k);
        c.lineTo(W / 2, H * k);
        c.bezierCurveTo(W * 0.2, H * (k - 0.2), -W * 0.2, H * (k + 0.12), -W / 2, H * k);
        c.closePath();
      };
      band(0.46);
      c.fillStyle = "#4a3a26";
      c.fill();
      band(0.38);
      fillTexture(c, "shallow", u * 0.9);
    },
  },
  {
    id: "stone_well",
    name: "Covered well",
    category: "camp",
    w: 2,
    h: 2,
    solid: true,
    tags: "well water village square bucket",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.3;
      c.fillStyle = "#2a2622";
      disc(c, 0, 0, r * 1.08);
      c.fill();
      disc(c, 0, 0, r);
      fillTexture(c, "cobble", r * 1.2);
      c.fillStyle = "#08131c";
      disc(c, 0, 0, r * 0.62);
      c.fill();
      roof(c, -W * 0.46, -H * 0.1, W * 0.92, H * 0.2, "#6e4c2e", "wood", 451);
      ball(c, W * 0.2, H * 0.32, r * 0.18, "#7a5432");
    },
  },

  // ---- village and camp dressing
  {
    id: "cart",
    name: "Hand cart",
    category: "camp",
    w: 1,
    h: 2,
    tags: "cart wheelbarrow market wagon",
    draw: (c, W, H) => {
      const u = U(W, H);
      planksBox(c, -W * 0.36, -H * 0.3, W * 0.72, H * 0.55, "#7b5332", true);
      for (const s of [-1, 1]) {
        c.fillStyle = "#2a1c10";
        c.fillRect(s * W * 0.42 - u * 0.05, -H * 0.05, u * 0.1, H * 0.25);
      }
      stroke(c, "#5e3f22", u * 0.06, [-W * 0.2, H * 0.25, -W * 0.25, H * 0.48]);
      stroke(c, "#5e3f22", u * 0.06, [W * 0.2, H * 0.25, W * 0.25, H * 0.48]);
      for (let i = 0; i < 3; i++)
        ball(c, (i - 1) * W * 0.18, -H * 0.05, u * 0.12, ["#c33f2a", "#d8a83a", "#6a8a3a"][i]);
    },
  },
  {
    id: "lamp_post",
    name: "Street lamp",
    category: "camp",
    w: 1,
    h: 1,
    tags: "light lantern street town night",
    draw: (c, W, H) => {
      const u = U(W, H);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, u * 0.5);
      g.addColorStop(0, "rgba(255,220,140,0.5)");
      g.addColorStop(1, "rgba(255,200,100,0)");
      c.fillStyle = g;
      disc(c, 0, 0, u * 0.5);
      c.fill();
      ball(c, 0, 0, u * 0.14, "#2b2b2f");
      c.fillStyle = "#fff0b8";
      disc(c, 0, 0, u * 0.07);
      c.fill();
    },
  },
  {
    id: "gallows",
    name: "Gallows",
    category: "camp",
    w: 2,
    h: 2,
    solid: true,
    tags: "execution hanging square grim town",
    draw: (c, W, H) => {
      const u = U(W, H);
      planksBox(c, -W * 0.45, -H * 0.45, W * 0.9, H * 0.9, "#5e4026");
      c.fillStyle = "#120c08";
      c.fillRect(-u * 0.12, -u * 0.12, u * 0.24, u * 0.24);
      stroke(c, "#3a2414", u * 0.08, [-W * 0.4, -H * 0.3, W * 0.3, -H * 0.3]);
      c.strokeStyle = "#b8a06a";
      c.lineWidth = Math.max(0.6, u * 0.02);
      disc(c, 0, -H * 0.15, u * 0.05);
      c.stroke();
    },
  },
  {
    id: "stocks",
    name: "Stocks",
    category: "camp",
    w: 2,
    h: 1,
    tags: "punishment square town pillory",
    draw: (c, W, H) => {
      const u = U(W, H);
      planksBox(c, -W * 0.4, -H * 0.15, W * 0.8, H * 0.3, "#6b4a2b");
      for (const x of [-W * 0.2, 0, W * 0.2]) {
        c.fillStyle = "#1a120c";
        disc(c, x, 0, u * 0.07);
        c.fill();
      }
    },
  },
  {
    id: "cauldron",
    name: "Cauldron",
    category: "dungeon",
    w: 1,
    h: 1,
    tags: "witch potion brew hag cooking",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.38;
      c.fillStyle = "#3a2a1c";
      disc(c, 0, 0, r * 1.2);
      c.fill();
      fire(c, r * 0.2, r * 0.9, r * 0.25);
      ball(c, 0, 0, r, "#26262a", 0.25, -0.5);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.75);
      g.addColorStop(0, "#b6ff7a");
      g.addColorStop(1, "#2e7a3a");
      c.fillStyle = g;
      disc(c, 0, 0, r * 0.72);
      c.fill();
      for (let i = 0; i < 4; i++) {
        c.strokeStyle = "rgba(230,255,200,0.7)";
        c.lineWidth = Math.max(0.5, r * 0.05);
        disc(c, (hsh(i) - 0.5) * r * 0.8, (hsh(i * 3) - 0.5) * r * 0.8, r * 0.1);
        c.stroke();
      }
    },
  },
  {
    id: "pavilion",
    name: "Pavilion tent",
    category: "camp",
    w: 3,
    h: 3,
    tags: "tent fair tournament army command",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.46;
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU;
        const a1 = ((i + 1) / n) * TAU;
        const lit = Math.cos((a0 + a1) / 2 + Math.PI * 0.75);
        c.fillStyle = tone(i % 2 ? "#b8382f" : "#e9e1d0", lit * 0.2 - 0.05);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
        c.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
        c.closePath();
        c.fill();
      }
      ball(c, 0, 0, r * 0.08, "#d8a83a");
    },
  },
  {
    id: "banner",
    name: "Banner pole",
    category: "camp",
    w: 1,
    h: 1,
    tags: "flag standard army camp",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.fillStyle = "#8a1f24";
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(u * 0.2, -u * 0.12, u * 0.42, -u * 0.05);
      c.lineTo(u * 0.36, u * 0.1);
      c.quadraticCurveTo(u * 0.18, u * 0.15, 0, u * 0.12);
      c.closePath();
      c.fill();
      c.fillStyle = "#e6c66a";
      disc(c, u * 0.2, u * 0.03, u * 0.04);
      c.fill();
      ball(c, 0, 0, u * 0.08, "#5e3f22");
    },
  },
  {
    id: "weapon_rack",
    name: "Weapon rack",
    category: "furniture",
    w: 2,
    h: 1,
    tags: "armory swords spears guard barracks",
    draw: (c, W, H) => {
      const u = U(W, H);
      planksBox(c, -W * 0.45, -H * 0.12, W * 0.9, H * 0.24, "#5e3f22");
      for (let i = 0; i < 5; i++) {
        const x = -W * 0.36 + i * W * 0.18;
        stroke(c, "#c9cfd4", u * 0.05, [x, -H * 0.35, x, H * 0.3]);
        stroke(c, "#6b4a22", u * 0.08, [x - u * 0.06, H * 0.18, x + u * 0.06, H * 0.18]);
      }
    },
  },
  {
    id: "trough",
    name: "Water trough",
    category: "camp",
    w: 2,
    h: 1,
    tags: "horses water farm stable",
    draw: (c, W, H) => {
      planksBox(c, -W * 0.45, -H * 0.3, W * 0.9, H * 0.6, "#6b4a2b");
      c.beginPath();
      c.rect(-W * 0.4, -H * 0.2, W * 0.8, H * 0.4);
      fillTexture(c, "water", U(W, H) * 0.6);
    },
  },
  {
    id: "crates_stack",
    name: "Stack of crates",
    category: "camp",
    w: 2,
    h: 2,
    solid: true,
    tags: "boxes cargo warehouse dock cover",
    draw: (c, W, H) => {
      const u = U(W, H);
      const s = u * 0.42;
      for (const [x, y] of [
        [-s * 0.55, -s * 0.5],
        [s * 0.5, -s * 0.45],
        [-s * 0.45, s * 0.55],
      ]) {
        planksBox(c, x - s / 2, y - s / 2, s, s, "#8a6239");
        stroke(c, "#4a2f1a", s * 0.08, [x - s / 2, y - s / 2, x + s / 2, y + s / 2]);
      }
      barrelTop(c, s * 0.55, s * 0.55, s * 0.4);
    },
  },

  // ---- dungeon
  {
    id: "trapdoor",
    name: "Trapdoor",
    category: "dungeon",
    w: 1,
    h: 1,
    lift: 0,
    tags: "hatch secret cellar trap door",
    draw: (c, W, H) => {
      const u = U(W, H);
      planksBox(c, -u * 0.38, -u * 0.38, u * 0.76, u * 0.76, "#5e4026");
      stroke(c, "#2b2b2f", u * 0.06, [-u * 0.38, -u * 0.2, u * 0.38, -u * 0.2]);
      stroke(c, "#2b2b2f", u * 0.06, [-u * 0.38, u * 0.2, u * 0.38, u * 0.2]);
      c.strokeStyle = "#8a8f99";
      c.lineWidth = Math.max(0.5, u * 0.03);
      disc(c, u * 0.22, 0, u * 0.06);
      c.stroke();
    },
  },
  {
    id: "pressure_plate",
    name: "Pressure plate",
    category: "dungeon",
    w: 1,
    h: 1,
    lift: 0,
    tags: "trap floor switch hidden",
    draw: (c, W, H) => {
      const u = U(W, H);
      stoneBox(c, -u * 0.32, -u * 0.32, u * 0.64, u * 0.64, u, "stone");
      c.strokeStyle = "rgba(0,0,0,0.6)";
      c.lineWidth = Math.max(0.5, u * 0.025);
      c.strokeRect(-u * 0.32, -u * 0.32, u * 0.64, u * 0.64);
    },
  },
  {
    id: "portal",
    name: "Magic portal",
    category: "dungeon",
    w: 2,
    h: 2,
    lift: 1,
    tags: "gate teleport magic arcane rift",
    draw: (c, W, H) => {
      const r = U(W, H) * 0.44;
      c.fillStyle = "#26222a";
      disc(c, 0, 0, r);
      c.fill();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        c.save();
        c.translate(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
        c.rotate(a);
        stoneBox(c, -r * 0.1, -r * 0.13, r * 0.2, r * 0.26, r * 0.4);
        c.restore();
      }
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.75);
      g.addColorStop(0, "#f3e8ff");
      g.addColorStop(0.35, "#a46bff");
      g.addColorStop(0.8, "#3a1a7a");
      g.addColorStop(1, "#140a2a");
      c.fillStyle = g;
      disc(c, 0, 0, r * 0.74);
      c.fill();
      c.strokeStyle = "rgba(230,210,255,0.6)";
      c.lineWidth = Math.max(0.6, r * 0.03);
      c.beginPath();
      for (let t = 0; t < 30; t++) {
        const a = t * 0.6;
        const d = (t / 30) * r * 0.7;
        if (t) c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        else c.moveTo(0, 0);
      }
      c.stroke();
    },
  },
  {
    id: "obelisk",
    name: "Obelisk",
    category: "dungeon",
    w: 1,
    h: 1,
    solid: true,
    lift: 3,
    tags: "monolith standing stone runes ancient",
    draw: (c, W, H) => {
      const u = U(W, H);
      const s = u * 0.34;
      c.fillStyle = "#2e2a30";
      c.fillRect(-s, -s, s * 2, s * 2);
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 - Math.PI * 0.75;
        c.fillStyle = tone("#5a5462", k === 0 || k === 3 ? 0.25 : -0.3);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a) * s * 1.41, Math.sin(a) * s * 1.41);
        c.lineTo(Math.cos(a + Math.PI / 2) * s * 1.41, Math.sin(a + Math.PI / 2) * s * 1.41);
        c.closePath();
        c.fill();
      }
      c.fillStyle = "#8ae0ff";
      for (let i = 0; i < 4; i++)
        c.fillRect(-s * 0.6 + i * s * 0.35, -s * 0.85, s * 0.12, s * 0.12);
    },
  },
  {
    id: "candles",
    name: "Candles",
    category: "dungeon",
    w: 1,
    h: 1,
    lift: 1,
    tags: "light ritual altar shrine cult",
    draw: (c, W, H) => {
      const u = U(W, H);
      for (let i = 0; i < 5; i++)
        candle(c, (hsh(i * 3) - 0.5) * u * 0.6, (hsh(i * 7) - 0.5) * u * 0.6, u * 0.08);
    },
  },
  {
    id: "blood",
    name: "Blood stain",
    category: "dungeon",
    w: 1,
    h: 1,
    lift: 0,
    tags: "gore murder crime scene wound",
    draw: (c, W, H) => {
      const u = U(W, H);
      c.fillStyle = "rgba(110,10,14,0.85)";
      blob(c, 0, 0, u * 0.3, u * 0.24, 501, 0.5, 14);
      c.fill();
      for (let i = 0; i < 6; i++) {
        disc(
          c,
          (hsh(i * 3) - 0.5) * u * 0.8,
          (hsh(i * 5) - 0.5) * u * 0.8,
          u * (0.02 + hsh(i) * 0.04),
        );
        c.fill();
      }
      c.fillStyle = "rgba(255,120,120,0.2)";
      blob(c, -u * 0.06, -u * 0.05, u * 0.12, u * 0.08, 502, 0.4);
      c.fill();
    },
  },
  {
    id: "coffin_open",
    name: "Open coffin",
    category: "dungeon",
    w: 1,
    h: 2,
    tags: "vampire crypt grave undead tomb",
    draw: (c, W, H) => {
      const u = U(W, H);
      const shape = () => {
        c.beginPath();
        c.moveTo(-W * 0.18, -H * 0.46);
        c.lineTo(W * 0.18, -H * 0.46);
        c.lineTo(W * 0.4, -H * 0.2);
        c.lineTo(W * 0.24, H * 0.46);
        c.lineTo(-W * 0.24, H * 0.46);
        c.lineTo(-W * 0.4, -H * 0.2);
        c.closePath();
      };
      shape();
      c.fillStyle = "#2a1a12";
      c.fill();
      c.save();
      c.scale(0.82, 0.88);
      shape();
      c.fillStyle = "#7a1a24";
      c.fill();
      c.restore();
      stroke(c, "#d8c49a", u * 0.04, [0, -H * 0.3, 0, -H * 0.1]);
    },
  },
  {
    id: "graveyard",
    name: "Graves",
    category: "dungeon",
    w: 3,
    h: 2,
    lift: 1,
    tags: "cemetery tombstones graveyard undead church",
    draw: (c, W, H) => {
      const u = U(W, H);
      for (let i = 0; i < 6; i++) {
        const x = -W * 0.36 + (i % 3) * W * 0.36;
        const y = -H * 0.22 + Math.floor(i / 3) * H * 0.48;
        c.fillStyle = "rgba(92,70,46,0.55)";
        rrect(c, x - u * 0.12, y, u * 0.24, u * 0.44, u * 0.1);
        c.fill();
        gravestone(c, x, y, u * 0.42, i * 5);
      }
    },
  },
  {
    id: "wall_torch",
    name: "Torch",
    category: "dungeon",
    w: 1,
    h: 1,
    lift: 1,
    tags: "light fire sconce dungeon corridor",
    draw: (c, W, H) => torchLight(c, 0, 0, U(W, H) * 0.45),
  },

  // ---- monsters
  monster("m_goblin", "Goblin", 1, "small raider humanoid", FOE, (c, r) =>
    humanoid(c, r * 0.8, { skin: "#6f9a3a", cloth: "#5a4228", ears: true, weapon: "sword" }),
  ),
  monster("m_orc", "Orc", 1, "raider brute humanoid", FOE, (c, r) =>
    humanoid(c, r, { skin: "#5d7a46", cloth: "#4a3a2a", wide: 1.2, weapon: "axe" }),
  ),
  monster("m_bandit", "Bandit", 1, "thief rogue outlaw human", FOE, (c, r) =>
    humanoid(c, r, { skin: "#c99a74", cloth: "#5a3a2a", hood: "#3b2f25", weapon: "sword" }),
  ),
  monster("m_cultist", "Cultist", 1, "cult priest robed dark", FOE, (c, r) =>
    humanoid(c, r, {
      skin: "#c99a74",
      cloth: "#6e1820",
      hood: "#5a141b",
      cape: "#3a0c10",
      weapon: "staff",
    }),
  ),
  monster("m_skeleton", "Skeleton", 1, "undead bones crypt", UNDEAD, (c, r) => {
    humanoid(c, r, { skin: "#e6dcc4", cloth: "#cfc4aa", weapon: "sword" });
    for (let i = 0; i < 4; i++)
      stroke(c, "rgba(40,30,20,0.6)", r * 0.03, [
        -r * 0.3,
        r * (0.02 + i * 0.08),
        r * 0.3,
        r * (0.02 + i * 0.08),
      ]);
    c.fillStyle = "#1a1410";
    disc(c, -r * 0.08, -r * 0.14, r * 0.05);
    c.fill();
    disc(c, r * 0.08, -r * 0.14, r * 0.05);
    c.fill();
  }),
  monster("m_zombie", "Zombie", 1, "undead rotting corpse", UNDEAD, (c, r) =>
    humanoid(c, r, { skin: "#8a9a6a", cloth: "#4a4a3a", weapon: "claws" }),
  ),
  monster("m_ghost", "Ghost", 1, "spirit undead haunt spectre", UNDEAD, (c, r) => {
    const g = c.createRadialGradient(0, -r * 0.1, 0, 0, 0, r);
    g.addColorStop(0, "rgba(230,250,255,0.95)");
    g.addColorStop(0.6, "rgba(170,210,240,0.55)");
    g.addColorStop(1, "rgba(120,170,220,0)");
    c.fillStyle = g;
    blob(c, 0, r * 0.05, r * 0.75, r * 0.85, 601, 0.35);
    c.fill();
    c.fillStyle = "#1a2a3a";
    disc(c, -r * 0.14, -r * 0.15, r * 0.08);
    c.fill();
    disc(c, r * 0.14, -r * 0.15, r * 0.08);
    c.fill();
  }),
  monster("m_vampire", "Vampire", 1, "undead noble blood count gothic", UNDEAD, (c, r) =>
    humanoid(c, r, {
      skin: "#e3d8d0",
      cloth: "#1c1820",
      cape: "#141016",
      weapon: "claws",
      head: 0.95,
    }),
  ),
  monster("m_werewolf", "Werewolf", 1, "lycanthrope wolf beast cursed moon", BEAST, (c, r) =>
    humanoid(c, r, { skin: "#6a5038", cloth: "#5a4430", wide: 1.15, ears: true, weapon: "claws" }),
  ),
  monster(
    "m_living_scarecrow",
    "Living scarecrow",
    1,
    "construct straw harvest horror",
    FOE,
    (c, r) =>
      humanoid(c, r, { skin: "#c8a860", cloth: "#5a4a32", hat: "#3b2f22", weapon: "claws" }),
  ),
  monster("m_wolf", "Wolf", 1, "beast animal pack hound dire", BEAST, (c, r) =>
    beast(c, r, "#6e6a64", { snout: true, ears: true }),
  ),
  monster("m_bear", "Bear", 2, "beast animal grizzly", BEAST, (c, r) =>
    beast(c, r, "#5a3f28", { head: 1.25, tail: 0.4, ears: true }),
  ),
  monster("m_rat", "Giant rat", 1, "vermin sewer swarm", BEAST, (c, r) =>
    beast(c, r * 0.8, "#6a5a50", { long: 1.1, tail: 0.6, snout: true }),
  ),
  monster("m_spider", "Giant spider", 2, "web cave forest venom", BEAST, (c, r) => {
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const a = -0.9 + k * 0.6;
        stroke(c, "#1d1a18", r * 0.07, [
          s * r * 0.12,
          -r * 0.1,
          s * r * 0.55,
          -r * 0.1 + Math.sin(a) * r * 0.5,
          s * r * 0.85,
          Math.sin(a) * r * 0.85,
        ]);
      }
    ball(c, 0, r * 0.3, r * 0.38, "#2a2420", 0.3, -0.5);
    c.fillStyle = "#a3262a";
    c.beginPath();
    c.moveTo(0, r * 0.15);
    c.lineTo(r * 0.08, r * 0.3);
    c.lineTo(0, r * 0.45);
    c.lineTo(-r * 0.08, r * 0.3);
    c.closePath();
    c.fill();
    ball(c, 0, -r * 0.2, r * 0.2, "#3a322c", 0.3, -0.5);
    c.fillStyle = "#ff3a3a";
    for (let i = 0; i < 4; i++) {
      disc(c, (i - 1.5) * r * 0.06, -r * 0.32, r * 0.03);
      c.fill();
    }
  }),
  monster("m_ooze", "Ooze", 2, "slime jelly cube acid", BEAST, (c, r) => {
    const g = c.createRadialGradient(-r * 0.2, -r * 0.2, 0, 0, 0, r * 0.9);
    g.addColorStop(0, "rgba(220,255,170,0.95)");
    g.addColorStop(0.5, "rgba(110,200,70,0.8)");
    g.addColorStop(1, "rgba(40,110,30,0.6)");
    c.fillStyle = g;
    blob(c, 0, 0, r * 0.85, r * 0.8, 701, 0.35, 14);
    c.fill();
    for (let i = 0; i < 4; i++) {
      c.fillStyle = "rgba(240,240,220,0.7)";
      disc(c, (hsh(i * 3) - 0.5) * r, (hsh(i * 5) - 0.5) * r, r * 0.06);
      c.fill();
    }
  }),
  monster("m_bats", "Bat swarm", 1, "bats cave swarm night", BEAST, (c, r) => {
    for (let i = 0; i < 5; i++) {
      c.save();
      c.translate((hsh(i * 3) - 0.5) * r * 1.1, (hsh(i * 5) - 0.5) * r * 1.1);
      c.rotate(hsh(i) * TAU);
      wing(c, 1, r * 0.3, r * 0.22, "#2a2228");
      wing(c, -1, r * 0.3, r * 0.22, "#2a2228");
      ball(c, 0, 0, r * 0.07, "#3a2e30");
      c.restore();
    }
  }),
  monster("m_ogre", "Ogre", 2, "giant brute big", FOE, (c, r) =>
    humanoid(c, r, { skin: "#b08a5a", cloth: "#6a4a2a", wide: 1.3, weapon: "club", head: 0.9 }),
  ),
  monster("m_troll", "Troll", 2, "giant regenerate swamp", FOE, (c, r) =>
    humanoid(c, r, { skin: "#4f7a6a", cloth: "#3a4a3a", wide: 1.25, weapon: "claws", ears: true }),
  ),
  monster("m_golem", "Stone golem", 2, "construct guardian statue", FOE, (c, r) => {
    humanoid(c, r, { skin: "#8a847a", cloth: "#77716a", wide: 1.3, head: 0.85 });
    for (let i = 0; i < 6; i++)
      stroke(c, "rgba(30,25,20,0.5)", r * 0.03, [
        (hsh(i) - 0.5) * r,
        (hsh(i * 3) - 0.5) * r * 0.5,
        (hsh(i * 7) - 0.5) * r,
        (hsh(i * 9) - 0.5) * r * 0.5,
      ]);
    c.fillStyle = "#8ae0ff";
    disc(c, 0, -r * 0.08, r * 0.06);
    c.fill();
  }),
  monster("m_gargoyle", "Gargoyle", 1, "stone winged statue fiend", FOE, (c, r) => {
    wing(c, 1, r * 0.8, r * 0.55, "#5a5660");
    wing(c, -1, r * 0.8, r * 0.55, "#5a5660");
    humanoid(c, r * 0.75, { skin: "#77727c", cloth: "#6a6670", horns: true, weapon: "claws" });
  }),
  monster("m_serpent", "Giant snake", 2, "snake serpent naga swamp", BEAST, (c, r) => {
    c.lineCap = "round";
    c.strokeStyle = "#3f6a2a";
    c.lineWidth = r * 0.24;
    c.beginPath();
    for (let t = 0; t <= 40; t++) {
      const a = t * 0.32;
      const d = r * (0.72 - t * 0.015);
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d;
      if (t) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.stroke();
    c.strokeStyle = "rgba(200,220,120,0.5)";
    c.lineWidth = r * 0.06;
    c.stroke();
    ball(c, r * 0.72, 0, r * 0.17, "#4f7a32");
    c.fillStyle = "#ffd23a";
    disc(c, r * 0.78, -r * 0.07, r * 0.03);
    c.fill();
    disc(c, r * 0.78, r * 0.07, r * 0.03);
    c.fill();
  }),
  monster("m_dragon", "Dragon", 4, "dragon wyrm huge boss fire", "#c9a24a", (c, r) => {
    const body = "#9a2a22";
    wing(c, 1, r * 0.95, r * 0.7, "#6a1c18");
    wing(c, -1, r * 0.95, r * 0.7, "#6a1c18");
    // Tail.
    c.strokeStyle = body;
    c.lineCap = "round";
    c.lineWidth = r * 0.14;
    c.beginPath();
    c.moveTo(0, r * 0.25);
    c.bezierCurveTo(r * 0.1, r * 0.6, -r * 0.35, r * 0.6, -r * 0.2, r * 0.9);
    c.stroke();
    c.lineWidth = r * 0.06;
    c.stroke();
    c.save();
    c.scale(0.6, 1);
    ball(c, 0, 0.05 * r, r * 0.38, body, 0.3, -0.5);
    c.restore();
    for (let i = 0; i < 6; i++) {
      c.fillStyle = "#e3b04a";
      c.beginPath();
      const y = -r * 0.2 + i * r * 0.09;
      c.moveTo(0, y - r * 0.04);
      c.lineTo(r * 0.03, y + r * 0.02);
      c.lineTo(-r * 0.03, y + r * 0.02);
      c.closePath();
      c.fill();
    }
    // Neck and head.
    stroke(c, body, r * 0.14, [0, -r * 0.25, r * 0.05, -r * 0.45, 0, -r * 0.6]);
    ball(c, 0, -r * 0.66, r * 0.13, body, 0.35, -0.45);
    for (const s of [-1, 1])
      stroke(c, "#e8dcc0", r * 0.03, [s * r * 0.06, -r * 0.7, s * r * 0.14, -r * 0.82]);
    c.fillStyle = "#ffd23a";
    disc(c, -r * 0.05, -r * 0.7, r * 0.025);
    c.fill();
    disc(c, r * 0.05, -r * 0.7, r * 0.025);
    c.fill();
    fire(c, 0, -r * 0.88, r * 0.08);
  }),
];

// ---------------------------------------------------------------- new paintings for older objects

/** Same ids as before, so maps saved with them pick up the new look. */
export const REPAINTED: Record<string, ObjectDef["draw"]> = {
  house: (c, W, H) => building(c, W, H, "#9a3a28", "tile", { seed: 2 }),
  cottage: (c, W, H) => building(c, W, H, "#c7a35a", "thatch", { seed: 3 }),
  tavern: (c, W, H) => {
    const u = U(W, H);
    building(c, W, H, "#6a4a78", "tile", { seed: 5 });
    c.fillStyle = "#4a2f1a";
    c.fillRect(-u * 0.2, H / 2 - u * 0.14, u * 0.4, u * 0.16);
    c.fillStyle = "#e0b04a";
    disc(c, 0, H / 2 - u * 0.06, u * 0.05);
    c.fill();
  },
  barn: (c, W, H) => building(c, W, H, "#8e2c22", "wood", { chimney: false, seed: 6 }),
  tent: (c, W, H) => {
    const u = U(W, H);
    roof(c, -W * 0.42, -H * 0.45, W * 0.84, H * 0.9, "#cbbd98", "thatch", 8);
    c.fillStyle = "rgba(60,40,20,0.65)";
    c.beginPath();
    c.moveTo(-u * 0.1, H * 0.45);
    c.lineTo(0, H * 0.18);
    c.lineTo(u * 0.1, H * 0.45);
    c.closePath();
    c.fill();
  },
  well: (c, W, H) => {
    const r = U(W, H) * 0.42;
    c.fillStyle = "#24201c";
    disc(c, 0, 0, r);
    c.fill();
    disc(c, 0, 0, r * 0.95);
    fillTexture(c, "cobble", r * 1.4);
    c.fillStyle = "#06101a";
    disc(c, 0, 0, r * 0.58);
    c.fill();
    const g = c.createRadialGradient(-r * 0.2, -r * 0.2, 0, 0, 0, r * 0.58);
    g.addColorStop(0, "rgba(90,140,180,0.5)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    disc(c, 0, 0, r * 0.58);
    c.fill();
    stroke(c, "#5e3f22", r * 0.16, [-r * 1.05, 0, r * 1.05, 0]);
    ball(c, r * 0.3, 0, r * 0.14, "#7a5432");
  },
  oak: (c, W, H) => crownHQ(c, 0, 0, U(W, H) * 0.48, 7, "#1f4a24", "#7fb258", 11),
  tree: (c, W, H) => crownHQ(c, 0, 0, U(W, H) * 0.46, 13, "#26502a", "#8bbd5e", 8),
  pine: (c, W, H) => pineHQ(c, 0, 0, U(W, H) * 0.47, 5),
  autumn_tree: (c, W, H) => crownHQ(c, 0, 0, U(W, H) * 0.46, 19, "#7a2a10", "#f2a43a", 9),
  bush: (c, W, H) => crownHQ(c, 0, 0, U(W, H) * 0.42, 23, "#2a4a20", "#6fa24a", 7),
  rock: (c, W, H) => rockHQ(c, 0, 0, U(W, H) * 0.4, 29),
  boulder: (c, W, H) => rockHQ(c, 0, 0, U(W, H) * 0.46, 31),
  statue: (c, W, H) => {
    const u = U(W, H);
    stoneBox(c, -u * 0.42, -u * 0.42, u * 0.84, u * 0.84, u * 0.8, "marble");
    humanoid(c, u * 0.36, { skin: "#c9c4b8", cloth: "#b5b0a4", weapon: "sword" });
  },
  campfire: (c, W, H) => {
    const r = U(W, H) * 0.4;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      rockHQ(c, Math.cos(a) * r, Math.sin(a) * r, r * 0.2, i * 3, "#6d675f", false);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.3;
      stroke(c, "#4a2f1a", r * 0.16, [
        Math.cos(a) * r * 0.6,
        Math.sin(a) * r * 0.6,
        -Math.cos(a) * r * 0.2,
        -Math.sin(a) * r * 0.2,
      ]);
    }
    fire(c, 0, 0, r * 0.42);
  },
  haystack: (c, W, H) => {
    const u = U(W, H);
    roof(c, -W * 0.45, -H * 0.42, W * 0.9, H * 0.84, "#d8b85a", "thatch", 41);
    void u;
  },
  barrel: (c, W, H) => barrelTop(c, 0, 0, U(W, H) * 0.4),
};
