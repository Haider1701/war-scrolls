// Invite links look like `/?join=ABC123`. The code is kept in localStorage so it
// survives signing in and creating a first character, then the Campaigns panel
// picks it up and shows the join preview.

const KEY = "ember-codex.pending-join";
const CODE_RE = /^[A-Z0-9]{4,12}$/;

/** Read `?join=` from the current URL, remember it, and remove it from the address bar. */
export function capturePendingJoin(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const raw = url.searchParams.get("join");
  if (raw === null) return;
  const code = raw.trim().toUpperCase();
  if (CODE_RE.test(code)) window.localStorage.setItem(KEY, code);
  url.searchParams.delete("join");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}

export function peekPendingJoin(): string | null {
  if (typeof window === "undefined") return null;
  const code = window.localStorage.getItem(KEY);
  return code && CODE_RE.test(code) ? code : null;
}

export function clearPendingJoin(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}
