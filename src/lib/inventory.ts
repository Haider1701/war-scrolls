// Pure helpers for class resources and inventory weight / attunement.

export type ResourceReset = "short" | "long";
export type ClassResource = {
  id: string;
  name: string;
  max: number;
  used: number;
  reset: ResourceReset;
};

export const MAX_RESOURCES = 20;
export const MAX_ATTUNED = 3;
export const RARITIES = [
  "",
  "common",
  "uncommon",
  "rare",
  "very rare",
  "legendary",
  "artifact",
] as const;
export type Rarity = (typeof RARITIES)[number];

const int = (n: unknown, lo: number, hi: number) => {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
};

/** Turn whatever is stored into a clean list, so a bad row can never break the sheet. */
export function sanitizeResources(raw: unknown): ClassResource[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_RESOURCES).flatMap((r, i) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const max = int(o.max, 0, 99);
    return [
      {
        id: typeof o.id === "string" && o.id ? o.id.slice(0, 40) : `r${i}`,
        name: String(o.name ?? "").slice(0, 40),
        max,
        used: int(o.used, 0, max),
        reset: o.reset === "short" ? "short" : "long",
      },
    ];
  });
}

export function spendResource(list: ClassResource[], id: string): ClassResource[] {
  return list.map((r) => (r.id === id ? { ...r, used: Math.min(r.max, r.used + 1) } : r));
}

export function regainResource(list: ClassResource[], id: string): ClassResource[] {
  return list.map((r) => (r.id === id ? { ...r, used: Math.max(0, r.used - 1) } : r));
}

/** A short rest refills short-rest resources; a long rest refills everything. */
export function restResources(list: ClassResource[], rest: ResourceReset): ClassResource[] {
  return list.map((r) => (rest === "long" || r.reset === "short" ? { ...r, used: 0 } : r));
}

export type InventoryItem = {
  id: string;
  quantity: number;
  weight?: number | null;
  attuned?: boolean | null;
};

export const carryingCapacity = (strength: number) => Math.max(0, Math.floor(strength)) * 15;

/** Total pounds carried, rounded to 2 places. */
export function totalWeight(items: InventoryItem[]): number {
  const sum = items.reduce(
    (s, i) => s + Math.max(0, Number(i.weight) || 0) * Math.max(0, Number(i.quantity) || 0),
    0,
  );
  return Math.round(sum * 100) / 100;
}

export type Load = "light" | "heavy" | "over";
/** "heavy" from two thirds of capacity, "over" past capacity. */
export function loadLevel(weight: number, capacity: number): Load {
  if (capacity <= 0) return weight > 0 ? "over" : "light";
  if (weight > capacity) return "over";
  if (weight >= (capacity * 2) / 3) return "heavy";
  return "light";
}

export const attunedCount = (items: InventoryItem[]) => items.filter((i) => i.attuned).length;

/** Can this item be attuned without going past the limit of 3? */
export function canAttune(items: InventoryItem[], id: string): boolean {
  const item = items.find((i) => i.id === id);
  if (!item) return false;
  if (item.attuned) return true;
  return attunedCount(items) < MAX_ATTUNED;
}
