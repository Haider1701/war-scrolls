/**
 * Battle map maths: grid cells, fog of war, distances and spell areas.
 *
 * Positions are in grid cells. x = 2.5 is the middle of the third column.
 * The fog is one bit per cell, row by row; a set bit means the players can
 * see that cell. Bit n lives in byte n >> 3 at bit n & 7 (lowest bit first),
 * which matches Postgres get_bit/set_bit.
 */

export type Pt = { x: number; y: number };

export const MAX_CELLS_PER_SIDE = 200;

export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

// ---------------------------------------------------------------- grid

export type GridSetup = {
  widthPx: number;
  heightPx: number;
  cellPx: number;
  offsetX?: number;
  offsetY?: number;
};

/** How many whole cells fit on the picture, kept between 1 and 200 a side. */
export function fitGrid({ widthPx, heightPx, cellPx, offsetX = 0, offsetY = 0 }: GridSetup) {
  const cell = Math.max(8, cellPx);
  const cols = clamp(Math.floor((widthPx - offsetX) / cell), 1, MAX_CELLS_PER_SIDE);
  const rows = clamp(Math.floor((heightPx - offsetY) / cell), 1, MAX_CELLS_PER_SIDE);
  return { cols, rows };
}

/** A first guess at the cell size: about 30 columns across, never under 8 px. */
export function guessCellPx(widthPx: number, heightPx: number) {
  const longest = Math.max(widthPx, heightPx);
  const byCount = Math.round(longest / 30);
  const minForLimit = Math.ceil(longest / MAX_CELLS_PER_SIDE);
  return clamp(Math.max(byCount, minForLimit), 8, 2000);
}

/**
 * Snap a token's centre to the grid. Odd sizes (1, 3) sit in the middle of a
 * cell; even sizes (2, 4) sit on a grid corner. Small tokens (0.5) snap to cells.
 */
export function snapToken(p: Pt, size: number, cols: number, rows: number): Pt {
  const s = Math.max(1, Math.round(size));
  const half = s / 2;
  const snap = (v: number, max: number) => {
    const raw = s % 2 === 1 ? Math.floor(v) + 0.5 : Math.round(v);
    return clamp(raw, Math.min(half, max / 2), Math.max(max - half, max / 2));
  };
  return { x: snap(p.x, cols), y: snap(p.y, rows) };
}

export const cellIndex = (cx: number, cy: number, cols: number) => cy * cols + cx;

// ---------------------------------------------------------------- fog

export function fogSize(cols: number, rows: number) {
  return Math.ceil((cols * rows) / 8);
}

/** A fog with every cell hidden (open = false) or every cell shown. */
export function newFog(cols: number, rows: number, open = false): Uint8Array {
  const f = new Uint8Array(fogSize(cols, rows));
  if (open) {
    f.fill(0xff);
    const extra = f.length * 8 - cols * rows;
    if (extra > 0) f[f.length - 1] = 0xff >> extra;
  }
  return f;
}

/** Read the fog from the database. Anything the wrong size counts as all hidden. */
export function fogFromHex(hex: string | null | undefined, cols: number, rows: number): Uint8Array {
  const clean = (hex ?? "").replace(/^\\x/, "");
  const want = fogSize(cols, rows);
  if (clean.length !== want * 2 || !/^[0-9a-f]*$/i.test(clean)) return newFog(cols, rows, false);
  const out = new Uint8Array(want);
  for (let i = 0; i < want; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Write the fog in the form Postgres reads for a bytea column. */
export function fogToHex(fog: Uint8Array): string {
  let s = "\\x";
  for (const b of fog) s += b.toString(16).padStart(2, "0");
  return s;
}

export function cellOpen(fog: Uint8Array, cols: number, rows: number, cx: number, cy: number) {
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false;
  const n = cy * cols + cx;
  return ((fog[n >> 3] ?? 0) >> (n & 7)) & 1 ? true : false;
}

/** Is this spot (in cells) somewhere the players can see? */
export function pointOpen(fog: Uint8Array, cols: number, rows: number, p: Pt) {
  return cellOpen(fog, cols, rows, Math.floor(p.x), Math.floor(p.y));
}

function setCell(fog: Uint8Array, cols: number, cx: number, cy: number, open: boolean) {
  const n = cy * cols + cx;
  if (open) fog[n >> 3] |= 1 << (n & 7);
  else fog[n >> 3] &= ~(1 << (n & 7));
}

/** Show or hide every cell in a rectangle (corners in cells, any order). Returns a new fog. */
export function fogRect(fog: Uint8Array, cols: number, rows: number, a: Pt, b: Pt, open: boolean) {
  const out = fog.slice();
  const x0 = clamp(Math.floor(Math.min(a.x, b.x)), 0, cols - 1);
  const x1 = clamp(Math.floor(Math.max(a.x, b.x)), 0, cols - 1);
  const y0 = clamp(Math.floor(Math.min(a.y, b.y)), 0, rows - 1);
  const y1 = clamp(Math.floor(Math.max(a.y, b.y)), 0, rows - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setCell(out, cols, x, y, open);
  return out;
}

/** Show or hide the cells whose middles are within `radius` cells of a point. Changes fog in place. */
export function fogBrush(
  fog: Uint8Array,
  cols: number,
  rows: number,
  p: Pt,
  radius: number,
  open: boolean,
) {
  const r = Math.max(0.5, radius);
  let changed = false;
  for (
    let y = Math.max(0, Math.floor(p.y - r));
    y <= Math.min(rows - 1, Math.floor(p.y + r));
    y++
  ) {
    for (
      let x = Math.max(0, Math.floor(p.x - r));
      x <= Math.min(cols - 1, Math.floor(p.x + r));
      x++
    ) {
      if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= r) {
        if (cellOpen(fog, cols, rows, x, y) !== open) {
          setCell(fog, cols, x, y, open);
          changed = true;
        }
      }
    }
  }
  return changed;
}

export function countOpen(fog: Uint8Array, cols: number, rows: number) {
  let n = 0;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) if (cellOpen(fog, cols, rows, x, y)) n++;
  return n;
}

// ---------------------------------------------------------------- distance

/**
 * "5e": every square counts as one, diagonals too (the Player's Handbook rule).
 * "alternating": every second diagonal costs double (5-10-5).
 * "straight": a ruler line.
 */
export type DistanceRule = "5e" | "alternating" | "straight";

export function distanceFeet(a: Pt, b: Pt, feetPerCell: number, rule: DistanceRule = "5e") {
  if (rule === "straight") {
    return Math.round(Math.hypot(b.x - a.x, b.y - a.y) * feetPerCell * 10) / 10;
  }
  const dx = Math.abs(Math.floor(b.x) - Math.floor(a.x));
  const dy = Math.abs(Math.floor(b.y) - Math.floor(a.y));
  const diag = Math.min(dx, dy);
  const straight = Math.max(dx, dy) - diag;
  const squares = rule === "5e" ? diag + straight : straight + diag + Math.floor(diag / 2);
  return squares * feetPerCell;
}

export function formatFeet(feet: number) {
  if (feet >= 5280) return `${(feet / 5280).toFixed(feet % 5280 === 0 ? 0 : 1)} mi`;
  return `${Number.isInteger(feet) ? feet : feet.toFixed(1)} ft`;
}

// ---------------------------------------------------------------- spell areas

export type AreaKind = "circle" | "cone" | "square" | "ray";

/** The size of an area in feet, the way a spell would describe it. */
export function areaSizeFeet(kind: AreaKind, a: Pt, b: Pt, feetPerCell: number) {
  const len = Math.hypot(b.x - a.x, b.y - a.y) * feetPerCell;
  if (kind === "square") {
    return Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * feetPerCell;
  }
  return len;
}

export function describeArea(kind: AreaKind, a: Pt, b: Pt, feetPerCell: number) {
  const ft = Math.round(areaSizeFeet(kind, a, b, feetPerCell));
  switch (kind) {
    case "circle":
      return `${ft} ft radius`;
    case "cone":
      return `${ft} ft cone`;
    case "square":
      return `${ft} ft cube`;
    case "ray":
      return `${ft} ft line`;
  }
}

/**
 * The cells an area covers, using the rule "a cell counts when its middle is
 * inside the area". circle: a = centre, b = edge. cone: a = tip, b = far end
 * (as wide as it is long, like 5e). square: a and b are opposite corners.
 * ray: a 1-cell-wide line from a to b. Cones get a quarter cell of leeway at
 * the edges so they match a paper template.
 */
export function areaCells(kind: AreaKind, a: Pt, b: Pt, cols: number, rows: number): number[] {
  const out: number[] = [];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = len > 0 ? (b.x - a.x) / len : 0;
  const uy = len > 0 ? (b.y - a.y) / len : 0;
  const inside = (cx: number, cy: number): boolean => {
    const px = cx - a.x;
    const py = cy - a.y;
    switch (kind) {
      case "circle":
        return Math.hypot(px, py) <= len + 1e-9;
      case "square":
        return (
          cx >= Math.min(a.x, b.x) &&
          cx <= Math.max(a.x, b.x) &&
          cy >= Math.min(a.y, b.y) &&
          cy <= Math.max(a.y, b.y)
        );
      case "cone": {
        if (len === 0) return false;
        const t = px * ux + py * uy;
        const off = Math.abs(px * uy - py * ux);
        // A quarter cell of leeway so a cone covers the cells a paper template mostly covers.
        return t > 0 && t <= len + 1e-9 && off <= t / 2 + 0.25 + 1e-9;
      }
      case "ray": {
        if (len === 0) return false;
        const t = px * ux + py * uy;
        const off = Math.abs(px * uy - py * ux);
        return t >= 0 && t <= len + 1e-9 && off <= 0.5 + 1e-9;
      }
    }
  };
  // Only look at the box around the shape.
  const reach = kind === "cone" ? len : kind === "ray" ? len + 1 : len;
  const minX = kind === "square" ? Math.min(a.x, b.x) : a.x - reach;
  const maxX = kind === "square" ? Math.max(a.x, b.x) : a.x + reach;
  const minY = kind === "square" ? Math.min(a.y, b.y) : a.y - reach;
  const maxY = kind === "square" ? Math.max(a.y, b.y) : a.y + reach;
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(rows - 1, Math.ceil(maxY)); y++) {
    for (let x = Math.max(0, Math.floor(minX)); x <= Math.min(cols - 1, Math.ceil(maxX)); x++) {
      if (inside(x + 0.5, y + 0.5)) out.push(cellIndex(x, y, cols));
    }
  }
  return out;
}

/** The outline of a cone as three points (tip and the two far corners). */
export function conePoints(a: Pt, b: Pt): Pt[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // Half as wide on each side as it is long.
  return [a, { x: b.x - dy / 2, y: b.y + dx / 2 }, { x: b.x + dy / 2, y: b.y - dx / 2 }];
}

/** The outline of a 1-cell-wide line as four points. */
export function rayPoints(a: Pt, b: Pt): Pt[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (-(b.y - a.y) / len) * 0.5;
  const ny = ((b.x - a.x) / len) * 0.5;
  return [
    { x: a.x + nx, y: a.y + ny },
    { x: b.x + nx, y: b.y + ny },
    { x: b.x - nx, y: b.y - ny },
    { x: a.x - nx, y: a.y - ny },
  ];
}

/** Which tokens stand in an area (their middle is in a covered cell). */
export function tokensInArea<T extends Pt & { id: string }>(
  tokens: T[],
  kind: AreaKind,
  a: Pt,
  b: Pt,
  cols: number,
  rows: number,
): T[] {
  const cells = new Set(areaCells(kind, a, b, cols, rows));
  return tokens.filter((t) => cells.has(cellIndex(Math.floor(t.x), Math.floor(t.y), cols)));
}

// ---------------------------------------------------------------- drawing

/** Make a freehand path smaller without changing its shape much (Ramer-Douglas-Peucker). */
export function simplifyPath(points: Pt[], tolerance = 0.08): Pt[] {
  if (points.length <= 2) return points.slice();
  const sq = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    const a = points[s];
    const b = points[e];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let worst = -1;
    let worstD = sq;
    for (let i = s + 1; i < e; i++) {
      const p = points[i];
      let t = l2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
      t = clamp(t, 0, 1);
      const qx = a.x + t * dx - p.x;
      const qy = a.y + t * dy - p.y;
      const d = qx * qx + qy * qy;
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([s, worst], [worst, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Points as the database stores them, rounded and kept on the map (at most 400). */
export function toStoredPoints(points: Pt[], cols: number, rows: number): [number, number][] {
  let pts = points;
  let tol = 0.08;
  while (pts.length > 400 && tol < 10) {
    pts = simplifyPath(points, tol);
    tol *= 2;
  }
  return pts
    .slice(0, 400)
    .map((p) => [
      Math.round(clamp(p.x, 0, cols) * 100) / 100,
      Math.round(clamp(p.y, 0, rows) * 100) / 100,
    ]);
}

export function fromStoredPoints(raw: unknown): Pt[] {
  if (!Array.isArray(raw)) return [];
  const out: Pt[] = [];
  for (const p of raw) {
    if (Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number")
      out.push({ x: p[0], y: p[1] });
  }
  return out;
}

// ---------------------------------------------------------------- combat

/** The fighter whose turn it is, the same way the initiative tracker picks it. */
export function activeCombatantId(
  rows: { id: string; turn_order: number }[],
  currentTurnIndex: number,
): string | null {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => a.turn_order - b.turn_order);
  return sorted[clamp(currentTurnIndex, 0, sorted.length - 1)].id;
}

export const TOKEN_COLORS = [
  "#c43030",
  "#2f7fd1",
  "#2e9e5b",
  "#b05cd6",
  "#d4a017",
  "#e06a1b",
  "#5a6a7a",
  "#e8e0d0",
];

/** Snap a door drag to the grid lines: from one corner to another, straight across or down. */
export function snapDoor(a: Pt, b: Pt, cols: number, rows: number): { a: Pt; b: Pt } | null {
  const s = { x: clamp(Math.round(a.x), 0, cols), y: clamp(Math.round(a.y), 0, rows) };
  const dx = b.x - s.x;
  const dy = b.y - s.y;
  const e =
    Math.abs(dx) >= Math.abs(dy)
      ? { x: clamp(Math.round(b.x), 0, cols), y: s.y }
      : { x: s.x, y: clamp(Math.round(b.y), 0, rows) };
  if (e.x === s.x && e.y === s.y) {
    // A tap: make a one-square door along the nearest edge.
    const fx = a.x - Math.floor(a.x);
    const fy = a.y - Math.floor(a.y);
    const nearV = Math.min(fx, 1 - fx) < Math.min(fy, 1 - fy);
    if (nearV) {
      const x = clamp(Math.round(a.x), 0, cols);
      const y = clamp(Math.floor(a.y), 0, rows - 1);
      return { a: { x, y }, b: { x, y: y + 1 } };
    }
    const y = clamp(Math.round(a.y), 0, rows);
    const x = clamp(Math.floor(a.x), 0, cols - 1);
    return { a: { x, y }, b: { x: x + 1, y } };
  }
  return { a: s, b: e };
}
