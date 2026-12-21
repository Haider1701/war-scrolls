/**
 * Geometry for the book page turn: a paper page peeled from its bottom-right
 * corner and folded over toward the spine (the left edge), the way a page of
 * a printed hardcover turns.
 *
 * The page is the rectangle (0,0)-(w,h). The corner C = (w,h) is lifted and
 * carried to P. The fold is the line of points equally far from C and P.
 * Everything on P's side of the fold stays flat; everything on C's side is
 * lifted, mirrored across the fold, and shows the back of the paper.
 */

export type Pt = { x: number; y: number };

export type Fold = {
  /** The part of the page that is still lying flat (P's side of the fold). */
  flat: Pt[];
  /** The lifted part, in the page's own coordinates, before it is mirrored. */
  lifted: Pt[];
  /** CSS matrix(a, b, c, d, e, f) that mirrors the lifted part over the fold. */
  mirror: [number, number, number, number, number, number];
  /** A point on the fold and the fold's angle in degrees (for the shadows). */
  mid: Pt;
  angle: number;
};

/**
 * The page starts moving at once (no slow start that would look like the old
 * page sitting there again), keeps an even pace and settles gently.
 */
export function easeTurn(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  const settle = 1 - Math.pow(1 - x, 2);
  return 0.35 * x + 0.65 * settle;
}

/**
 * Where the lifted corner is when the turn is `p` of the way done (0 to 1).
 * It rises a little as it crosses the page, then lands on the far side of
 * the spine. It never travels further from the bottom of the spine than the
 * page is wide, because the page is bound there.
 */
export function cornerAt(p: number, w: number, h: number): Pt {
  const t = Math.min(1, Math.max(0, p));
  const lift = Math.min(w * 0.28, h * 0.3);
  let x = w - 2 * w * t;
  let y = h - lift * Math.sin(Math.PI * t);
  const dx = x;
  const dy = y - h;
  const d = Math.hypot(dx, dy);
  if (d > w && d > 0) {
    x = (dx * w) / d;
    y = h + (dy * w) / d;
  }
  return { x, y };
}

/** Cut a convex polygon by the half-plane where side(pt) >= 0. */
export function clipPolygon(poly: Pt[], side: (p: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/** How the page lies with its corner at P. Null when nothing is folded yet. */
export function foldAt(w: number, h: number, p: Pt): Fold | null {
  const c = { x: w, y: h };
  const vx = p.x - c.x;
  const vy = p.y - c.y;
  const len = Math.hypot(vx, vy);
  if (len < 0.5) return null;
  const nx = vx / len;
  const ny = vy / len;
  const mid = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 };
  const side = (q: Pt) => (q.x - mid.x) * nx + (q.y - mid.y) * ny;
  const rect = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  const flat = clipPolygon(rect, side);
  const lifted = clipPolygon(rect, (q) => -side(q));
  // Mirror over the fold: X' = X - 2((X - mid)·n)n.
  const k = 2 * (mid.x * nx + mid.y * ny);
  const mirror: Fold["mirror"] = [
    1 - 2 * nx * nx,
    -2 * nx * ny,
    -2 * nx * ny,
    1 - 2 * ny * ny,
    k * nx,
    k * ny,
  ];
  const angle = (Math.atan2(nx, -ny) * 180) / Math.PI;
  return { flat, lifted, mirror, mid, angle };
}

/** A polygon as a CSS clip-path. */
export function polygonCss(poly: Pt[]): string {
  if (poly.length < 3) return "polygon(0 0, 0 0, 0 0)";
  return `polygon(${poly.map((q) => `${q.x.toFixed(1)}px ${q.y.toFixed(1)}px`).join(", ")})`;
}
