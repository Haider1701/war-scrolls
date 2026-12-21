import { normalize } from "@/lib/search";

/**
 * After a search jumps to a page, scroll to the field or line that holds the
 * picked item and glow it briefly. Best effort: pages load their rows
 * themselves, so it waits a moment and tries a few times.
 */
export function revealSearchHit(title: string, rootId = "journal-page", tries = 6) {
  const want = normalize(title.trim());
  if (!want || typeof document === "undefined") return;
  const attempt = (left: number) => {
    const page = document.getElementById(rootId);
    const el = page ? findMatch(page, want) : null;
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.classList.add("j-search-flash");
      window.setTimeout(() => el.classList.remove("j-search-flash"), 1800);
      return;
    }
    if (left > 0) window.setTimeout(() => attempt(left - 1), 250);
  };
  window.setTimeout(() => attempt(tries), 300);
}

function findMatch(root: HTMLElement, want: string): HTMLElement | null {
  for (const f of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input, textarea",
  )) {
    if (normalize(f.value || "").trim() === want) return f;
  }
  for (const el of root.querySelectorAll<HTMLElement>(
    "h1, h2, h3, h4, h5, button, [data-search-title]",
  )) {
    if (normalize(el.textContent || "").trim() === want) return el;
  }
  return null;
}
