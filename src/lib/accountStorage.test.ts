import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-ignore bun's own test module has no type file in this project
import { mock } from "bun:test";

// A tiny localStorage and a fake user_state table, so the sync logic can be
// checked without a browser or a database.
class MemStore {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
}
const store = new MemStore();
const w = ((globalThis as any).window ??= { dispatchEvent: () => true });
Object.defineProperty(w, "localStorage", { value: store, configurable: true, writable: true });

type Row = { user_id: string; scope: string; key: string; value: string };
let table: Row[] = [];
let failWith: { code?: string; message?: string } | null = null;
let upserts = 0;

function query() {
  const filters: [string, unknown][] = [];
  let inKeys: string[] | null = null;
  let mode: "select" | "delete" = "select";
  const run = () => {
    if (failWith) return { data: null, error: failWith };
    const hit = table.filter(
      (r) => filters.every(([c, v]) => (r as any)[c] === v) && (!inKeys || inKeys.includes(r.key)),
    );
    if (mode === "delete") {
      table = table.filter((r) => !hit.includes(r));
      return { data: null, error: null };
    }
    return { data: hit.map((r) => ({ key: r.key, value: r.value })), error: null };
  };
  const q: any = {
    select() {
      mode = "select";
      return q;
    },
    delete() {
      mode = "delete";
      return q;
    },
    eq(c: string, v: unknown) {
      filters.push([c, v]);
      return q;
    },
    in(_c: string, v: string[]) {
      inKeys = v;
      return q;
    },
    limit() {
      return q;
    },
    upsert(rows: Row[]) {
      upserts++;
      if (failWith) return Promise.resolve({ error: failWith });
      for (const r of rows) {
        table = table.filter(
          (t) => !(t.user_id === r.user_id && t.scope === r.scope && t.key === r.key),
        );
        table.push({ user_id: r.user_id, scope: r.scope, key: r.key, value: r.value });
      }
      return Promise.resolve({ error: null });
    },
    then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) {
      return Promise.resolve(run()).then(ok, bad);
    },
  };
  return q;
}
mock.module("@/integrations/supabase/client", () => ({ supabase: { from: () => query() } }));

const acct = await import("./accountStorage");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  store.clear();
  table = [];
  failWith = null;
  upserts = 0;
  acct._resetForTests();
});
afterEach(() => acct._resetForTests());

describe("account storage", () => {
  it("only sends the listed kinds of keys", () => {
    expect(acct.isSyncedKey("ember:chat-seen:abc")).toBe(true);
    expect(acct.isSyncedKey("ember-handouts-seen-xyz")).toBe(true);
    expect(acct.isSyncedKey("ember:text-size")).toBe(false);
    expect(acct.isSyncedKey("ember:chat-seen:" + "x".repeat(300))).toBe(false);
  });

  it("keeps per-device keys local and marks synced keys to send", () => {
    acct.setItem("ember:text-size", "lg");
    acct.setItem("lobby-seen:c1", "2026-12-17");
    expect(store.getItem("ember:text-size")).toBe("lg");
    expect(JSON.parse(store.getItem("ember:acct-pending")!)).toEqual(["lobby-seen:c1"]);
  });

  it("sends pending keys to the account and clears the list", async () => {
    await acct.pullAccountStorage("u1");
    acct.setItem("ember:travel:c1", '{"days":3}');
    await acct.flush();
    expect(table).toEqual([
      { user_id: "u1", scope: "device", key: "ember:travel:c1", value: '{"days":3}' },
    ]);
    expect(store.getItem("ember:acct-pending")).toBeNull();
  });

  it("brings the account's values to a new device, and keeps unsent local edits", async () => {
    table = [
      { user_id: "u1", scope: "device", key: "ember:spotlight:c1", value: "from-account" },
      { user_id: "u1", scope: "device", key: "ember:recipes:c1", value: "old" },
      { user_id: "u2", scope: "device", key: "ember:spotlight:c1", value: "someone else" },
    ];
    store.setItem("ember:recipes:c1", "new here");
    store.setItem("ember:acct-pending", JSON.stringify(["ember:recipes:c1"]));
    await acct.pullAccountStorage("u1");
    expect(store.getItem("ember:spotlight:c1")).toBe("from-account");
    expect(store.getItem("ember:recipes:c1")).toBe("new here");
    await sleep(80);
    expect(table.find((r) => r.user_id === "u1" && r.key === "ember:recipes:c1")?.value).toBe(
      "new here",
    );
  });

  it("sends what this browser had before the first sign-in", async () => {
    store.setItem("ember:chat-seen:c9", "2026-12-01");
    await acct.pullAccountStorage("u1");
    await sleep(80);
    expect(table.map((r) => r.key)).toContain("ember:chat-seen:c9");
  });

  it("removes a key from the account when it is removed here", async () => {
    table = [{ user_id: "u1", scope: "device", key: "ember:craftlog:c1", value: "x" }];
    await acct.pullAccountStorage("u1");
    store.removeItem("ember:craftlog:c1");
    store.setItem("ember:acct-pending", JSON.stringify(["ember:craftlog:c1"]));
    await acct.flush();
    expect(table).toEqual([]);
  });

  it("stops trying when the table isn't there yet", async () => {
    failWith = { code: "PGRST205", message: "Could not find the table 'public.user_state'" };
    await acct.pullAccountStorage("u1");
    acct.setItem("ember:travel:c1", "1");
    await acct.flush();
    expect(upserts).toBe(0);
    expect(store.getItem("ember:travel:c1")).toBe("1");
  });

  it("keeps values pending when sending fails for another reason", async () => {
    await acct.pullAccountStorage("u1");
    failWith = { code: "08006", message: "network" };
    acct.setItem("ember:travel:c1", "1");
    await acct.flush();
    expect(JSON.parse(store.getItem("ember:acct-pending")!)).toEqual(["ember:travel:c1"]);
  });

  it("sends, then clears synced copies on sign-out", async () => {
    await acct.pullAccountStorage("u1");
    acct.setItem("ember:session-timer:c1", "{}");
    store.setItem("ember:text-size", "lg");
    await acct.signOutAccountStorage();
    expect(table.map((r) => r.key)).toEqual(["ember:session-timer:c1"]);
    expect(store.getItem("ember:session-timer:c1")).toBeNull();
    expect(store.getItem("ember:text-size")).toBe("lg");
  });
});
