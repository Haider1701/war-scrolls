# SEO checklist

Ember Chronicle is a TanStack Start app with server rendering. Search engines and
link previews (WhatsApp, Discord, X) read the HTML the server sends, so what's in
that first HTML is what gets indexed. Use this list whenever you add a page or change
the landing page.

## Where things live

| What | File |
| --- | --- |
| Site address, name, title, description, share image | `src/lib/seo.ts` |
| Site-wide head tags and JSON-LD | `src/routes/__root.tsx` |
| Home page head (canonical) | `src/routes/index.tsx` (`pageSeo({ path: "/" })`) |
| Crawl rules | `public/robots.txt` |
| Page list for Google | `public/sitemap.xml` |
| App name and icons | `public/manifest.webmanifest`, `public/icons/` |

## Every new public page (a route anyone can open without signing in)

- [ ] Give it `head: () => pageSeo({ title, description, path })` from `src/lib/seo.ts`.
      Title under about 60 characters, description about 120 to 155, both unique.
- [ ] `path` is the page's own address, so it gets its own canonical link.
- [ ] Add its address to `public/sitemap.xml` and update `<lastmod>`.
- [ ] Exactly one `<h1>`, then `<h2>`/`<h3>` in order.
- [ ] The page's main text renders on the server. Don't hide it behind a
      "loading" state that waits for the sign-in check (see the boot screen in
      `src/routes/index.tsx`).
- [ ] Every `<img>` has a real `alt` (or `alt=""` if it's only decoration).
- [ ] Links between pages are real `<a href>` / `<Link>`, not only buttons.

## Every private page (needs sign-in, or shows one person's data)

- [ ] Add `noindexMeta` from `src/lib/seo.ts` to its head meta.
- [ ] Keep it out of `public/sitemap.xml`.
- [ ] If it lives under its own path prefix, add a `Disallow:` line in `public/robots.txt`.
- [ ] Never put a player's or campaign's private data in titles, descriptions or share cards.

## API routes

- `/api/*` is blocked in `robots.txt`. New API routes go under `src/routes/api/`.

## Landing page and speed

- [ ] Keep the welcome page's main text and both calls to action in the first HTML.
- [ ] Big media (the intro video) keeps its `poster` so the page paints fast.
- [ ] New fonts load with `&display=swap` (see `fontsUrl` in `src/lib/themes.ts`).
- [ ] Heavy screens stay lazy-loaded (`lazyNamed` in `src/routes/index.tsx`).

## Moving to a custom domain

1. Change `SITE_URL` in `src/lib/seo.ts`.
2. Change the address in `public/robots.txt` (Sitemap line) and every `<loc>` in `public/sitemap.xml`.
3. Add the new domain in Google Search Console and submit the sitemap again.

## Checks after publishing

- View the page source of the live site (not the inspector): the title, description,
  canonical link, JSON-LD and the welcome page text should all be there.
- `https://<site>/robots.txt` and `https://<site>/sitemap.xml` open as plain files.
- Google's Rich Results Test and URL Inspection (Search Console) show the page as indexable.
- A share preview (paste the link in Discord or WhatsApp) shows the right title and picture.
