/** Party loot and the shared purse. */
export type Coins = { cp: number; sp: number; ep: number; gp: number; pp: number };
export const COIN_KEYS: (keyof Coins)[] = ["pp", "gp", "ep", "sp", "cp"];
export const COIN_IN_CP: Coins = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
export const EMPTY_PURSE: Coins = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };

export function purseInCp(p: Coins): number {
  return COIN_KEYS.reduce((sum, k) => sum + (Number(p[k]) || 0) * COIN_IN_CP[k], 0);
}

/** Gold value with 2 decimals, e.g. 12.35 gp. */
export function purseInGp(p: Coins): number {
  return Math.round(purseInCp(p)) / 100;
}

/** Add (or with negative numbers take away) coins. Returns null if any coin would drop below zero. */
export function addCoins(p: Coins, delta: Partial<Coins>): Coins | null {
  const next = { ...p };
  for (const k of COIN_KEYS) {
    const v = Math.trunc(Number(p[k]) || 0) + Math.trunc(Number(delta[k]) || 0);
    if (v < 0) return null;
    next[k] = v;
  }
  return next;
}

/** Same as the server's purse_pay: keep the biggest coins you can, change in gp/sp/cp. Null when short. */
export function payFromPurse(c: Coins, costCp: number): Coins | null {
  const worth = [1000, 100, 50, 10, 1];
  const have = [c.pp, c.gp, c.ep, c.sp, c.cp].map((n) => Math.max(0, Math.trunc(Number(n) || 0)));
  const total = have.reduce((s, n, i) => s + n * worth[i], 0);
  const cost = Math.trunc(costCp);
  if (cost < 0 || total < cost) return null;
  let left = total - cost;
  const keep = have.map((n, i) => {
    const k = Math.min(n, Math.floor(left / worth[i]));
    left -= k * worth[i];
    return k;
  });
  keep[1] += Math.floor(left / 100);
  left %= 100;
  keep[3] += Math.floor(left / 10);
  left %= 10;
  keep[4] += left;
  return { pp: keep[0], gp: keep[1], ep: keep[2], sp: keep[3], cp: keep[4] };
}

/**
 * Spend coins from the purse. Takes the exact coins asked for when they are there;
 * otherwise pays the same value from what the purse holds and gives change, the way
 * a shopkeeper would. Returns null only when the purse is worth less than the cost.
 */
export function spendCoins(p: Coins, cost: Partial<Coins>): Coins | null {
  const negated = Object.fromEntries(
    COIN_KEYS.map((k) => [k, -Math.abs(Math.trunc(Number(cost[k]) || 0))]),
  ) as Coins;
  const exact = addCoins(p, negated);
  if (exact) return exact;
  const costCp = COIN_KEYS.reduce((s, k) => s - negated[k] * COIN_IN_CP[k], 0);
  return payFromPurse(p, costCp);
}

/**
 * Split the purse fairly between people: each gets the same value, paid in the
 * gold, silver and copper (electrum and platinum are changed). What can't be split
 * evenly stays in the purse.
 */
export function splitPurse(p: Coins, people: number): { share: Coins; leftover: Coins } | null {
  if (!Number.isInteger(people) || people < 1) return null;
  const total = purseInCp(p);
  const each = Math.floor(total / people);
  const rest = total - each * people;
  return { share: fromCp(each, false), leftover: fromCp(rest, false) };
}

/** Make change in the biggest coins (platinum only when asked; players usually count gold). */
export function fromCp(cp: number, usePlatinum = true): Coins {
  let left = Math.max(0, Math.trunc(cp));
  const out = { ...EMPTY_PURSE };
  for (const k of (usePlatinum
    ? ["pp", "gp", "sp", "cp"]
    : ["gp", "sp", "cp"]) as (keyof Coins)[]) {
    out[k] = Math.floor(left / COIN_IN_CP[k]);
    left -= out[k] * COIN_IN_CP[k];
  }
  return out;
}

export function formatCoins(p: Coins): string {
  const parts = COIN_KEYS.filter((k) => (Number(p[k]) || 0) > 0).map((k) => `${p[k]} ${k}`);
  return parts.length ? parts.join(", ") : "0 gp";
}

export type LootRow = {
  quantity: number;
  value_gp: number | null;
  holder_character_id: string | null;
};

/** Total value of items (quantity × value each), split into stash and handed out. */
export function lootValue(rows: LootRow[]): { stash: number; held: number; total: number } {
  let stash = 0,
    held = 0;
  for (const r of rows) {
    const v = (Number(r.value_gp) || 0) * (Number(r.quantity) || 0);
    if (r.holder_character_id) held += v;
    else stash += v;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return { stash: round(stash), held: round(held), total: round(stash + held) };
}
