export type ThemeId = "ember" | "frost" | "tome" | "shadow" | "druid" | "custom";

export type FontPair = { id: string; heading: string; body: string; label: string };

export const FONT_PAIRS: FontPair[] = [
  {
    id: "cinzel-alegreya",
    heading: "Cinzel",
    body: "Alegreya",
    label: "Cinzel · Alegreya (easy to read)",
  },
  {
    id: "uncial-fell",
    heading: "Uncial Antiqua",
    body: "IM Fell English",
    label: "Uncial · IM Fell",
  },
  {
    id: "cinzel-raleway",
    heading: "Cinzel Decorative",
    body: "Raleway",
    label: "Cinzel Decorative · Raleway",
  },
  {
    id: "fraktur-lora",
    heading: "UnifrakturMaguntia",
    body: "Lora",
    label: "UnifrakturMaguntia · Lora",
  },
  { id: "cinzel-crimson", heading: "Cinzel", body: "Crimson Text", label: "Cinzel · Crimson Text" },
  {
    id: "philosopher-merri",
    heading: "Philosopher",
    body: "Merriweather",
    label: "Philosopher · Merriweather",
  },
  { id: "playfair-lato", heading: "Playfair Display", body: "Lato", label: "Playfair · Lato" },
  {
    id: "cormorant-nunito",
    heading: "Cormorant Garamond",
    body: "Nunito",
    label: "Cormorant · Nunito",
  },
  { id: "ebgaramond-inter", heading: "EB Garamond", body: "Inter", label: "EB Garamond · Inter" },
];

export type CustomTheme = {
  name?: string;
  fontPairId?: string;
  colors: {
    coal: string;
    page: string;
    page2?: string;
    ember: string;
    ember2?: string;
    flame: string;
    flame2?: string;
    ink: string;
    muted: string;
    blood: string;
    border?: string;
  };
};

export type ThemePreset = {
  id: ThemeId;
  name: string;
  description: string;
  swatches: string[];
  fontPairId: string;
};

export const THEMES: ThemePreset[] = [
  {
    id: "ember",
    name: "Fire & Ember",
    swatches: ["#100b03", "#ff6a00", "#ffb830", "#c43030"],
    description: "Dark forge, glowing embers.",
    fontPairId: "cinzel-alegreya",
  },
  {
    id: "frost",
    name: "Arcane Frost",
    swatches: ["#050d1a", "#0a1628", "#4dd9ff", "#c8f0ff"],
    description: "Icy magic under midnight.",
    fontPairId: "cinzel-raleway",
  },
  {
    id: "tome",
    name: "Ancient Tome",
    swatches: ["#2a1f0e", "#c8960a", "#3a6b35", "#2d1a06"],
    description: "Sepia parchment, aged ink.",
    fontPairId: "fraktur-lora",
  },
  {
    id: "shadow",
    name: "Shadow Rogue",
    swatches: ["#0a0010", "#9b30ff", "#c87dff", "#e8d5ff"],
    description: "Dark purple assassin's mark.",
    fontPairId: "cinzel-crimson",
  },
  {
    id: "druid",
    name: "Nature Druid",
    swatches: ["#070f05", "#4caf50", "#a5d6a7", "#dcedc8"],
    description: "Forest breath, moss and moon.",
    fontPairId: "philosopher-merri",
  },
];

export const DEFAULT_CUSTOM: CustomTheme = {
  name: "My Custom Theme",
  fontPairId: "cinzel-alegreya",
  colors: {
    coal: "#100b03",
    page: "#1b1205",
    page2: "#241808",
    ember: "#ff6a00",
    ember2: "#ff8a2c",
    flame: "#ffb830",
    flame2: "#ffd060",
    ink: "#f0d8a8",
    muted: "#b38f5a",
    blood: "#c43030",
    border: "#ff6a00",
  },
};

/** Google Fonts spec for each family used by FONT_PAIRS. */
const FONT_SPECS: Record<string, string> = {
  Alegreya: "Alegreya:ital,wght@0,400;0,500;0,700;1,400",
  Cinzel: "Cinzel:wght@400;600;700",
  "Cinzel Decorative": "Cinzel+Decorative:wght@400;700",
  "Cormorant Garamond": "Cormorant+Garamond:ital,wght@0,500;0,700;1,500",
  "Crimson Text": "Crimson+Text:ital,wght@0,400;0,600;1,400",
  "EB Garamond": "EB+Garamond:ital,wght@0,400;0,600;1,400",
  "IM Fell English": "IM+Fell+English:ital@0;1",
  Inter: "Inter:wght@400;600",
  Lato: "Lato:ital,wght@0,400;0,700;1,400",
  Lora: "Lora:ital,wght@0,400;0,600;1,400",
  Merriweather: "Merriweather:ital,wght@0,400;0,700;1,400",
  Nunito: "Nunito:ital,wght@0,400;0,700;1,400",
  Philosopher: "Philosopher:ital,wght@0,400;0,700;1,400",
  "Playfair Display": "Playfair+Display:wght@400;700",
  Raleway: "Raleway:ital,wght@0,400;0,600;1,400",
  "Uncial Antiqua": "Uncial+Antiqua",
  UnifrakturMaguntia: "UnifrakturMaguntia",
};

/** A Google Fonts stylesheet address for the given families. */
export function fontsUrl(families: string[]): string {
  const specs = [...new Set(families)]
    .map((f) => FONT_SPECS[f])
    .filter(Boolean)
    .sort();
  return (
    "https://fonts.googleapis.com/css2?" +
    specs.map((s) => "family=" + s).join("&") +
    "&display=swap"
  );
}

/**
 * Only the default pair (Cinzel · Alegreya) loads with the page, so a phone
 * on slow data isn't held up by 17 font families before anything shows.
 * Other pairs load when a theme uses them (or the theme picker shows them).
 */
export const BASE_FONTS_URL = fontsUrl([FONT_PAIRS[0].heading, FONT_PAIRS[0].body]);

/** Every pair, for the theme picker's previews. */
export const GOOGLE_FONTS_URL = fontsUrl(FONT_PAIRS.flatMap((p) => [p.heading, p.body]));

/** Add a font stylesheet to the page once (no-op on the server). */
export function ensureFonts(url: string) {
  if (typeof document === "undefined" || url === BASE_FONTS_URL) return;
  if (document.querySelector(`link[data-fonts="${CSS.escape(url)}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = url;
  link.dataset.fonts = url;
  document.head.appendChild(link);
}

/** Load the fonts a pair needs. */
export function ensureFontPair(pair: FontPair) {
  ensureFonts(fontsUrl([pair.heading, pair.body]));
}

export function fontPair(id?: string | null): FontPair {
  return FONT_PAIRS.find((f) => f.id === id) ?? FONT_PAIRS[0];
}
