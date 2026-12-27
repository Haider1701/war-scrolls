/**
 * Reading Universal VTT files (.dd2vtt from Dungeondraft, .df2vtt from
 * DungeonFog, .uvtt from others): one JSON file with the map picture as
 * base64, the grid size, walls, doors and lights. Positions in the file are in
 * grid squares, the same units the battle map uses, so walls go straight in.
 *
 * Pure: no Supabase, no canvas. The picture is pulled out of the text before
 * the rest is parsed, so a phone never has to parse a 50 MB JSON string whole.
 */

import { MAX_CELLS_PER_SIDE } from "./battleMap";
import type { Lighting } from "./battleApi";

export type Wall = [number, number, number, number];

export type UvttDoor = { x: number; y: number; x2: number; y2: number; closed: boolean };

export type UvttLight = { x: number; y: number; range: number; color: string; intensity: number };

export type UvttMap = {
  format: number | null;
  /** Picture pixels per square in the file. */
  pixelsPerGrid: number;
  cols: number;
  rows: number;
  walls: Wall[];
  doors: UvttDoor[];
  /** Kept for later: static lights aren't on the battle map yet. */
  lights: UvttLight[];
  bakedLighting: boolean | null;
  /** #rrggbb, or null when the file has none. */
  ambient: string | null;
  /** The picture, base64 without any data: prefix. */
  imageBase64: string;
  imageType: "image/png" | "image/webp" | "image/jpeg";
  /** Plain sentences for the DM about anything left out or changed. */
  notes: string[];
};

/** Most walls one imported map may have, after joining straight runs. */
export const MAX_IMPORT_WALLS = 4000;
/** Doors kept from one file. */
export const MAX_IMPORT_DOORS = 400;
/** Files above this many bytes are refused before reading. */
export const MAX_UVTT_BYTES = 150 * 1024 * 1024;

export const UVTT_EXTENSIONS = [".dd2vtt", ".df2vtt", ".uvtt"];

export function isUvttName(name: string) {
  const n = name.toLowerCase();
  return UVTT_EXTENSIONS.some((e) => n.endsWith(e));
}

/**
 * Take the "image" value out of the file's text without parsing the JSON.
 * Returns the rest with the image replaced by "", ready for JSON.parse.
 */
export function splitImage(text: string): { rest: string; image: string } {
  const key = text.indexOf('"image"');
  if (key < 0) return { rest: text, image: "" };
  const colon = text.indexOf(":", key + 7);
  const open = colon < 0 ? -1 : text.indexOf('"', colon + 1);
  if (open < 0 || text.slice(colon + 1, open).trim() !== "") return { rest: text, image: "" };
  const close = text.indexOf('"', open + 1);
  if (close < 0) return { rest: text, image: "" };
  return {
    rest: text.slice(0, open + 1) + text.slice(close),
    image: text.slice(open + 1, close),
  };
}

function imageTypeOf(b64: string): UvttMap["imageType"] | null {
  if (b64.startsWith("iVBOR")) return "image/png";
  if (b64.startsWith("UklGR")) return "image/webp";
  if (b64.startsWith("/9j/")) return "image/jpeg";
  return null;
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

function point(v: unknown): { x: number; y: number } | null {
  if (!v || typeof v !== "object") return null;
  const x = num((v as { x?: unknown }).x);
  const y = num((v as { y?: unknown }).y);
  return x == null || y == null ? null : { x, y };
}

/** "ffaabbcc" (ARGB) or "aabbcc" → "#aabbcc". */
export function uvttColor(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const hex = v.replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{8}$/.test(hex)) return `#${hex.slice(2)}`;
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  return null;
}

/**
 * Drop points that sit on a straight line between their neighbours, so a long
 * straight wall is one piece instead of dozens.
 */
export function simplifyLine(pts: { x: number; y: number }[], eps = 0.01) {
  const out: { x: number; y: number }[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-6 && Math.abs(last.y - p.y) < 1e-6) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = last!;
      const len = Math.hypot(p.x - a.x, p.y - a.y) || 1;
      const off = Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / len;
      if (off < eps) out[out.length - 1] = p;
      else out.push(p);
    } else out.push(p);
  }
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Keep a segment's ends on the map; drop it if it lies wholly off the map. */
function clipToMap(w: Wall, cols: number, rows: number): Wall | null {
  let [x1, y1, x2, y2] = w;
  // Liang–Barsky clip to [0, cols] × [0, rows].
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, x1],
    [dx, cols - x1],
    [-dy, y1],
    [dy, rows - y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  const out: Wall = [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy].map((n, i) =>
    Math.min(i % 2 === 0 ? cols : rows, Math.max(0, round(n))),
  ) as Wall;
  [x1, y1, x2, y2] = out;
  if (Math.hypot(x2 - x1, y2 - y1) < 0.05) return null;
  return out;
}

/** Read the file's text. Never throws: a bad file comes back as an error to show. */
export function parseUvtt(text: string): { map?: UvttMap; error?: string } {
  const { rest, image } = splitImage(text);
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(rest);
  } catch {
    return { error: "That file couldn't be read. Export it again as Universal VTT and try once more." };
  }
  if (!doc || typeof doc !== "object") return { error: "That file isn't a Universal VTT map." };

  const res = (doc.resolution ?? {}) as Record<string, unknown>;
  const size = point(res.map_size);
  const origin = point(res.map_origin) ?? { x: 0, y: 0 };
  const ppg = num(res.pixels_per_grid);
  if (!size || !ppg || ppg <= 0 || size.x <= 0 || size.y <= 0)
    return { error: "That file has no grid size, so it can't be lined up. Export it again as Universal VTT." };

  // Some exporters write "/" as "\/" or wrap the base64 in lines.
  const b64 = image
    .replace(/^data:[^,]*,/, "")
    .replace(/\\\//g, "/")
    .replace(/\\[nr]|\s/g, "");
  const type = imageTypeOf(b64);
  if (!b64 || !type) return { error: "That file has no map picture inside it." };

  const cols = Math.round(size.x);
  const rows = Math.round(size.y);
  if (cols > MAX_CELLS_PER_SIDE || rows > MAX_CELLS_PER_SIDE)
    return {
      error: `This map is ${cols} × ${rows} squares. Ember Chronicle takes up to ${MAX_CELLS_PER_SIDE} squares a side, so split it in Dungeondraft first.`,
    };
  if (cols < 1 || rows < 1) return { error: "That map is too small to use." };

  const notes: string[] = [];
  const shift = (p: { x: number; y: number }) => ({ x: p.x - origin.x, y: p.y - origin.y });

  // Walls: line_of_sight polylines, plus objects_line_of_sight (pillars, furniture) in format 0.3.
  const walls: Wall[] = [];
  const addLines = (raw: unknown) => {
    if (!Array.isArray(raw)) return;
    for (const line of raw) {
      if (!Array.isArray(line)) continue;
      const pts = simplifyLine(line.map(point).filter((p): p is { x: number; y: number } => !!p).map(shift));
      for (let i = 1; i < pts.length; i++) {
        const w = clipToMap([pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y], cols, rows);
        if (w) walls.push(w);
      }
    }
  };
  addLines(doc.line_of_sight);
  const objectCount = Array.isArray(doc.objects_line_of_sight) ? doc.objects_line_of_sight.length : 0;
  addLines(doc.objects_line_of_sight);

  // Same wall twice (shared room edges come out twice): keep one.
  const seen = new Set<string>();
  const unique = walls.filter((w) => {
    const [a, b] =
      w[0] < w[2] || (w[0] === w[2] && w[1] <= w[3])
        ? [`${w[0]},${w[1]}`, `${w[2]},${w[3]}`]
        : [`${w[2]},${w[3]}`, `${w[0]},${w[1]}`];
    const k = `${a}|${b}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (unique.length > MAX_IMPORT_WALLS) {
    notes.push(
      `The file has ${unique.length} wall pieces. Only the first ${MAX_IMPORT_WALLS} came in, so check the far corners.`,
    );
    unique.length = MAX_IMPORT_WALLS;
  }
  if (objectCount)
    notes.push(`${objectCount} pillars and furniture outlines block sight, the same as walls.`);

  // Doors (and windows, which the format doesn't tell apart).
  const doors: UvttDoor[] = [];
  if (Array.isArray(doc.portals)) {
    for (const p of doc.portals as Record<string, unknown>[]) {
      const bounds = Array.isArray(p?.bounds) ? p.bounds.map(point) : [];
      if (bounds.length < 2 || !bounds[0] || !bounds[1]) continue;
      const w = clipToMap(
        [
          bounds[0].x - origin.x,
          bounds[0].y - origin.y,
          bounds[1].x - origin.x,
          bounds[1].y - origin.y,
        ],
        cols,
        rows,
      );
      if (!w) continue;
      doors.push({ x: w[0], y: w[1], x2: w[2], y2: w[3], closed: p.closed !== false });
    }
  }
  if (doors.length > MAX_IMPORT_DOORS) {
    notes.push(`Only the first ${MAX_IMPORT_DOORS} of ${doors.length} doors came in.`);
    doors.length = MAX_IMPORT_DOORS;
  }
  if (doors.length)
    notes.push(
      "Windows come in as closed doors, because the file doesn't mark them. Open any window so players can see through it.",
    );

  const lights: UvttLight[] = [];
  if (Array.isArray(doc.lights)) {
    for (const l of doc.lights as Record<string, unknown>[]) {
      const at = point(l?.position);
      const range = num(l?.range);
      if (!at || range == null || range <= 0) continue;
      const p = shift(at);
      if (p.x < 0 || p.y < 0 || p.x > cols || p.y > rows) continue;
      lights.push({
        x: round(p.x),
        y: round(p.y),
        range: round(range),
        color: uvttColor(l.color) ?? "#ffffff",
        intensity: Math.max(0, Math.min(1, num(l.intensity) ?? 1)),
      });
    }
  }
  if (lights.length)
    notes.push(
      `${lights.length} light sources are in the file. Map lights aren't in Ember Chronicle yet, so give torches to tokens for now.`,
    );

  const env = (doc.environment ?? {}) as Record<string, unknown>;
  return {
    map: {
      format: num(doc.format),
      pixelsPerGrid: ppg,
      cols,
      rows,
      walls: unique,
      doors,
      lights,
      bakedLighting: typeof env.baked_lighting === "boolean" ? env.baked_lighting : null,
      ambient: uvttColor(env.ambient_light),
      imageBase64: b64,
      imageType: type,
      notes,
    },
  };
}

/**
 * A first guess at the map's light. Light painted into the picture, or a bright
 * ambient colour, means day; a dark ambient means dim or dark. The DM can change it.
 */
export function suggestLighting(m: Pick<UvttMap, "bakedLighting" | "ambient" | "lights">): Lighting {
  if (m.ambient) {
    const v = parseInt(m.ambient.slice(1), 16);
    const lum = (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
    if (lum >= 0.75) return "day";
    if (lum >= 0.35) return "dim";
    return "dark";
  }
  if (m.bakedLighting) return "day";
  return m.lights.length ? "dim" : "day";
}

/**
 * How big to store the picture. Long side at most 6000 px, at most about 16
 * million pixels (what phones can draw) and at most 140 px a square, which is
 * plenty on a screen and keeps it under the 15 MB upload limit.
 */
export function storedSize(cols: number, rows: number, pixelsPerGrid: number) {
  const maxSide = 6000;
  const maxArea = 16_000_000;
  let ppg = Math.min(pixelsPerGrid, 140);
  ppg = Math.min(ppg, maxSide / Math.max(cols, rows));
  ppg = Math.min(ppg, Math.sqrt(maxArea / (cols * rows)));
  ppg = Math.max(8, Math.floor(ppg));
  return { cellPx: ppg, widthPx: cols * ppg, heightPx: rows * ppg };
}
