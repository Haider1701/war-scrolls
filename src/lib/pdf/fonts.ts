import { fontPair, THEMES, type CustomTheme, type ThemeId } from "../themes";

/** Maps a Google font family to a Fontsource CDN slug. */
const SLUG = (family: string) => family.toLowerCase().replace(/\s+/g, "-");

type Weight = 400 | 700;
type Style = "normal" | "italic";

/**
 * Fontsource CDN file for one weight and style. Pinned to major version 5:
 * version 6 (Dec 2026) stopped shipping .woff files, so the unpinned address
 * started to 404 for some weights and not others.
 */
export const fontUrl = (family: string, weight: Weight, style: Style = "normal") =>
  `https://cdn.jsdelivr.net/npm/@fontsource/${SLUG(family)}@5/files/${SLUG(family)}-latin-${weight}-${style}.woff`;

export type PdfFonts = { heading: string; body: string };

const FALLBACK: PdfFonts = { heading: "Times-Bold", body: "Times-Roman" };
export const fallbackFonts = FALLBACK;

const registered = new Map<string, boolean>();

function headingBodyFamilies(theme?: ThemeId | null, custom?: CustomTheme | null) {
  const id =
    theme === "custom"
      ? custom?.fontPairId
      : THEMES.find((t) => t.id === (theme ?? "ember"))?.fontPairId;
  return fontPair(id);
}

type Source = { src: string; fontWeight: Weight; fontStyle: Style };

/**
 * Every weight/style pair the sheet can ask for (400/700, normal/italic),
 * each pointing at the closest file that exists. The PDF uses italic text,
 * and a family registered without an italic source makes react-pdf throw
 * "Could not resolve font … fontStyle italic", which broke every export.
 */
export function fontSources(family: string, available: (url: string) => boolean): Source[] | null {
  const pick = (...urls: string[]) => urls.find(available) ?? null;
  const regular = pick(fontUrl(family, 400));
  if (!regular) return null;
  const bold = pick(fontUrl(family, 700)) ?? regular;
  const italic = pick(fontUrl(family, 400, "italic")) ?? regular;
  const boldItalic = pick(fontUrl(family, 700, "italic"), fontUrl(family, 400, "italic"), fontUrl(family, 700)) ?? regular;
  return [
    { src: regular, fontWeight: 400, fontStyle: "normal" },
    { src: italic, fontWeight: 400, fontStyle: "italic" },
    { src: bold, fontWeight: 700, fontStyle: "normal" },
    { src: boldItalic, fontWeight: 700, fontStyle: "italic" },
  ];
}

async function exists(url: string) {
  return fetch(url, { method: "HEAD" }).then((r) => r.ok).catch(() => false);
}

/** Attempts to register the character's themed fonts; silently falls back to built-ins. */
export async function registerThemeFonts(
  theme?: ThemeId | null,
  custom?: CustomTheme | null,
): Promise<PdfFonts> {
  const pair = headingBodyFamilies(theme, custom);
  try {
    const { Font } = await import("@react-pdf/renderer");
    const out: PdfFonts = { ...FALLBACK };

    for (const [key, family] of [
      ["heading", pair.heading],
      ["body", pair.body],
    ] as const) {
      try {
        if (!registered.get(family)) {
          const urls = [
            fontUrl(family, 400), fontUrl(family, 700),
            fontUrl(family, 400, "italic"), fontUrl(family, 700, "italic"),
          ];
          const ok = new Set<string>();
          await Promise.all(urls.map(async (u) => { if (await exists(u)) ok.add(u); }));
          const sources = fontSources(family, (u) => ok.has(u));
          if (!sources) throw new Error("font not available");
          Font.register({ family, fonts: sources as any });
          registered.set(family, true);
        }
        out[key] = family;
      } catch {
        /* keep fallback for this slot */
      }
    }
    return out;
  } catch {
    return FALLBACK;
  }
}
