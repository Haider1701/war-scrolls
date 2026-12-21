// Builds the picture request for an AI character portrait. Kept apart from the
// server route so it can be tested, and so the rules on what goes in are clear.

export const PORTRAIT_LIMIT = 3;
export const PORTRAIT_EXTRA_MAX = 300;

export const PORTRAIT_STYLES = {
  painted: "a rich oil-painted fantasy illustration with warm candle-lit tones",
  ink: "a detailed ink and watercolour sketch on aged parchment",
  heroic: "a dramatic, heroic fantasy book-cover painting",
  dark: "a moody, dark fantasy painting with deep shadows",
} as const;
export type PortraitStyle = keyof typeof PORTRAIT_STYLES;
export const PORTRAIT_STYLE_LABELS: Record<PortraitStyle, string> = {
  painted: "Painted",
  ink: "Ink sketch",
  heroic: "Heroic",
  dark: "Dark",
};

export type PortraitCharacter = {
  race?: string | null;
  class_level?: string | null;
  class_level_2?: string | null;
  subtitle?: string | null;
  background?: string | null;
  in_game_age?: string | null;
};

/** Plain one-line text: no line breaks or control characters, trimmed and capped. */
export function cleanText(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** "Wizard 5 / Rogue 2" -> "Wizard and Rogue" (levels aren't something you can draw). */
export function classWords(a?: string | null, b?: string | null) {
  const strip = (s?: string | null) =>
    cleanText(s, 60)
      .replace(/\s*\d+\s*$/, "")
      .trim();
  return [strip(a), strip(b)].filter(Boolean).join(" and ");
}

export function isPortraitStyle(v: unknown): v is PortraitStyle {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(PORTRAIT_STYLES, v);
}

/** The prompt sent to the image model. The character's name is left out on purpose. */
export function buildPortraitPrompt(c: PortraitCharacter, style: PortraitStyle, extra: string) {
  const race = cleanText(c.race, 60) || "adventurer";
  const klass = classWords(c.class_level, c.class_level_2);
  const who = [race, klass].filter(Boolean).join(" ");
  const details = [
    cleanText(c.subtitle, 80) && `known as "${cleanText(c.subtitle, 80)}"`,
    cleanText(c.background, 60) && `with a ${cleanText(c.background, 60)} background`,
    cleanText(c.in_game_age, 30) && `age ${cleanText(c.in_game_age, 30)}`,
  ]
    .filter(Boolean)
    .join(", ");
  const look = cleanText(extra, PORTRAIT_EXTRA_MAX);
  return [
    `Portrait of a Dungeons & Dragons character: ${/^[aeiou]/i.test(who) ? "an" : "a"} ${who}${details ? `, ${details}` : ""}.`,
    look ? `Appearance: ${look}.` : "",
    `Style: ${PORTRAIT_STYLES[style]}.`,
    "Head and shoulders, facing the viewer, plain softly lit background.",
    "No text, letters, signatures, watermarks or frames. Tasteful and suitable for all ages.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The picture type from the first bytes of base64 data, or null if it isn't a picture we keep. */
export function imageMimeFromBase64(b64: string): "image/png" | "image/jpeg" | "image/webp" | null {
  if (b64.startsWith("iVBORw0KGgo")) return "image/png";
  if (b64.startsWith("/9j/")) return "image/jpeg";
  if (b64.startsWith("UklGR")) return "image/webp";
  return null;
}
