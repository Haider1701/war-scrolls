/**
 * The guest's database: a small stand-in for the Supabase client that keeps every
 * table in this browser's storage. It understands the parts of the query builder the
 * app uses (select, insert, update, upsert, delete, eq, in, order, limit, single, …),
 * so the journal, sheets, dice and the sample campaign work without an account.
 *
 * Nothing here talks to the server. Things that need other people, the server or
 * money (chat, invites, AI, uploads, sharing) answer with a "needs an account" error
 * and show the sign-up prompt.
 */
import { GUEST_DEFAULTS } from "./guestDefaults";
import {
  ACCOUNT_FEATURES,
  GUEST_LIMITS,
  GUEST_USER,
  GUEST_USER_ID,
  requireAccount,
  type AccountFeature,
} from "./guest";

export type Row = Record<string, any>;
export type Tables = Record<string, Row[]>;
export type GuestStore = { load(): Tables; save(t: Tables): void; clear(): void };

export const GUEST_DB_KEY = "ember-codex.guest-db";

/**
 * List columns (Postgres arrays, default '{}') that older guest data saved as
 * an empty object {}. Screens call .includes/.filter on these and crashed.
 */
export const GUEST_LIST_COLUMNS: Record<string, string[]> = {
  characters: ["status_conditions"],
  combat_combatants: ["status_conditions"],
  party_status: ["status_conditions"],
  battle_tokens: ["conditions"],
  campaign_rewards: ["character_names", "leveled"],
  campaign_rolls: ["dice"],
  campaign_random_tables: ["entries"],
};

/** Turn a non-list value in a list column back into an empty list, in place. */
export function repairGuestTables(t: Tables): Tables {
  for (const [table, cols] of Object.entries(GUEST_LIST_COLUMNS)) {
    for (const row of t[table] ?? []) {
      for (const col of cols) {
        if (col in row && !Array.isArray(row[col])) row[col] = [];
      }
    }
  }
  return t;
}

export function localGuestStore(key = GUEST_DB_KEY): GuestStore {
  let cache: Tables | null = null;
  return {
    load() {
      if (cache) return cache;
      try {
        const raw = typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
        cache = raw ? repairGuestTables(JSON.parse(raw) as Tables) : {};
      } catch {
        cache = {};
      }
      return cache;
    },
    save(t) {
      cache = t;
      try {
        window.localStorage.setItem(key, JSON.stringify(t));
      } catch {
        /* storage full or blocked: keep the copy in memory for this visit */
      }
    },
    clear() {
      cache = {};
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    },
  };
}

export function memoryGuestStore(initial: Tables = {}): GuestStore {
  let t: Tables = initial;
  return {
    load: () => t,
    save: (n) => {
      t = n;
    },
    clear: () => {
      t = {};
    },
  };
}

/** Writes a guest can't make on this device, and the reason shown on the prompt. */
export const BLOCKED_TABLES: Record<string, AccountFeature> = {
  campaign_members: "join",
  campaign_access_codes: "join",
  campaign_co_dms: "join",
  campaign_spectators: "join",
  campaign_session_polls: "join",
  campaign_session_votes: "join",
  campaign_chat_messages: "chat",
  campaign_chat_channels: "chat",
  campaign_chat_reactions: "chat",
  campaign_whispers: "chat",
  campaign_presence: "chat",
  campaign_live_sessions: "chat",
  campaign_live_sounds: "chat",
  campaign_party_pings: "chat",
  voice_signals: "chat",
  battle_pings: "chat",
  campaign_discord: "discord",
  campaign_rolls: "share",
  campaign_roll_requests: "share",
  campaign_roll_answers: "share",
  character_sheet_reviews: "share",
  character_images: "upload",
  ai_usage: "ai",
  ai_backstory_usage: "ai",
  ai_portrait_usage: "ai",
  verified_accounts: "share",
};

/** Database functions that only read: a guest gets an empty answer, with no prompt. */
const EMPTY_LIST_RPCS = new Set([
  "campaign_chat_people",
  "party_view",
  "campaign_party_list",
  "chat_presence",
  "my_spectated_campaigns",
  "my_sheet_reviews",
  "campaign_sheet_reviews",
  "campaign_helpers",
  "campaign_party_progress",
  "handout_puzzles",
  "player_sight_walls",
]);
const EMPTY_VALUE_RPCS = new Set([
  "player_battle_view",
  "player_combat_view",
  "spectator_view",
  "preview_campaign",
  "campaign_discord_target",
  "campaign_discord_status",
  "mark_whispers_read",
]);
const RPC_FEATURES: Record<string, AccountFeature> = {
  consume_dm_ai_usage: "ai",
  consume_portrait_generation: "ai",
  refund_portrait_generation: "ai",
  set_campaign_discord: "discord",
  clear_campaign_discord: "discord",
  join_campaign: "join",
  use_campaign_code: "join",
  set_campaign_code: "join",
  claim_legacy: "join",
  share_roll: "share",
  open_roll_request: "share",
  answer_roll_request: "share",
  dm_review_sheet: "share",
  dm_fix_sheet: "share",
  review_homebrew: "share",
  reveal_dm_roll: "share",
  share_battle_map: "share",
  edit_chat_message: "chat",
  send_safety_signal: "chat",
  live_session_action: "chat",
  ping_battle_map: "chat",
};

export function guestError(feature: AccountFeature) {
  return {
    message: `Make a free account to use this: ${ACCOUNT_FEATURES[feature]}.`,
    code: "GUEST",
    details: feature,
    hint: "",
  };
}

const uuid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

function cmp(a: any, b: any): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

/** Splits "a, b, rel(x, y)" at top-level commas. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

type Embed = { as: string; table: string; cols: string };
function parseEmbeds(cols: string): Embed[] {
  return splitTop(cols)
    .map((part) => part.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/s))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ as: m[1] ?? m[2], table: m[2], cols: m[3] }));
}

const singular = (t: string) => t.replace(/ies$/, "y").replace(/s$/, "");

type Filter = (r: Row) => boolean;
type Result = { data: any; error: any; count: number | null; status: number; statusText: string };

export class GuestQuery implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: any = null;
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean; nullsFirst?: boolean }[] = [];
  private limitN: number | null = null;
  private offsetN = 0;
  private one: "single" | "maybe" | null = null;
  private returning = false;
  private cols = "*";
  private countWanted = false;
  private head = false;
  private conflict = "id";
  private ignoreDuplicates = false;

  constructor(
    private db: GuestDb,
    private table: string,
  ) {}

  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    if (this.op !== "select") this.returning = true;
    this.cols = cols || "*";
    this.countWanted = !!opts?.count;
    this.head = !!opts?.head;
    return this;
  }
  insert(rows: any) {
    this.op = "insert";
    this.payload = rows;
    return this;
  }
  update(patch: any) {
    this.op = "update";
    this.payload = patch;
    return this;
  }
  upsert(rows: any, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = rows;
    if (opts?.onConflict) this.conflict = opts.onConflict;
    this.ignoreDuplicates = !!opts?.ignoreDuplicates;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, v: unknown) {
    this.filters.push((r) => same(r[col], v));
    return this;
  }
  neq(col: string, v: unknown) {
    this.filters.push((r) => !same(r[col], v));
    return this;
  }
  gt(col: string, v: unknown) {
    this.filters.push((r) => r[col] != null && cmp(r[col], v) > 0);
    return this;
  }
  gte(col: string, v: unknown) {
    this.filters.push((r) => r[col] != null && cmp(r[col], v) >= 0);
    return this;
  }
  lt(col: string, v: unknown) {
    this.filters.push((r) => r[col] != null && cmp(r[col], v) < 0);
    return this;
  }
  lte(col: string, v: unknown) {
    this.filters.push((r) => r[col] != null && cmp(r[col], v) <= 0);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => (vs ?? []).some((v) => same(r[col], v)));
    return this;
  }
  is(col: string, v: unknown) {
    this.filters.push((r) => (v === null ? r[col] == null : r[col] === v));
    return this;
  }
  not(col: string, op: string, v: unknown) {
    if (op === "is") this.filters.push((r) => (v === null ? r[col] != null : r[col] !== v));
    else if (op === "eq") this.filters.push((r) => !same(r[col], v));
    else if (op === "in") {
      const list = String(v)
        .replace(/^\(|\)$/g, "")
        .split(",")
        .map((s) => s.trim().replace(/^"|"$/g, ""));
      this.filters.push((r) => !list.some((x) => same(r[col], x)));
    }
    return this;
  }
  match(obj: Row) {
    for (const [k, v] of Object.entries(obj ?? {})) this.eq(k, v);
    return this;
  }
  ilike(col: string, pattern: string) {
    const re = new RegExp(
      "^" +
        String(pattern)
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/%/g, ".*")
          .replace(/_/g, ".") +
        "$",
      "i",
    );
    this.filters.push((r) => re.test(String(r[col] ?? "")));
    return this;
  }
  like(col: string, pattern: string) {
    return this.ilike(col, pattern);
  }
  contains(col: string, v: unknown) {
    this.filters.push((r) => {
      const cur = r[col];
      if (Array.isArray(v))
        return Array.isArray(cur) && v.every((x) => cur.some((c: unknown) => same(c, x)));
      if (v && typeof v === "object")
        return !!cur && Object.entries(v).every(([k, x]) => same(cur[k], x));
      return false;
    });
    return this;
  }
  filter(col: string, op: string, v: unknown) {
    if (op === "eq") return this.eq(col, v);
    if (op === "neq") return this.neq(col, v);
    if (op === "is") return this.is(col, v);
    if (op === "gt") return this.gt(col, v);
    if (op === "gte") return this.gte(col, v);
    if (op === "lt") return this.lt(col, v);
    if (op === "lte") return this.lte(col, v);
    return this;
  }
  /** PostgREST's or=(a.eq.x,b.is.null,c.in.(1,2)); a part it can't read matches nothing. */
  or(expr: string) {
    const parts = splitTop(String(expr ?? ""));
    const tests: Filter[] = parts.map((part) => {
      const m = part.match(/^(\w+)\.(not\.)?(eq|neq|gt|gte|lt|lte|is|in|ilike|like)\.(.*)$/s);
      if (!m) return () => false;
      const [, col, neg, op, rawVal] = m;
      const val =
        rawVal === "null" ? null : rawVal === "true" ? true : rawVal === "false" ? false : rawVal;
      let f: Filter;
      if (op === "eq") f = (r) => same(r[col], val);
      else if (op === "neq") f = (r) => !same(r[col], val);
      else if (op === "is") f = (r) => (val === null ? r[col] == null : r[col] === val);
      else if (op === "in") {
        const list = String(rawVal)
          .replace(/^\(|\)$/g, "")
          .split(",")
          .map((x) => x.trim().replace(/^"|"$/g, ""));
        f = (r) => list.some((x) => same(r[col], x));
      } else if (op === "ilike" || op === "like") {
        const re = new RegExp(
          "^" +
            String(rawVal)
              .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
              .replace(/[%*]/g, ".*") +
            "$",
          "i",
        );
        f = (r) => re.test(String(r[col] ?? ""));
      } else {
        const ok = (c: number) =>
          op === "gt" ? c > 0 : op === "gte" ? c >= 0 : op === "lt" ? c < 0 : c <= 0;
        f = (r) => r[col] != null && ok(cmp(r[col], val));
      }
      return neg ? (r: Row) => !f(r) : f;
    });
    this.filters.push((r) => tests.some((f) => f(r)));
    return this;
  }
  order(
    col: string,
    opts?: {
      ascending?: boolean;
      nullsFirst?: boolean;
      foreignTable?: string;
      referencedTable?: string;
    },
  ) {
    if (opts?.foreignTable || opts?.referencedTable) return this;
    this.orders.push({ col, asc: opts?.ascending !== false, nullsFirst: opts?.nullsFirst });
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  range(from: number, to: number) {
    this.offsetN = Math.max(0, from);
    this.limitN = Math.max(0, to - from + 1);
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  returns() {
    return this;
  }
  throwOnError() {
    return this;
  }
  abortSignal() {
    return this;
  }
  csv() {
    return this;
  }

  then<A = Result, B = never>(
    ok?: ((v: Result) => A | PromiseLike<A>) | null,
    bad?: ((e: any) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    let res: Result;
    try {
      res = this.run();
    } catch (e: any) {
      res = {
        data: null,
        error: { message: String(e?.message ?? e), code: "GUEST_LOCAL" },
        count: null,
        status: 500,
        statusText: "error",
      };
    }
    return Promise.resolve(res).then(ok, bad);
  }

  private match_(r: Row) {
    return this.filters.every((f) => f(r));
  }

  private finish(rows: Row[] | null, count: number | null = null): Result {
    if (rows === null)
      return { data: null, error: null, count, status: 204, statusText: "No Content" };
    let out = rows.map((r) => this.db.embed(this.table, clone(r), this.cols));
    if (this.one) {
      if (out.length === 1)
        return { data: out[0], error: null, count, status: 200, statusText: "OK" };
      if (out.length === 0 && this.one === "maybe")
        return { data: null, error: null, count, status: 200, statusText: "OK" };
      return {
        data: null,
        error: {
          message: out.length
            ? "JSON object requested, multiple (or no) rows returned"
            : "JSON object requested, multiple (or no) rows returned",
          code: "PGRST116",
          details: `The result contains ${out.length} rows`,
          hint: null,
        },
        count,
        status: 406,
        statusText: "Not Acceptable",
      };
    }
    if (this.head) out = null as any;
    return { data: out, error: null, count, status: 200, statusText: "OK" };
  }

  private blocked(feature: AccountFeature): Result {
    requireAccount(feature);
    return {
      data: null,
      error: guestError(feature),
      count: null,
      status: 403,
      statusText: "Forbidden",
    };
  }

  private run(): Result {
    const tables = this.db.tables();
    const rows = tables[this.table] ?? [];

    if (this.op === "select") {
      let found = rows.filter((r) => this.match_(r));
      const count = this.countWanted ? found.length : null;
      for (const o of [...this.orders].reverse()) {
        found = [...found].sort((a, b) => {
          const an = a[o.col] == null,
            bn = b[o.col] == null;
          const nullsFirst = o.nullsFirst ?? !o.asc; // Postgres: nulls last going up, first going down
          if (an !== bn) return (an ? -1 : 1) * (nullsFirst ? 1 : -1);
          return o.asc ? cmp(a[o.col], b[o.col]) : cmp(b[o.col], a[o.col]);
        });
      }
      if (this.offsetN || this.limitN != null)
        found = found.slice(
          this.offsetN,
          this.limitN != null ? this.offsetN + this.limitN : undefined,
        );
      return this.finish(found, count);
    }

    const feature = this.db.blockedFor(this.table, this.op);
    if (feature) return this.blocked(feature);

    if (this.op === "insert" || this.op === "upsert") {
      const list: Row[] = Array.isArray(this.payload) ? this.payload : [this.payload];
      if (this.table === "characters" && this.op === "insert") {
        if (rows.length + list.length > GUEST_LIMITS.characters + this.db.npcAllowance(rows, list))
          return this.blocked("limit");
      }
      if (this.table === "campaigns" && !this.db.seeding()) return this.blocked("campaign");
      const conflictCols = this.conflict.split(",").map((c) => c.trim());
      const written: Row[] = [];
      for (const raw of list) {
        if (this.op === "upsert") {
          const existing = rows.find((r) =>
            conflictCols.every((c) => raw[c] !== undefined && same(r[c], raw[c])),
          );
          if (existing) {
            if (!this.ignoreDuplicates)
              Object.assign(
                existing,
                clone(raw),
                "updated_at" in existing ? { updated_at: new Date().toISOString() } : {},
              );
            written.push(existing);
            continue;
          }
        }
        const now = new Date().toISOString();
        const row: Row = {
          ...clone(GUEST_DEFAULTS[this.table] ?? {}),
          id: uuid(),
          created_at: now,
          updated_at: now,
          ...clone(raw),
        };
        if (row.id == null) row.id = uuid();
        rows.push(row);
        written.push(row);
      }
      tables[this.table] = rows;
      this.db.persist();
      return this.finish(this.returning ? written : null);
    }

    if (this.op === "update") {
      const hit = rows.filter((r) => this.match_(r));
      for (const r of hit)
        Object.assign(
          r,
          clone(this.payload),
          "updated_at" in r && !("updated_at" in (this.payload ?? {}))
            ? { updated_at: new Date().toISOString() }
            : {},
        );
      this.db.persist();
      return this.finish(this.returning ? hit : null);
    }

    // delete
    const gone = rows.filter((r) => this.match_(r));
    tables[this.table] = rows.filter((r) => !this.match_(r));
    this.db.persist();
    return this.finish(this.returning ? gone : null);
  }
}

function fakeChannel(name: string) {
  const ch: any = {
    topic: `realtime:${name}`,
    state: "joined",
    on: () => ch,
    subscribe: (cb?: (status: string) => void) => {
      if (cb) setTimeout(() => cb("SUBSCRIBED"), 0);
      return ch;
    },
    send: async () => "ok",
    track: async () => "ok",
    untrack: async () => "ok",
    presenceState: () => ({}),
    unsubscribe: async () => "ok",
  };
  return ch;
}

export class GuestDb {
  private seed = 0;
  constructor(private store: GuestStore) {}

  tables(): Tables {
    return this.store.load();
  }
  persist() {
    this.store.save(this.store.load());
  }
  clear() {
    this.store.clear();
  }
  seeding() {
    return this.seed > 0;
  }

  /** NPC sheets don't count toward the guest's character limit (the sample campaign makes some). */
  npcAllowance(existing: Row[], adding: Row[]): number {
    return [...existing, ...adding].filter((r) => r.character_type === "npc").length;
  }

  /** Lets the sample campaign be made on this device. */
  async withSeed<T>(fn: () => PromiseLike<T>): Promise<T> {
    this.seed++;
    try {
      return await fn();
    } finally {
      this.seed--;
    }
  }

  blockedFor(table: string, op: string): AccountFeature | null {
    if (op === "select") return null;
    return BLOCKED_TABLES[table] ?? null;
  }

  embed(table: string, row: Row, cols: string): Row {
    if (!cols.includes("(")) return row;
    for (const e of parseEmbeds(cols)) {
      const children = this.tables()[e.table] ?? [];
      const fk = `${singular(table)}_id`;
      const own = children
        .filter((c) => same(c[fk], row.id))
        .map((c) => this.embed(e.table, clone(c), e.cols));
      if (own.length || children.some((c) => fk in c)) row[e.as] = own;
      else {
        // A to-one link: this row points at the other table.
        const back = `${singular(e.table)}_id`;
        const parent = children.find((c) => same(c.id, row[back]));
        row[e.as] = parent ? this.embed(e.table, clone(parent), e.cols) : null;
      }
    }
    return row;
  }

  from(table: string) {
    return new GuestQuery(this, table);
  }

  async rpc(name: string, _args?: unknown): Promise<Result> {
    const ok = (data: any): Result => ({
      data,
      error: null,
      count: null,
      status: 200,
      statusText: "OK",
    });
    if (name === "is_verified_account" || name === "mark_account_verified") return ok(true);
    if (name === "quick_stat_rolls") {
      return {
        data: null,
        error: { message: "quick_stat_rolls runs on this device for guests", code: "PGRST202" },
        count: null,
        status: 404,
        statusText: "Not Found",
      };
    }
    if (EMPTY_LIST_RPCS.has(name)) return ok([]);
    if (EMPTY_VALUE_RPCS.has(name)) return ok(null);
    const feature = RPC_FEATURES[name] ?? "table";
    requireAccount(feature);
    return {
      data: null,
      error: guestError(feature),
      count: null,
      status: 403,
      statusText: "Forbidden",
    };
  }

  channel(name: string) {
    return fakeChannel(name);
  }
  async removeChannel() {
    return "ok";
  }
  async removeAllChannels() {
    return [];
  }
  getChannels() {
    return [];
  }

  storageBucket(bucket: string) {
    // Pictures for a character go with the account, so they wait for one. Maps and
    // handouts for the sample campaign stay in this browser.
    if (bucket === "character-portraits") {
      const no = async () => {
        requireAccount("upload");
        return { data: null, error: guestError("upload") };
      };
      return {
        upload: no,
        update: no,
        remove: async () => ({ data: [], error: null }),
        download: async () => ({ data: null, error: guestError("upload") }),
        createSignedUrl: async () => ({ data: null, error: guestError("upload") }),
        createSignedUrls: async () => ({ data: [], error: null }),
        getPublicUrl: () => ({ data: { publicUrl: "" } }),
        list: async () => ({ data: [], error: null }),
      };
    }
    const files = guestFiles();
    const key = (path: string) => `${bucket}/${path}`;
    const put = async (path: string, body: Blob | ArrayBuffer | string) => {
      const blob = body instanceof Blob ? body : new Blob([body as any]);
      await files.put(key(path), blob);
      return { data: { path, id: path, fullPath: key(path) }, error: null };
    };
    return {
      upload: (path: string, body: any) => put(path, body),
      update: (path: string, body: any) => put(path, body),
      remove: async (paths: string[]) => {
        for (const p of paths ?? []) await files.remove(key(p));
        return { data: [], error: null };
      },
      download: async (path: string) => {
        const blob = await files.get(key(path));
        return blob
          ? { data: blob, error: null }
          : { data: null, error: { message: "Not found", statusCode: "404" } };
      },
      createSignedUrl: async (path: string) => {
        const url = await files.url(key(path));
        return url
          ? { data: { signedUrl: url }, error: null }
          : { data: null, error: { message: "Not found", statusCode: "404" } };
      },
      createSignedUrls: async (paths: string[]) => ({
        data: await Promise.all(
          (paths ?? []).map(async (p) => ({
            path: p,
            signedUrl: (await files.url(key(p))) ?? "",
            error: null,
          })),
        ),
        error: null,
      }),
      getPublicUrl: () => ({ data: { publicUrl: "" } }),
      list: async () => ({ data: [], error: null }),
    };
  }
}

/**
 * Files a guest saves (maps, handouts) are kept in this browser's IndexedDB,
 * with a copy in memory for this visit.
 */
type FileStore = {
  put(k: string, b: Blob): Promise<void>;
  get(k: string): Promise<Blob | null>;
  remove(k: string): Promise<void>;
  url(k: string): Promise<string | null>;
  clear(): Promise<void>;
};

const FILE_DB = "ember-codex-guest-files";
function idb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(FILE_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
function idbDo<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return idb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(null);
        try {
          const req = fn(db.transaction("files", mode).objectStore("files"));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

let fileStore: FileStore | null = null;
export function guestFiles(): FileStore {
  if (fileStore) return fileStore;
  const mem = new Map<string, Blob>();
  const urls = new Map<string, string>();
  fileStore = {
    async put(k, b) {
      mem.set(k, b);
      const old = urls.get(k);
      if (old) {
        URL.revokeObjectURL(old);
        urls.delete(k);
      }
      await idbDo("readwrite", (s) => s.put(b, k));
    },
    async get(k) {
      if (mem.has(k)) return mem.get(k)!;
      const b = await idbDo<Blob>("readonly", (s) => s.get(k) as IDBRequest<Blob>);
      if (b) mem.set(k, b);
      return b ?? null;
    },
    async remove(k) {
      mem.delete(k);
      const old = urls.get(k);
      if (old) {
        URL.revokeObjectURL(old);
        urls.delete(k);
      }
      await idbDo("readwrite", (s) => s.delete(k));
    },
    async url(k) {
      if (urls.has(k)) return urls.get(k)!;
      const b = await this.get(k);
      if (!b || typeof URL === "undefined" || !URL.createObjectURL) return null;
      const u = URL.createObjectURL(b);
      urls.set(k, u);
      return u;
    },
    async clear() {
      mem.clear();
      for (const u of urls.values()) URL.revokeObjectURL(u);
      urls.clear();
      await idbDo("readwrite", (s) => s.clear());
    },
  };
  return fileStore;
}

/** The pieces of the Supabase client a guest gets instead of the real ones. */
export function createGuestClient(db: GuestDb) {
  const session = {
    access_token: "",
    token_type: "bearer",
    user: GUEST_USER,
    expires_in: 0,
    refresh_token: "",
  };
  return {
    db,
    from: (t: string) => db.from(t),
    rpc: (n: string, a?: unknown) => db.rpc(n, a),
    channel: (n: string) => db.channel(n),
    removeChannel: () => db.removeChannel(),
    removeAllChannels: () => db.removeAllChannels(),
    getChannels: () => db.getChannels(),
    storage: { from: (b: string) => db.storageBucket(b) },
    functions: {
      invoke: async () => {
        requireAccount("ai");
        return { data: null, error: guestError("ai") };
      },
    },
    auth: {
      getUser: async () => ({ data: { user: GUEST_USER }, error: null }),
      getSession: async () => ({ data: { session }, error: null }),
      getClaims: async () => ({
        data: { claims: { sub: GUEST_USER_ID, role: "guest" } },
        error: null,
      }),
    },
  };
}

let shared: GuestDb | null = null;
/** The one guest database for this browser tab. */
export function guestDb(): GuestDb {
  if (!shared) shared = new GuestDb(localGuestStore());
  return shared;
}
