/**
 * One place for the site's address, name and search text, so every page,
 * robots.txt and sitemap.xml agree. Moving to a custom domain? Change SITE_URL
 * here and the two address lines in public/robots.txt and public/sitemap.xml.
 * See docs/SEO.md.
 */
export const SITE_URL = "https://war-scrolls.lovable.app";
export const SITE_NAME = "Ember Chronicle";

export const SITE_TITLE = "Ember Chronicle: Free D&D Character Journal and DM Tools";
/** About 150 characters, so Google shows it whole. */
export const SITE_DESCRIPTION =
  "A free dark-fantasy D&D journal for players and Dungeon Masters: character sheets, spells, dice, campaigns, maps, a live table and party chat.";

/** The picture shown when the site is shared. Best at 1200×630. */
export const SITE_IMAGE =
  "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/dee4d4a6-cb41-4236-9da6-d5ae4484165f/id-preview-78168b69--a3d6a824-05eb-47e1-b6fc-b8c53439ea0a.lovable.app-1782747667146.png";

/** Full address of a path on this site, for canonical links and og:url. */
export function absoluteUrl(path = "/"): string {
  return SITE_URL + (path.startsWith("/") ? path : "/" + path);
}

/**
 * Meta and link tags for one public page. Spread `meta` and `links` into a
 * route's head(). Private or sign-in-only screens should use noindexMeta instead.
 */
export function pageSeo({
  title = SITE_TITLE,
  description = SITE_DESCRIPTION,
  path = "/",
  image = SITE_IMAGE,
}: { title?: string; description?: string; path?: string; image?: string } = {}) {
  const url = absoluteUrl(path);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:image", content: image },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: image },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/** For pages that must stay out of search results (sign-in-only, private, errors). */
export const noindexMeta = { name: "robots", content: "noindex, nofollow" };

/** Structured data that tells Google what the site is. */
export function siteJsonLd(): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": SITE_URL + "/#website",
        name: SITE_NAME,
        url: SITE_URL + "/",
        description: SITE_DESCRIPTION,
        inLanguage: "en",
      },
      {
        "@type": "WebApplication",
        "@id": SITE_URL + "/#app",
        name: SITE_NAME,
        url: SITE_URL + "/",
        description: SITE_DESCRIPTION,
        applicationCategory: "GameApplication",
        applicationSubCategory: "Tabletop role-playing game companion",
        operatingSystem: "Any (web browser)",
        browserRequirements: "Requires JavaScript",
        image: SITE_IMAGE,
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        featureList: [
          "D&D character sheets and journal",
          "Spells, gear, HP and conditions",
          "3D dice roller",
          "Campaign manager for Dungeon Masters",
          "Map builder and live table with tokens and fog",
          "Party chat and voice rooms",
        ],
      },
    ],
  }).replace(/</g, "\\u003c");
}
