/** Shop prices are kept in copper so nothing rounds wrong. */
import { fromCp, formatCoins, type Coins } from "./loot";

export type ShopItemInput = { name: string; price_cp: number; weight?: number; emoji?: string; rarity?: string; stock?: number | null };

/** "1 gp 5 sp" style, or "free". */
export function formatPrice(cp: number): string {
  const n = Math.max(0, Math.round(Number(cp) || 0));
  if (n === 0) return "free";
  return formatCoins(fromCp(n, false)).replace(/, /g, " ");
}

/** Read "15 gp", "2.5gp", "2 gp 5 sp", "1 gp, 3 cp" or a bare number (gold). Returns copper, or null. */
export function parsePrice(text: string): number | null {
  const t = String(text ?? "").trim().toLowerCase().replace(/,/g, " ");
  if (!t) return null;
  const rate: Record<string, number> = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
  const parts = t.match(/\d+(?:\.\d+)?\s*(?:pp|gp|ep|sp|cp)?/g);
  if (!parts || parts.join("").replace(/\s/g, "") !== t.replace(/\s/g, "")) return null;
  if (parts.length > 1 && parts.some((p) => !/[a-z]$/.test(p))) return null;
  let cp = 0;
  for (const p of parts) {
    const m = p.match(/^(\d+(?:\.\d+)?)\s*(pp|gp|ep|sp|cp)?$/)!;
    cp += Number(m[1]) * rate[m[2] ?? "gp"];
  }
  cp = Math.round(cp);
  return Number.isFinite(cp) && cp <= 10_000_000_000 ? cp : null;
}

/** What a player pays: the shop's mark-up, rounded up to the copper (same as the server). */
export function buyPrice(priceCp: number, pricePct: number, qty = 1): number {
  return Math.ceil((priceCp * pricePct * qty) / 100);
}
/** What a shop pays back: rounded down (same as the server). */
export function sellPrice(priceCp: number, buyBackPct: number, qty = 1): number {
  return Math.floor((priceCp * buyBackPct * qty) / 100);
}

export function purseCp(c: Partial<Coins> | null | undefined): number {
  if (!c) return 0;
  return (Number(c.pp) || 0) * 1000 + (Number(c.gp) || 0) * 100 + (Number(c.ep) || 0) * 50 + (Number(c.sp) || 0) * 10 + (Number(c.cp) || 0);
}

const I = (name: string, gp: number, weight = 0, emoji = "", rarity = ""): ShopItemInput => ({ name, price_cp: Math.round(gp * 100), weight, emoji, rarity, stock: null });

/** Ready-made stock so a DM can open a shop in one tap. Prices are the usual 5e ones. */
export const SHOP_TEMPLATES: { id: string; label: string; items: ShopItemInput[] }[] = [
  { id: "general", label: "General store", items: [I("Backpack", 2, 5, "🎒"), I("Bedroll", 1, 7), I("Rope, hempen (50 feet)", 1, 10, "🪢"), I("Torch", 0.01, 1, "🔥"), I("Rations (1 day)", 0.5, 2, "🍞"), I("Waterskin", 0.2, 5), I("Tinderbox", 0.5, 1), I("Lantern, hooded", 5, 2, "🏮"), I("Oil (flask)", 0.1, 1), I("Crowbar", 2, 5), I("Healer's kit", 5, 3, "🩹")] },
  { id: "smith", label: "Blacksmith", items: [I("Dagger", 2, 1, "🗡️"), I("Shortsword", 10, 2, "🗡️"), I("Longsword", 15, 3, "⚔️"), I("Battleaxe", 10, 4, "🪓"), I("Warhammer", 15, 2, "🔨"), I("Spear", 1, 3), I("Shield", 10, 6, "🛡️"), I("Chain shirt", 50, 20), I("Chain mail", 75, 55), I("Arrows (20)", 1, 1, "🏹"), I("Shortbow", 25, 2, "🏹")] },
  { id: "apothecary", label: "Apothecary", items: [I("Potion of Healing", 50, 0.5, "🧪", "common"), I("Antitoxin (vial)", 50, 0), I("Herbalism kit", 5, 3, "🌿"), I("Healer's kit", 5, 3, "🩹"), I("Holy water (flask)", 25, 1, "💧"), I("Perfume (vial)", 5, 0)] },
  { id: "magic", label: "Magic shop", items: [I("Potion of Healing", 50, 0.5, "🧪", "common"), I("Potion of Greater Healing", 150, 0.5, "🧪", "uncommon"), I("Spell Scroll (cantrip)", 25, 0, "📜", "common"), I("Spell Scroll (1st level)", 75, 0, "📜", "common"), I("Bag of Holding", 500, 15, "👜", "uncommon"), I("Cloak of Protection", 500, 1, "🧥", "uncommon"), I("+1 Weapon", 500, 0, "✨", "uncommon")] },
  { id: "inn", label: "Inn / tavern", items: [I("Ale (mug)", 0.04, 0, "🍺"), I("Wine (bottle)", 2, 1.5, "🍷"), I("Meal, modest", 0.3, 0, "🍲"), I("Meal, comfortable", 0.5, 0, "🍗"), I("Room, modest (night)", 0.5, 0, "🛏️"), I("Room, comfortable (night)", 0.8, 0, "🛏️")] },
];

/** Same as the server's purse_pay: keep the biggest coins you can, change in gp/sp/cp. Null when short. */
export function payFromPurse(c: Coins, costCp: number): Coins | null {
  const worth = [1000, 100, 50, 10, 1];
  const have = [c.pp, c.gp, c.ep, c.sp, c.cp].map((n) => Math.max(0, Math.trunc(Number(n) || 0)));
  const total = have.reduce((s, n, i) => s + n * worth[i], 0);
  const cost = Math.trunc(costCp);
  if (cost < 0 || total < cost) return null;
  let left = total - cost;
  const keep = have.map((n, i) => { const k = Math.min(n, Math.floor(left / worth[i])); left -= k * worth[i]; return k; });
  keep[1] += Math.floor(left / 100); left %= 100;
  keep[3] += Math.floor(left / 10); left %= 10;
  keep[4] += left;
  return { pp: keep[0], gp: keep[1], ep: keep[2], sp: keep[3], cp: keep[4] };
}
