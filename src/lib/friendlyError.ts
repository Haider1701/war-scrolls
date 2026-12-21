// Turn a database or network error into a short message a player can act on,
// so screens don't show raw codes like "42501" or "new row violates row-level security".

type ErrLike = { code?: unknown; message?: unknown; status?: unknown } | null | undefined;

export function friendlyError(err: unknown, action = "save that"): string {
  const e = (err && typeof err === "object" ? err : { message: String(err ?? "") }) as Exclude<
    ErrLike,
    null | undefined
  >;
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message : "";

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return `You're offline, so I couldn't ${action}. Reconnect and try again.`;
  }
  if (/failed to fetch|network ?error|load failed|fetch failed|timeout/i.test(msg)) {
    return `Couldn't reach the server to ${action}. Check your connection and try again.`;
  }
  if (
    code === "42501" ||
    /row-level security|permission denied/i.test(msg) ||
    e.status === 401 ||
    e.status === 403
  ) {
    return `You don't have permission to ${action}.`;
  }
  if (code === "23514" || code === "22P02" || code === "22003")
    return "One of those values isn't allowed. Check it and try again.";
  if (code === "23505") return "That already exists.";
  if (code === "23503") return "That item no longer exists. Refresh and try again.";
  // Messages raised on purpose by our own database functions are already written for players.
  if (code === "P0001" && msg && msg.length <= 160) return msg;
  return `Something went wrong, so I couldn't ${action}. Try again in a moment.`;
}
