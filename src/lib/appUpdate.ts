/**
 * Spot a newly published build while the app is already open.
 * Each build's main script has a new hashed name (/assets/index-AbC123.js), and every page
 * the server sends links it. So the open tab compares the script it booted with against the
 * one the server links now; when they differ, a new version is out.
 */

const ENTRY_RE = /<script[^>]*\bsrc=["']([^"']*\/assets\/[^"']+\.m?js)["'][^>]*>/gi;

/** The main script a page loads, or null when it can't be found. */
export function findEntryScript(html: string): string | null {
  ENTRY_RE.lastIndex = 0;
  let first: string | null = null;
  for (let m = ENTRY_RE.exec(html); m; m = ENTRY_RE.exec(html)) {
    const path = toPath(m[1]);
    if (/\/assets\/index-[^/]+\.m?js$/.test(path)) return path;
    first ??= path;
  }
  return first;
}

/** Keep only the path, so "https://site/assets/x.js" and "/assets/x.js" compare equal. */
export function toPath(src: string): string {
  try {
    return new URL(src, "https://x.invalid").pathname;
  } catch {
    return src;
  }
}

/** True only when both builds are known and differ; unknown never counts as new. */
export function isNewBuild(current: string | null, latest: string | null): boolean {
  if (!current || !latest) return false;
  return toPath(current) !== toPath(latest);
}

/** Read the entry script this tab booted with, from the page that is open now. */
export function currentEntryScript(doc: Document): string | null {
  const scripts = Array.from(doc.querySelectorAll<HTMLScriptElement>("script[src]"))
    .map((s) => s.getAttribute("src") ?? "")
    .filter((src) => src.includes("/assets/"));
  return findEntryScript(
    scripts.map((src) => `<script type="module" src="${src}"></script>`).join(""),
  );
}

/** How often to look for a new build while the app stays open. */
export const UPDATE_CHECK_MS = 5 * 60 * 1000;
