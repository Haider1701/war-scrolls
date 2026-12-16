/** Page-turn animation preference and how heavy the effect should be. */

export type TurnStyle = "book" | "simple" | "off";
export const TURN_STYLES: { id: TurnStyle; label: string; hint: string }[] = [
  { id: "book", label: "Book", hint: "A page turns over like a real book." },
  { id: "simple", label: "Simple", hint: "A quick slide, lighter for older phones." },
  { id: "off", label: "Off", hint: "Pages change instantly." },
];
const KEY = "ember-codex.page-turn";

export function readTurnStyle(): TurnStyle | null {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(KEY);
  return v === "book" || v === "simple" || v === "off" ? v : null;
}

export function saveTurnStyle(style: TurnStyle) {
  try { window.localStorage.setItem(KEY, style); } catch { /* private mode */ }
  window.dispatchEvent(new Event("ember:turn-style"));
}

type Env = {
  saved: TurnStyle | null;
  reducedMotion: boolean;
  cores?: number;
  memoryGb?: number;
  saveData?: boolean;
};

/**
 * Which effect to play. The reader's own choice wins, except that a device
 * set to reduce motion never gets the 3D turn. With no choice saved, weak or
 * data-saving devices get the simple slide.
 */
export function effectiveTurnStyle(env: Env): TurnStyle {
  if (env.reducedMotion) return env.saved === "off" ? "off" : "simple";
  if (env.saved) return env.saved;
  const weak = (env.cores !== undefined && env.cores <= 2) || (env.memoryGb !== undefined && env.memoryGb <= 2) || !!env.saveData;
  return weak ? "simple" : "book";
}

export function currentTurnStyle(): TurnStyle {
  if (typeof window === "undefined") return "off";
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return effectiveTurnStyle({
    saved: readTurnStyle(),
    reducedMotion: !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    saveData: nav.connection?.saveData,
  });
}

/** Direction to turn when going from one page to another in an ordered list. */
export function turnDirection(order: readonly string[], from: string, to: string): "next" | "prev" {
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a === -1 || b === -1) return "next";
  return b >= a ? "next" : "prev";
}

/**
 * Where the turning page goes, in the stage's own coordinates: from the top
 * of the part that is on screen, as tall as the screen allows and no taller
 * than the pages themselves.
 */
export function leafSlice(m: { newTop: number; newHeight: number; oldHeight: number; viewport: number }): { top: number; height: number } {
  const top = Math.max(0, -m.newTop);
  const onScreen = m.viewport - Math.max(0, m.newTop);
  const tallest = Math.max(m.newHeight - top, m.oldHeight);
  return { top, height: Math.max(0, Math.min(onScreen, tallest)) };
}

/** Before a book turn, wait for the new page to stop changing for this long… */
export const PAGE_SETTLE_QUIET_MS = 90;
/** …but never longer than this, so a slow page still turns promptly. */
export const PAGE_SETTLE_MAX_MS = 650;
