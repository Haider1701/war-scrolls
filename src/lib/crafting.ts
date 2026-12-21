/**
 * Crafting: a recipe turns materials, coins and days of work into an item, after a
 * tool check. Ember Chronicle's own simple rules in the spirit of 5e downtime crafting.
 */
export type Material = { name: string; qty: number };
export type Recipe = {
  id: string;
  name: string;
  makes: { name: string; qty: number; emoji?: string; rarity?: string; weight?: number };
  tool: string;
  dc: number;
  costCp: number;
  days: number;
  materials: Material[];
  custom?: boolean;
};

export const BUILT_IN_RECIPES: Recipe[] = [
  {
    id: "healing-potion",
    name: "Potion of Healing",
    makes: { name: "Potion of Healing", qty: 1, emoji: "🧪", rarity: "common", weight: 0.5 },
    tool: "Herbalism kit",
    dc: 12,
    costCp: 2500,
    days: 1,
    materials: [],
  },
  {
    id: "antitoxin",
    name: "Antitoxin",
    makes: { name: "Antitoxin (vial)", qty: 1, emoji: "🧪" },
    tool: "Herbalism kit",
    dc: 12,
    costCp: 2500,
    days: 1,
    materials: [],
  },
  {
    id: "arrows",
    name: "Arrows (20)",
    makes: { name: "Arrows (20)", qty: 1, emoji: "🏹", weight: 1 },
    tool: "Woodcarver's tools",
    dc: 10,
    costCp: 50,
    days: 1,
    materials: [],
  },
  {
    id: "rations",
    name: "Trail rations (5 days)",
    makes: { name: "Rations (1 day)", qty: 5, emoji: "🍞", weight: 2 },
    tool: "Cook's utensils",
    dc: 8,
    costCp: 100,
    days: 1,
    materials: [],
  },
  {
    id: "torch",
    name: "Torches (5)",
    makes: { name: "Torch", qty: 5, emoji: "🔥", weight: 1 },
    tool: "",
    dc: 5,
    costCp: 0,
    days: 1,
    materials: [{ name: "Oil (flask)", qty: 1 }],
  },
  {
    id: "dagger",
    name: "Dagger",
    makes: { name: "Dagger", qty: 1, emoji: "🗡️", weight: 1 },
    tool: "Smith's tools",
    dc: 10,
    costCp: 100,
    days: 1,
    materials: [],
  },
  {
    id: "shield",
    name: "Shield",
    makes: { name: "Shield", qty: 1, emoji: "🛡️", weight: 6 },
    tool: "Smith's tools",
    dc: 12,
    costCp: 500,
    days: 1,
    materials: [],
  },
  {
    id: "spell-scroll-1",
    name: "Spell Scroll (1st level)",
    makes: { name: "Spell Scroll (1st level)", qty: 1, emoji: "📜", rarity: "common" },
    tool: "Calligrapher's supplies",
    dc: 13,
    costCp: 2500,
    days: 1,
    materials: [],
  },
  {
    id: "greater-healing",
    name: "Potion of Greater Healing",
    makes: {
      name: "Potion of Greater Healing",
      qty: 1,
      emoji: "🧪",
      rarity: "uncommon",
      weight: 0.5,
    },
    tool: "Herbalism kit",
    dc: 15,
    costCp: 10000,
    days: 7,
    materials: [{ name: "Potion of Healing", qty: 1 }],
  },
];

export type InventoryRow = { id: string; name: string | null; quantity: number | null };

/** For each material: how many are needed and how many the character has. */
export function checkMaterials(
  recipe: Recipe,
  inventory: InventoryRow[],
): { name: string; need: number; have: number }[] {
  return recipe.materials.map((m) => {
    const key = m.name.trim().toLowerCase();
    const have = inventory
      .filter((i) => (i.name ?? "").trim().toLowerCase() === key)
      .reduce((s, i) => s + (Number(i.quantity) || 1), 0);
    return { name: m.name, need: m.qty, have };
  });
}

export function canCraft(
  recipe: Recipe,
  inventory: InventoryRow[],
  walletCp: number,
): { ok: boolean; reason: string } {
  const missing = checkMaterials(recipe, inventory).filter((m) => m.have < m.need);
  if (missing.length)
    return {
      ok: false,
      reason: `Missing ${missing.map((m) => `${m.need - m.have} × ${m.name}`).join(", ")}`,
    };
  if (walletCp < recipe.costCp)
    return { ok: false, reason: "Not enough coins for the raw materials" };
  return { ok: true, reason: "" };
}

/** Which inventory rows to take materials from, and how many from each (biggest stacks first). */
export function planConsume(
  recipe: Recipe,
  inventory: InventoryRow[],
): { id: string; take: number; left: number }[] {
  const out: { id: string; take: number; left: number }[] = [];
  for (const m of recipe.materials) {
    const key = m.name.trim().toLowerCase();
    let need = m.qty;
    const rows = inventory
      .filter((i) => (i.name ?? "").trim().toLowerCase() === key)
      .sort((a, b) => (Number(b.quantity) || 1) - (Number(a.quantity) || 1));
    for (const r of rows) {
      if (need <= 0) break;
      const has = Number(r.quantity) || 1;
      const take = Math.min(has, need);
      need -= take;
      out.push({ id: r.id, take, left: has - take });
    }
  }
  return out;
}

/** A tool check: d20 + bonus against the recipe's DC. A natural 1 always fails. */
export function craftCheck(
  d20: number,
  bonus: number,
  dc: number,
): { total: number; success: boolean } {
  const total = d20 + bonus;
  return { total, success: d20 !== 1 && total >= dc };
}

export function sanitizeRecipe(r: Partial<Recipe> & { name?: string }): Recipe | null {
  const name = String(r.name ?? "")
    .trim()
    .slice(0, 80);
  if (!name) return null;
  const makesName =
    String(r.makes?.name ?? name)
      .trim()
      .slice(0, 120) || name;
  const materials = (r.materials ?? [])
    .map((m) => ({
      name: String(m?.name ?? "")
        .trim()
        .slice(0, 120),
      qty: Math.max(1, Math.min(100, Math.trunc(Number(m?.qty) || 1))),
    }))
    .filter((m) => m.name)
    .slice(0, 8);
  return {
    id: String(r.id ?? `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`).slice(0, 80),
    name,
    makes: {
      name: makesName,
      qty: Math.max(1, Math.min(100, Math.trunc(Number(r.makes?.qty) || 1))),
      emoji: String(r.makes?.emoji ?? "").slice(0, 16) || undefined,
    },
    tool: String(r.tool ?? "")
      .trim()
      .slice(0, 60),
    dc: Math.max(1, Math.min(30, Math.trunc(Number(r.dc) || 10))),
    costCp: Math.max(0, Math.min(100_000_000, Math.trunc(Number(r.costCp) || 0))),
    days: Math.max(1, Math.min(365, Math.trunc(Number(r.days) || 1))),
    materials,
    custom: true,
  };
}
