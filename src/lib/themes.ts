export type ThemeId = "ember" | "frost" | "tome" | "shadow" | "druid" | "custom";

export type FontPair = { id: string; heading: string; body: string; label: string };

export const FONT_PAIRS: FontPair[] = [
  { id: "cinzel-alegreya",  heading: "Cinzel",               body: "Alegreya",        label: "Cinzel · Alegreya (easy to read)" },
  { id: "uncial-fell",      heading: "Uncial Antiqua",       body: "IM Fell English", label: "Uncial · IM Fell" },
  { id: "cinzel-raleway",   heading: "Cinzel Decorative",    body: "Raleway",         label: "Cinzel Decorative · Raleway" },
  { id: "fraktur-lora",     heading: "UnifrakturMaguntia",   body: "Lora",            label: "UnifrakturMaguntia · Lora" },
  { id: "cinzel-crimson",   heading: "Cinzel",               body: "Crimson Text",    label: "Cinzel · Crimson Text" },
  { id: "philosopher-merri",heading: "Philosopher",          body: "Merriweather",    label: "Philosopher · Merriweather" },
  { id: "playfair-lato",    heading: "Playfair Display",     body: "Lato",            label: "Playfair · Lato" },
  { id: "cormorant-nunito", heading: "Cormorant Garamond",   body: "Nunito",          label: "Cormorant · Nunito" },
  { id: "ebgaramond-inter", heading: "EB Garamond",          body: "Inter",           label: "EB Garamond · Inter" },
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
  { id: "ember",  name: "Fire & Ember",  swatches: ["#100b03","#ff6a00","#ffb830","#c43030"], description: "Dark forge, glowing embers.",   fontPairId: "cinzel-alegreya" },
  { id: "frost",  name: "Arcane Frost",  swatches: ["#050d1a","#0a1628","#4dd9ff","#c8f0ff"], description: "Icy magic under midnight.",     fontPairId: "cinzel-raleway" },
  { id: "tome",   name: "Ancient Tome",  swatches: ["#2a1f0e","#c8960a","#3a6b35","#2d1a06"], description: "Sepia parchment, aged ink.",    fontPairId: "fraktur-lora" },
  { id: "shadow", name: "Shadow Rogue",  swatches: ["#0a0010","#9b30ff","#c87dff","#e8d5ff"], description: "Dark purple assassin's mark.",  fontPairId: "cinzel-crimson" },
  { id: "druid",  name: "Nature Druid",  swatches: ["#070f05","#4caf50","#a5d6a7","#dcedc8"], description: "Forest breath, moss and moon.", fontPairId: "philosopher-merri" },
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

/**
 * One Google Fonts stylesheet with every pair above, so each theme's fonts
 * actually load (before, only Uncial Antiqua and IM Fell English did).
 * Browsers only download the font files a page really uses.
 */
export const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?" +
  [
    "family=Alegreya:ital,wght@0,400;0,500;0,700;1,400",
    "family=Cinzel:wght@400;600;700",
    "family=Cinzel+Decorative:wght@400;700",
    "family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500",
    "family=Crimson+Text:ital,wght@0,400;0,600;1,400",
    "family=EB+Garamond:ital,wght@0,400;0,600;1,400",
    "family=IM+Fell+English:ital@0;1",
    "family=Inter:wght@400;600",
    "family=Lato:ital,wght@0,400;0,700;1,400",
    "family=Lora:ital,wght@0,400;0,600;1,400",
    "family=Merriweather:ital,wght@0,400;0,700;1,400",
    "family=Nunito:ital,wght@0,400;0,700;1,400",
    "family=Philosopher:ital,wght@0,400;0,700;1,400",
    "family=Playfair+Display:wght@400;700",
    "family=Raleway:ital,wght@0,400;0,600;1,400",
    "family=Uncial+Antiqua",
    "family=UnifrakturMaguntia",
  ].join("&") +
  "&display=swap";

export function fontPair(id?: string | null): FontPair {
  return FONT_PAIRS.find((f) => f.id === id) ?? FONT_PAIRS[0];
}
