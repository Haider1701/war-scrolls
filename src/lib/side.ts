/**
 * Which side of the app is showing: the player's journal or the DM's table.
 * They are separate screens, switched from the top bar, never from the menu.
 */
export type Side = "player" | "dm";

const KEY = "ember-codex.side";
export const SIDE_EVENT = "ember:side";

export function parseSide(v: unknown): Side {
  return v === "dm" ? "dm" : "player";
}

export function readSide(): Side {
  if (typeof window === "undefined") return "player";
  try {
    return parseSide(window.localStorage.getItem(KEY));
  } catch {
    return "player";
  }
}

/** Switch sides from anywhere; the app shell listens and changes screen. */
export function openSide(side: Side) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, side);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new CustomEvent<Side>(SIDE_EVENT, { detail: side }));
}
