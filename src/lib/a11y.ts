/** Accessibility helpers: colour contrast and the reader's text-size choice. */

function channel(v: number) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Parse #rgb or #rrggbb. Returns null for anything else. */
export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3)
    h = h
      .split("")
      .map((x) => x + x)
      .join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export function toHex([r, g, b]: [number, number, number]): string {
  return (
    "#" +
    [r, g, b]
      .map((v) =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Nudge a text colour toward white (on dark backgrounds) or black (on light
 * ones) until it reaches the target contrast, keeping its hue as much as
 * possible. Returns the colour unchanged when it already passes or can't be read.
 */
export function ensureContrast(fg: string, bg: string, target = 4.5): string {
  const f = parseHex(fg);
  if (!f || !parseHex(bg)) return fg;
  if (contrastRatio(fg, bg) >= target) return fg;
  const toward = luminance(bg) < 0.5 ? 255 : 0;
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const mixed = toHex(f.map((v) => v + (toward - v) * t) as [number, number, number]);
    if (contrastRatio(mixed, bg) >= target) return mixed;
  }
  return toHex([toward, toward, toward]);
}

export type TextSize = "normal" | "large" | "larger";
export const TEXT_SIZES: { id: TextSize; label: string; scale: number }[] = [
  { id: "normal", label: "Normal", scale: 1 },
  { id: "large", label: "Large", scale: 1.125 },
  { id: "larger", label: "Larger", scale: 1.25 },
];
const TEXT_SIZE_KEY = "ember-codex.text-size";

export function readTextSize(): TextSize {
  if (typeof window === "undefined") return "normal";
  const v = window.localStorage.getItem(TEXT_SIZE_KEY);
  return v === "large" || v === "larger" ? v : "normal";
}

/** Scale the whole app's rem-based text. Stored on this device only. */
export function applyTextSize(size: TextSize) {
  if (typeof document === "undefined") return;
  const scale = TEXT_SIZES.find((s) => s.id === size)?.scale ?? 1;
  document.documentElement.style.fontSize = scale === 1 ? "" : `${scale * 100}%`;
  document.documentElement.dataset.textSize = size;
  try {
    window.localStorage.setItem(TEXT_SIZE_KEY, size);
  } catch {
    /* private mode */
  }
}
