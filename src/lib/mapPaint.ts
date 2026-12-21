/**
 * Detailed drawing pieces for Map Builder objects: tiled and thatched roofs,
 * leafy tree crowns, faceted rocks, stone walls and towers, water and lava
 * pools, and small painted figures for monsters. Seen from above, light from
 * the top left. Every piece draws around (0,0) or inside the box it's given.
 * Pure canvas calls, no Supabase.
 */
import { fillTexture } from "./mapArt";

export const TAU = Math.PI * 2;

export function hsh(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------- colours

function parse(c: string): [number, number, number] {
  if (c.startsWith("rgb")) {
    const n = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
    return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0];
  }
  const v = parseInt(c.replace("#", "").slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Lighter (amt > 0) or darker (amt < 0) version of a #rrggbb colour. */
export function tone(c: string, amt: number, alpha = 1): string {
  const [r, g, b] = parse(c);
  const f = (v: number) =>
    Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))
      .toString()
      .padStart(1, "0");
  return alpha >= 1 ? `rgb(${f(r)},${f(g)},${f(b)})` : `rgba(${f(r)},${f(g)},${f(b)},${alpha})`;
}

export function blendHex(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`;
}

// ---------------------------------------------------------------- basics

export function rrect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

export function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
}

export function stroke(ctx: CanvasRenderingContext2D, color: string, width: number, pts: number[]) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.5, width);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}

/** A ball lit from the top left: a radial gradient from light to dark. */
export function ball(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  base: string,
  light = 0.35,
  dark = -0.45,
) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.05);
  g.addColorStop(0, tone(base, light));
  g.addColorStop(0.55, tone(base, 0));
  g.addColorStop(1, tone(base, dark));
  ctx.fillStyle = g;
  disc(ctx, x, y, r);
  ctx.fill();
}

/** A blob outline with a wobbly edge (for rocks, pools, bushes). */
export function blob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  wobble = 0.22,
  n = 12,
) {
  ctx.beginPath();
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const d = 1 - wobble / 2 + hsh(seed + i * 3.1) * wobble;
    pts.push([cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d]);
  }
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2;
    const my = (p[1] + q[1]) / 2;
    if (i === 0) ctx.moveTo((pts[n - 1][0] + p[0]) / 2, (pts[n - 1][1] + p[1]) / 2);
    ctx.quadraticCurveTo(p[0], p[1], mx, my);
  }
  ctx.closePath();
}

// ---------------------------------------------------------------- roofs

export type RoofStyle = "tile" | "thatch" | "slate" | "wood";

/**
 * A pitched roof seen from above in the box (x,y,w,h): two slopes meeting at
 * a ridge along the long side. Tiles, slates or shakes are laid row by row;
 * thatch is drawn as straw. The top slope catches the light.
 */
export function roof(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  style: RoofStyle = "tile",
  seed = 1,
) {
  const along = w >= h;
  const L = along ? w : h;
  const D = along ? h : w;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (!along) ctx.rotate(Math.PI / 2);
  const u = Math.min(L, D);
  // Eaves.
  ctx.fillStyle = tone(color, -0.55);
  rrect(ctx, -L / 2, -D / 2, L, D, u * 0.03);
  ctx.fill();
  const inset = u * 0.035;
  const half = D / 2 - inset;
  for (const side of [-1, 1] as const) {
    // side -1: the top slope (lit), +1: the bottom slope (in shade).
    ctx.save();
    ctx.beginPath();
    ctx.rect(-L / 2 + inset, side < 0 ? -half : 0, L - inset * 2, half);
    ctx.clip();
    const lit = side < 0;
    const g = ctx.createLinearGradient(0, side * half, 0, 0);
    g.addColorStop(0, tone(color, lit ? 0.12 : -0.28));
    g.addColorStop(1, tone(color, lit ? -0.05 : -0.42));
    ctx.fillStyle = g;
    ctx.fillRect(-L / 2, -half - 2, L, half * 2 + 4);
    if (style === "thatch") thatchRows(ctx, L, half, side, color, seed);
    else tileRows(ctx, L, half, side, color, style, seed, lit);
    ctx.restore();
  }
  // Ridge cap.
  const rw = Math.max(1.5, u * (style === "thatch" ? 0.09 : 0.06));
  ctx.fillStyle = tone(color, style === "thatch" ? -0.25 : -0.35);
  ctx.fillRect(-L / 2 + inset, -rw / 2, L - inset * 2, rw);
  ctx.fillStyle = tone(color, 0.25, 0.7);
  ctx.fillRect(-L / 2 + inset, -rw / 2, L - inset * 2, Math.max(1, rw * 0.3));
  // Gable ends: barge boards.
  ctx.fillStyle = tone(color, -0.6, 0.85);
  ctx.fillRect(-L / 2 + inset, -half, Math.max(1, u * 0.025), half * 2);
  ctx.fillRect(L / 2 - inset - Math.max(1, u * 0.025), -half, Math.max(1, u * 0.025), half * 2);
  ctx.restore();
}

function tileRows(
  ctx: CanvasRenderingContext2D,
  L: number,
  half: number,
  side: number,
  color: string,
  style: RoofStyle,
  seed: number,
  lit: boolean,
) {
  const rowH = Math.max(
    2.5,
    Math.min(half / 3, Math.min(L, half * 2) * (style === "slate" ? 0.07 : 0.09)),
  );
  const tileW = rowH * (style === "slate" ? 1.1 : style === "wood" ? 0.9 : 1.25);
  const rows = Math.ceil(half / rowH) + 1;
  for (let r = 0; r < rows; r++) {
    // Rows run from the ridge out to the eave.
    const y0 = side < 0 ? -r * rowH - rowH : r * rowH;
    const off = (r % 2) * tileW * 0.5;
    for (let x = -L / 2 - off; x < L / 2 + tileW; x += tileW) {
      const j = hsh(seed + r * 91.7 + x * 0.37);
      const amt = (j - 0.5) * (style === "wood" ? 0.3 : 0.2) + (lit ? 0.02 : -0.06);
      ctx.fillStyle = tone(color, amt);
      ctx.fillRect(x + 0.5, y0 + 0.5, tileW - 1, rowH - 1);
      // The lower edge of each tile throws a thin shadow onto the next row.
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      if (side < 0) ctx.fillRect(x, y0, tileW, Math.max(0.8, rowH * 0.18));
      else
        ctx.fillRect(x, y0 + rowH - Math.max(0.8, rowH * 0.18), tileW, Math.max(0.8, rowH * 0.18));
      if (style === "tile") {
        // Curved tiles: a soft highlight down the middle.
        ctx.fillStyle = `rgba(255,240,220,${lit ? 0.13 : 0.06})`;
        ctx.fillRect(x + tileW * 0.3, y0 + 1, tileW * 0.25, rowH - 2);
      }
      if (j > 0.93) {
        // A missing or mossy tile now and then.
        ctx.fillStyle = j > 0.97 ? "rgba(20,12,6,0.5)" : "rgba(90,120,50,0.45)";
        ctx.fillRect(x + 1, y0 + 1, tileW - 2, rowH - 2);
      }
    }
  }
}

function thatchRows(
  ctx: CanvasRenderingContext2D,
  L: number,
  half: number,
  side: number,
  color: string,
  seed: number,
) {
  const rowH = Math.max(3, half / 4);
  const rows = Math.ceil(half / rowH) + 1;
  ctx.lineCap = "round";
  for (let r = rows - 1; r >= 0; r--) {
    const y0 = side < 0 ? -r * rowH - rowH : r * rowH;
    const edge = side < 0 ? y0 : y0 + rowH;
    // Wavy lower edge of the course.
    ctx.fillStyle = tone(color, -0.18 + hsh(seed + r) * 0.1);
    ctx.beginPath();
    ctx.moveTo(-L / 2, side < 0 ? y0 + rowH : y0);
    for (let x = -L / 2; x <= L / 2 + 4; x += rowH * 0.6)
      ctx.lineTo(x, edge + side * hsh(seed + r * 7 + x) * rowH * 0.25);
    ctx.lineTo(L / 2, side < 0 ? y0 + rowH : y0);
    ctx.closePath();
    ctx.fill();
    // Straws.
    const n = Math.ceil(L / Math.max(1, rowH * 0.18));
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i / n) * L + hsh(seed + i * 3 + r) * 2;
      const t = hsh(seed + i * 11 + r * 5);
      ctx.strokeStyle =
        t > 0.6 ? tone(color, 0.28) : t > 0.3 ? tone(color, 0.05) : tone(color, -0.35);
      ctx.lineWidth = Math.max(0.6, rowH * 0.07);
      ctx.beginPath();
      ctx.moveTo(x, side < 0 ? y0 + rowH * 0.95 : y0 + rowH * 0.05);
      ctx.lineTo(x + (t - 0.5) * rowH * 0.2, edge + side * t * rowH * 0.15);
      ctx.stroke();
    }
  }
}

/** A stone chimney with a sooty opening. */
export function chimneyHQ(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = "#3b2f27";
  ctx.fillRect(x - s / 2, y - s / 2, s, s);
  ctx.fillStyle = "#6a5a4c";
  ctx.fillRect(x - s / 2 + 1, y - s / 2 + 1, s - 2, s * 0.35);
  ctx.fillStyle = "#806c5b";
  ctx.fillRect(x - s / 2 + 1, y - s / 2 + 1, s * 0.4, s - 2);
  ctx.fillStyle = "#120c08";
  ctx.fillRect(x - s * 0.24, y - s * 0.24, s * 0.48, s * 0.48);
  const g = ctx.createRadialGradient(
    x + s * 0.4,
    y - s * 0.4,
    0,
    x + s * 0.4,
    y - s * 0.4,
    s * 1.4,
  );
  g.addColorStop(0, "rgba(200,200,200,0.22)");
  g.addColorStop(1, "rgba(200,200,200,0)");
  ctx.fillStyle = g;
  disc(ctx, x + s * 0.4, y - s * 0.4, s * 1.4);
  ctx.fill();
}

/** A building: roof in its box, optional chimney and a little door step on the bottom edge. */
export function building(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  color: string,
  style: RoofStyle = "tile",
  opts: { chimney?: boolean; door?: boolean; seed?: number; inset?: number } = {},
) {
  const u = Math.min(W, H);
  const i = u * (opts.inset ?? 0.05);
  // Walls peeking out under the eaves.
  ctx.fillStyle = "#cdbb9a";
  ctx.fillRect(-W / 2 + i, -H / 2 + i, W - i * 2, H - i * 2);
  roof(
    ctx,
    -W / 2 + i * 0.4,
    -H / 2 + i * 0.4,
    W - i * 0.8,
    H - i * 1.4,
    color,
    style,
    opts.seed ?? 1,
  );
  if (opts.door !== false) {
    ctx.fillStyle = "#4a2f1a";
    ctx.fillRect(-u * 0.09, H / 2 - i * 1.4, u * 0.18, i * 1.3);
    ctx.fillStyle = "#7c766d";
    ctx.fillRect(-u * 0.12, H / 2 - i * 0.2, u * 0.24, i * 0.25);
  }
  if (opts.chimney !== false) chimneyHQ(ctx, W * 0.22, W >= H ? -H * 0.2 : H * 0.25, u * 0.15);
}

// ---------------------------------------------------------------- stone

/** A stone block area with texture and a bevel (lit top-left, dark bottom-right). */
export function stoneBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  unit: number,
  material = "stone",
  tint?: string,
) {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  if (!fillTexture(ctx, material, unit)) {
    ctx.fillStyle = "#77706a";
    ctx.fill();
  }
  if (tint) {
    ctx.fillStyle = tint;
    ctx.fillRect(x, y, w, h);
  }
  const b = Math.max(1, Math.min(w, h) * 0.12);
  ctx.fillStyle = "rgba(255,245,225,0.2)";
  ctx.fillRect(x, y, w, b);
  ctx.fillRect(x, y, b * 0.8, h);
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.fillRect(x, y + h - b, w, b);
  ctx.fillRect(x + w - b * 0.8, y, b * 0.8, h);
}

/** A battlemented wall in the box: walkway with merlons on both sides. */
export function battlement(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  unit: number,
) {
  const along = w >= h;
  ctx.fillStyle = "#2c2824";
  ctx.fillRect(x, y, w, h);
  ctx.beginPath();
  ctx.rect(x + 1, y + 1, w - 2, h - 2);
  fillTexture(ctx, "stone", unit * 0.8);
  ctx.fillStyle = "rgba(30,26,22,0.25)";
  ctx.fillRect(x, y, w, h);
  const t = (along ? h : w) * 0.26;
  const m = Math.max(2, t * 1.1);
  for (let k = 0; ; k++) {
    const p = (along ? x : y) + k * m * 2 + m * 0.3;
    if (p > (along ? x + w : y + h) - m * 0.6) break;
    for (const far of [false, true]) {
      const bx = along ? p : far ? x + w - t : x;
      const by = along ? (far ? y + h - t : y) : p;
      const bw = along ? m : t;
      const bh = along ? t : m;
      stoneBox(ctx, bx, by, bw, bh, unit * 0.5, "stone");
    }
  }
}

/** A round tower: thick stone ring and a cone roof (or an open top with battlements). */
export function towerHQ(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  roofColor?: string,
  seed = 3,
) {
  ctx.fillStyle = "#23201c";
  disc(ctx, cx, cy, r);
  ctx.fill();
  disc(ctx, cx, cy, r * 0.97);
  fillTexture(ctx, "stone", r * 0.9);
  if (roofColor) {
    // Cone roof in rings of shingles.
    const rings = Math.max(3, Math.round(r / 5));
    for (let i = rings; i >= 1; i--) {
      const rr = (r * 0.92 * i) / rings;
      const n = Math.max(6, Math.round((TAU * rr) / Math.max(3, (r / rings) * 1.2)));
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * TAU + (i % 2) * (Math.PI / n);
        const a1 = a0 + TAU / n;
        const lit = Math.cos(a0 + Math.PI * 0.75);
        ctx.fillStyle = tone(roofColor, lit * 0.22 + (hsh(seed + i * 17 + k) - 0.5) * 0.12 - 0.05);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, rr, a0, a1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = Math.max(0.6, r * 0.025);
      disc(ctx, cx, cy, rr);
      ctx.stroke();
    }
    ball(ctx, cx, cy, r * 0.09, "#c9a24a");
    return;
  }
  // Open top: walkway and merlons.
  ctx.fillStyle = "#3b3631";
  disc(ctx, cx, cy, r * 0.7);
  ctx.fill();
  disc(ctx, cx, cy, r * 0.68);
  fillTexture(ctx, "stone", r * 0.6);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  disc(ctx, cx, cy, r * 0.68);
  ctx.fill();
  const n = Math.max(6, Math.round(r / 3));
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU;
    const mx = cx + Math.cos(a) * r * 0.84;
    const my = cy + Math.sin(a) * r * 0.84;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(a);
    stoneBox(ctx, -r * 0.1, -r * 0.13, r * 0.2, r * 0.26, r * 0.4);
    ctx.restore();
  }
  // Hatch.
  ctx.fillStyle = "#4a2f1a";
  ctx.fillRect(cx - r * 0.14, cy - r * 0.14, r * 0.28, r * 0.28);
  stroke(ctx, "rgba(0,0,0,0.5)", r * 0.02, [cx - r * 0.14, cy, cx + r * 0.14, cy]);
}

// ---------------------------------------------------------------- plants

/** A leafy crown: clusters of leaves, each lit from the top left, with a dark core. */
export function crownHQ(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  dark: string,
  light: string,
  lumps = 9,
) {
  // Trunk shadow core.
  ctx.fillStyle = tone(dark, -0.45);
  blob(ctx, cx, cy, r * 0.98, r * 0.98, seed, 0.25, 14);
  ctx.fill();
  const parts: [number, number, number][] = [];
  for (let k = 0; k < lumps; k++) {
    const a = (k / lumps) * TAU + hsh(seed + k) * 0.7;
    const d = r * (0.42 + hsh(seed + k * 3) * 0.16);
    parts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.4 + hsh(seed + k * 7) * 0.14)]);
  }
  parts.push([cx - r * 0.1, cy - r * 0.1, r * 0.5]);
  // Bottom-right lumps first so the lit ones sit on top.
  parts.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
  for (const [x, y, rr] of parts) {
    const g = ctx.createRadialGradient(x - rr * 0.35, y - rr * 0.4, rr * 0.1, x, y, rr);
    g.addColorStop(0, light);
    g.addColorStop(0.6, blendHex(light, dark, 0.55));
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    blob(ctx, x, y, rr, rr, seed + x, 0.3, 10);
    ctx.fill();
    // Leaves on the lump.
    const n = Math.max(6, Math.round(rr / 1.6));
    for (let i = 0; i < n; i++) {
      const a = hsh(seed + i * 5.3 + x) * TAU;
      const d = rr * Math.sqrt(hsh(seed + i * 2.7 + y)) * 0.85;
      const lx = x + Math.cos(a) * d;
      const ly = y + Math.sin(a) * d;
      const litness = 1 - (lx - x + rr + (ly - y + rr)) / (rr * 4);
      ctx.fillStyle = litness > 0.55 ? tone(light, 0.18, 0.7) : tone(dark, -0.2, 0.55);
      ctx.beginPath();
      ctx.ellipse(lx, ly, rr * 0.16, rr * 0.09, a, 0, TAU);
      ctx.fill();
    }
  }
}

/** A pine seen from above: rings of needle branches getting lighter toward the top. */
export function pineHQ(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed = 1) {
  const layers = [
    [1, "#173a22"],
    [0.78, "#1f4a2b"],
    [0.56, "#2a6036"],
    [0.34, "#3a7a44"],
    [0.16, "#52924f"],
  ] as const;
  for (const [f, col] of layers) {
    const rr = r * f;
    const n = 11;
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU + f * 2 + hsh(seed + i) * 0.1;
      const d = i % 2 ? rr * 0.62 : rr * (0.92 + hsh(seed + i * 3 + f) * 0.12);
      const px = cx + Math.cos(a) * d;
      const py = cy + Math.sin(a) * d;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // Needles.
    ctx.strokeStyle = tone(col, 0.25, 0.6);
    ctx.lineWidth = Math.max(0.5, r * 0.02);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + f * 2;
      ctx.moveTo(cx + Math.cos(a) * rr * 0.3, cy + Math.sin(a) * rr * 0.3);
      ctx.lineTo(cx + Math.cos(a) * rr * 0.85, cy + Math.sin(a) * rr * 0.85);
    }
    ctx.stroke();
  }
  // Light from the top left.
  const g = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, 0, cx, cy, r);
  g.addColorStop(0, "rgba(230,255,200,0.22)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  disc(ctx, cx, cy, r);
  ctx.fill();
}

/** Grass tufts: fans of blades. */
export function tuft(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  color = "#5f9142",
) {
  const n = 9;
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.2 + (hsh(seed + i) - 0.5) * 0.3;
    const l = r * (0.6 + hsh(seed + i * 3) * 0.5);
    ctx.strokeStyle = i % 3 === 0 ? tone(color, 0.3) : i % 3 === 1 ? color : tone(color, -0.3);
    ctx.lineWidth = Math.max(0.7, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.3);
    ctx.quadraticCurveTo(
      cx + Math.cos(a) * l * 0.5,
      cy + Math.sin(a) * l * 0.4,
      cx + Math.cos(a) * l,
      cy + Math.sin(a) * l * 0.8,
    );
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- rocks

/** A faceted rock lit from the top left, with cracks and a little moss. */
export function rockHQ(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  base = "#7a736b",
  moss = true,
) {
  const n = 9;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hsh(seed + i * 1.7) * 0.3;
    const d = r * (0.72 + hsh(seed + i) * 0.28);
    pts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.88]);
  }
  const peak: [number, number] = [cx - r * 0.18, cy - r * 0.2];
  ctx.fillStyle = tone(base, -0.5);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  // Facets: each a triangle from the peak, shaded by which way it faces.
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2 - cx;
    const my = (p[1] + q[1]) / 2 - cy;
    const facing = -(mx + my) / (Math.hypot(mx, my) * 1.414 || 1);
    ctx.fillStyle = tone(base, facing * 0.32 + (hsh(seed + i * 9) - 0.5) * 0.1);
    ctx.beginPath();
    ctx.moveTo(peak[0], peak[1]);
    ctx.lineTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(20,15,10,0.35)";
  ctx.lineWidth = Math.max(0.5, r * 0.035);
  ctx.beginPath();
  for (let i = 0; i < n; i += 2) {
    ctx.moveTo(peak[0], peak[1]);
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
  stroke(ctx, "rgba(15,10,6,0.5)", r * 0.04, [
    cx + r * 0.05,
    cy + r * 0.05,
    cx + r * 0.25,
    cy + r * 0.2,
    cx + r * 0.2,
    cy + r * 0.45,
  ]);
  if (moss)
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? "rgba(98,128,58,0.75)" : "rgba(130,160,70,0.6)";
      disc(
        ctx,
        peak[0] + (hsh(seed + i * 4) - 0.6) * r * 0.7,
        peak[1] + (hsh(seed + i * 5) - 0.6) * r * 0.5,
        r * (0.06 + hsh(seed + i) * 0.07),
      );
      ctx.fill();
    }
}

// ---------------------------------------------------------------- water and fire

/** A pool of water (or lava) with a muddy rim, depth shading and highlights. */
export function pool(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  seed: number,
  kind: "water" | "lava" | "swamp" | "hot" = "water",
) {
  const unit = Math.min(rx, ry) * 0.8;
  // Rim.
  ctx.fillStyle = kind === "lava" ? "#1d0f0a" : "#4a3a26";
  blob(ctx, 0, 0, rx, ry, seed, 0.18, 14);
  ctx.fill();
  if (kind !== "lava") {
    ctx.fillStyle = kind === "swamp" ? "#3a4224" : "#4f6b32";
    blob(ctx, 0, 0, rx * 0.97, ry * 0.97, seed, 0.18, 14);
    ctx.fill();
  }
  blob(ctx, 0, 0, rx * 0.86, ry * 0.86, seed + 5, 0.2, 14);
  const mat =
    kind === "lava" ? "lava" : kind === "swamp" ? "swamp" : kind === "hot" ? "shallow" : "water";
  ctx.save();
  if (!fillTexture(ctx, mat, unit)) {
    ctx.fillStyle = kind === "lava" ? "#c2411a" : "#2f628e";
    ctx.fill();
  }
  ctx.restore();
  // Deeper in the middle.
  blob(ctx, 0, 0, rx * 0.86, ry * 0.86, seed + 5, 0.2, 14);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(rx, ry) * 0.9);
  if (kind === "lava") {
    g.addColorStop(0, "rgba(255,220,120,0.55)");
    g.addColorStop(0.6, "rgba(255,120,30,0.15)");
    g.addColorStop(1, "rgba(40,10,0,0.55)");
  } else if (kind === "hot") {
    g.addColorStop(0, "rgba(160,230,230,0.35)");
    g.addColorStop(1, "rgba(20,60,80,0.35)");
  } else {
    g.addColorStop(0, "rgba(5,20,40,0.45)");
    g.addColorStop(0.7, "rgba(5,20,40,0.1)");
    g.addColorStop(1, "rgba(220,240,250,0.25)");
  }
  ctx.fillStyle = g;
  ctx.fill();
  // Sparkles or bubbles.
  for (let i = 0; i < 7; i++) {
    const x = (hsh(seed + i * 3) - 0.5) * rx * 1.1;
    const y = (hsh(seed + i * 7) - 0.5) * ry * 1.1;
    if (kind === "lava" || kind === "hot") {
      ctx.strokeStyle = kind === "lava" ? "rgba(255,230,140,0.7)" : "rgba(255,255,255,0.5)";
      ctx.lineWidth = Math.max(0.6, unit * 0.03);
      disc(ctx, x, y, unit * (0.03 + hsh(seed + i) * 0.04));
      ctx.stroke();
    } else {
      stroke(ctx, "rgba(240,250,255,0.6)", unit * 0.03, [
        x - unit * 0.08,
        y,
        x + unit * 0.08,
        y - unit * 0.02,
      ]);
    }
  }
  if (kind === "hot") {
    // Steam.
    for (let i = 0; i < 4; i++) {
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, unit * 0.5);
      sg.addColorStop(0, "rgba(255,255,255,0.25)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sg;
      ctx.save();
      ctx.translate((hsh(i + seed) - 0.5) * rx, (hsh(i * 3 + seed) - 0.5) * ry);
      disc(ctx, 0, 0, unit * 0.5);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** A flame with a warm glow around it. */
export function fire(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.6);
  glow.addColorStop(0, "rgba(255,200,90,0.55)");
  glow.addColorStop(0.4, "rgba(255,130,40,0.22)");
  glow.addColorStop(1, "rgba(255,100,20,0)");
  ctx.fillStyle = glow;
  disc(ctx, cx, cy, r * 2.6);
  ctx.fill();
  for (const [f, col] of [
    [1, "#c3300f"],
    [0.78, "#ee6a1a"],
    [0.55, "#ffae35"],
    [0.32, "#ffe58a"],
    [0.14, "#fffbe0"],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    const n = 7;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU + f * 1.3;
      const d = (i % 2 ? 0.55 : 1) * r * f * (0.85 + hsh(i * 3 + f * 10) * 0.3);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
}

// ---------------------------------------------------------------- creatures

/**
 * A painted miniature seen from above: a dark base ring (red for foes) with
 * the creature drawn on it. `body` draws the creature in a box of size r.
 */
export function mini(
  ctx: CanvasRenderingContext2D,
  r: number,
  ring: string,
  body: (c: CanvasRenderingContext2D, r: number) => void,
) {
  ctx.fillStyle = "#15100c";
  disc(ctx, 0, 0, r);
  ctx.fill();
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, tone(ring, 0.35));
  g.addColorStop(0.5, ring);
  g.addColorStop(1, tone(ring, -0.5));
  ctx.strokeStyle = g;
  ctx.lineWidth = Math.max(1, r * 0.09);
  disc(ctx, 0, 0, r * 0.94);
  ctx.stroke();
  ctx.save();
  disc(ctx, 0, 0, r * 0.89);
  ctx.clip();
  const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r);
  bg.addColorStop(0, "#8a7a62");
  bg.addColorStop(0.6, "#5e5242");
  bg.addColorStop(1, "#2e271f");
  ctx.fillStyle = bg;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  body(ctx, r * 0.86);
}

/** Bat-like or dragon wings: a membrane between finger bones. */
export function wing(
  ctx: CanvasRenderingContext2D,
  side: 1 | -1,
  span: number,
  depth: number,
  color: string,
) {
  ctx.save();
  ctx.scale(side, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -depth * 0.2);
  ctx.quadraticCurveTo(span * 0.4, -depth * 0.9, span, -depth * 0.55);
  ctx.lineTo(span * 0.85, -depth * 0.1);
  ctx.quadraticCurveTo(span * 0.75, depth * 0.05, span * 0.62, depth * 0.25);
  ctx.quadraticCurveTo(span * 0.5, depth * 0.15, span * 0.38, depth * 0.4);
  ctx.quadraticCurveTo(span * 0.25, depth * 0.25, span * 0.12, depth * 0.45);
  ctx.lineTo(0, depth * 0.25);
  ctx.closePath();
  ctx.fill();
  stroke(ctx, tone(color.startsWith("#") ? color : "#553333", -0.45), span * 0.04, [
    0,
    -depth * 0.2,
    span * 0.4,
    -depth * 0.62,
    span,
    -depth * 0.55,
  ]);
  for (const t of [0.38, 0.62, 0.85])
    stroke(ctx, "rgba(20,10,8,0.5)", span * 0.025, [
      span * 0.4,
      -depth * 0.62,
      span * t,
      depth * 0.3,
    ]);
  ctx.restore();
}
