import type { CampaignMap } from "./mapTypes";

/** Where the party is on a map, or null when the DM hasn't marked it. */
export type PartySpot = { x: number; y: number; label: string; movedAt: string | null };

export const PARTY_LABEL_MAX = 80;

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export function partySpot(
  map:
    | Pick<CampaignMap, "party_x" | "party_y" | "party_label" | "party_moved_at">
    | null
    | undefined,
): PartySpot | null {
  if (!map) return null;
  const x = map.party_x;
  const y = map.party_y;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y))
    return null;
  return {
    x: clamp(x, 0, 100),
    y: clamp(y, 0, 100),
    label: (map.party_label ?? "").trim(),
    movedAt: map.party_moved_at ?? null,
  };
}

/** Clean a place name typed by the DM. */
export function cleanPartyLabel(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, PARTY_LABEL_MAX);
}

/** How far the minimap zooms in: "region" follows the party, "world" shows the whole map. */
export type MiniZoom = "region" | "world";
export const REGION_ZOOM = 3;

export type MiniView = {
  imgW: number;
  imgH: number;
  left: number;
  top: number;
  /** Marker position inside the box, or null with no party spot. */
  markerX: number | null;
  markerY: number | null;
};

/**
 * Lay a map image inside a small box. "world" fits the whole map in the box;
 * "region" zooms in and centres on the party, without showing past the map's edge.
 */
export function minimapView(opts: {
  boxW: number;
  boxH: number;
  imageW: number;
  imageH: number;
  spot: { x: number; y: number } | null;
  zoom: MiniZoom;
}): MiniView {
  const { boxW, boxH, spot } = opts;
  const imageW = opts.imageW > 0 ? opts.imageW : 4;
  const imageH = opts.imageH > 0 ? opts.imageH : 3;
  const ratio = imageH / imageW;

  // Fit the whole map inside the box first.
  let imgW = boxW;
  let imgH = imgW * ratio;
  if (imgH > boxH) {
    imgH = boxH;
    imgW = imgH / ratio;
  }
  if (opts.zoom === "region" && spot) {
    // Zoom so the map covers the box, then zoom in further.
    const cover = Math.max(boxW / imgW, boxH / imgH);
    imgW *= cover * REGION_ZOOM;
    imgH *= cover * REGION_ZOOM;
  }

  const place = (box: number, img: number, pct: number | null) => {
    if (img <= box) return (box - img) / 2;
    if (pct === null) return (box - img) / 2;
    return clamp(box / 2 - (pct / 100) * img, box - img, 0);
  };
  const left = place(boxW, imgW, spot ? spot.x : null);
  const top = place(boxH, imgH, spot ? spot.y : null);

  return {
    imgW,
    imgH,
    left,
    top,
    markerX: spot ? left + (spot.x / 100) * imgW : null,
    markerY: spot ? top + (spot.y / 100) * imgH : null,
  };
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function movedAgo(iso: string | null, now: number = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

const OPEN_KEY = "ember:minimap-open";

export function readMinimapOpen(fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(OPEN_KEY);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}

export function writeMinimapOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    /* private mode */
  }
}
