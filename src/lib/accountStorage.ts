/**
 * Small saved things that used to live on one device only (what you've read in
 * the chat, handouts seen, the DM's session timer and spotlight, the travel
 * planner, crafting recipes, hidden sheet checklists). They now follow the
 * account: the browser keeps a copy in localStorage so reads stay instant, and
 * every write is also sent to the user_state table.
 *
 * Only keys that start with one of SYNCED_PREFIXES go to the account. Everything
 * else (text size, dice skins, which side of the app is open) stays per device.
 */
// The client is loaded only when something is sent, so pure helpers that use
// getItem/setItem stay free of it (and stay easy to test).
async function client(): Promise<any> {
  const mod = await import("@/integrations/supabase/client");
  return mod.supabase as any;
}

export const SYNCED_PREFIXES = [
  "ember-handouts-seen-",
  "ember:recipes:",
  "ember:craftlog:",
  "ember:craftbonus:",
  "ember:session-timer:",
  "ember:spotlight:",
  "ember:travel:",
  "lobby-seen:",
  "ember:chat-seen:",
  "ember-codex.sheet-check-hidden.",
] as const;

export const SCOPE = "device";
const PENDING_KEY = "ember:acct-pending";
const MAX_VALUE = 60_000;

export function isSyncedKey(key: string): boolean {
  return key.length <= 200 && SYNCED_PREFIXES.some((p) => key.startsWith(p));
}

let userId: string | null = null;
let disabled = false; // the table isn't there yet (before the database update)
let timer: ReturnType<typeof setTimeout> | null = null;

function ls(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readPending(): Set<string> {
  try {
    const raw = ls()?.getItem(PENDING_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(arr) ? arr.filter((k): k is string => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

function writePending(keys: Set<string>) {
  try {
    if (keys.size) ls()?.setItem(PENDING_KEY, JSON.stringify([...keys]));
    else ls()?.removeItem(PENDING_KEY);
  } catch {
    /* private mode */
  }
}

function missingTable(err: { code?: string; message?: string } | null | undefined) {
  const m = err?.message ?? "";
  return (
    err?.code === "42P01" ||
    err?.code === "PGRST205" ||
    (/user_state/.test(m) && /not find|does not exist/.test(m))
  );
}

/** Same as localStorage.getItem. */
export function getItem(key: string): string | null {
  try {
    return ls()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Same as localStorage.setItem, and the value is also saved to the account. */
export function setItem(key: string, value: string) {
  try {
    ls()?.setItem(key, value);
  } catch {
    /* storage full or blocked: the account copy still gets it */
  }
  if (!isSyncedKey(key)) return;
  const pending = readPending();
  pending.add(key);
  writePending(pending);
  schedulePush();
}

function schedulePush(delay = 800) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, delay);
}

/** Send everything written since the last send. Safe to call any time. */
export async function flush(): Promise<void> {
  if (!userId || disabled) return;
  const pending = readPending();
  if (!pending.size) return;
  const rows: { user_id: string; scope: string; key: string; value: string; updated_at: string }[] =
    [];
  const now = new Date().toISOString();
  const gone: string[] = [];
  for (const key of pending) {
    const v = getItem(key);
    if (v == null) gone.push(key);
    else if (v.length <= MAX_VALUE)
      rows.push({ user_id: userId, scope: SCOPE, key, value: v, updated_at: now });
  }
  const sentFor = userId;
  const db = await client();
  if (rows.length) {
    const { error } = await db.from("user_state").upsert(rows, { onConflict: "user_id,scope,key" });
    if (error) {
      if (missingTable(error)) disabled = true;
      return; // keep them pending; the next write or sign-in tries again
    }
  }
  if (gone.length) {
    await db.from("user_state").delete().eq("user_id", sentFor).eq("scope", SCOPE).in("key", gone);
  }
  if (sentFor !== userId) return;
  const left = readPending();
  for (const r of rows) if (getItem(r.key) === r.value) left.delete(r.key);
  for (const k of gone) left.delete(k);
  writePending(left);
}

/**
 * After sign-in: copy the account's saved values into this browser (the account
 * wins, except for keys changed here and not sent yet), then send anything this
 * browser has that the account doesn't. Gives up quietly after `timeoutMs`.
 */
export async function pullAccountStorage(uid: string, timeoutMs = 2500): Promise<void> {
  userId = uid;
  if (disabled) return;
  const work = (async () => {
    const db = await client();
    const { data, error } = await db
      .from("user_state")
      .select("key,value")
      .eq("user_id", uid)
      .eq("scope", SCOPE)
      .limit(1000);
    if (error) {
      if (missingTable(error)) disabled = true;
      return;
    }
    const pending = readPending();
    const have = new Set<string>();
    for (const row of (data ?? []) as { key: string; value: unknown }[]) {
      if (!isSyncedKey(row.key)) continue;
      have.add(row.key);
      if (pending.has(row.key)) continue;
      const v = typeof row.value === "string" ? row.value : JSON.stringify(row.value);
      try {
        ls()?.setItem(row.key, v);
      } catch {
        /* full */
      }
    }
    // First time on this account: send what this browser already had.
    const store = ls();
    if (store) {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && isSyncedKey(k) && !have.has(k)) pending.add(k);
      }
    }
    writePending(pending);
    if (pending.size) schedulePush(50);
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, timeoutMs))]);
}

/** Before sign-out: send what's left, then remove the synced copies from this browser. */
export async function signOutAccountStorage(timeoutMs = 1500): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  await Promise.race([flush(), new Promise((r) => setTimeout(r, timeoutMs))]);
  clearLocalCopies();
}

/** Remove this account's copies from the browser (they stay in the account). */
export function clearLocalCopies() {
  userId = null;
  const store = ls();
  if (!store) return;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && (isSyncedKey(k) || k === PENDING_KEY)) keys.push(k);
  }
  for (const k of keys) {
    try {
      store.removeItem(k);
    } catch {
      /* ignore */
    }
  }
}

/** For tests. */
export function _resetForTests() {
  userId = null;
  disabled = false;
  if (timer) clearTimeout(timer);
  timer = null;
}
