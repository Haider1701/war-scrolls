/**
 * Random treasure by challenge rating. The numbers are Ember Chronicle's own
 * rough guide (in the spirit of 5e: more coin and rarer magic as the CR goes up),
 * not a copy of any book's tables. DMs can always edit the result before adding it.
 */
import { EMPTY_PURSE, type Coins } from "./loot";

export type Rng = () => number;
export type LootKind = "individual" | "hoard";
export type Rarity = "common" | "uncommon" | "rare" | "very rare" | "legendary";
export type RolledItem = { name: string; quantity: number; value_gp: number | null; notes: string };
export type RolledLoot = { coins: Coins; items: RolledItem[]; tier: number };

/** CR bands: 0–4, 5–10, 11–16, 17+. */
export function crTier(cr: number): 0 | 1 | 2 | 3 {
  const c = Number.isFinite(cr) ? cr : 0;
  if (c <= 4) return 0;
  if (c <= 10) return 1;
  if (c <= 16) return 2;
  return 3;
}

export function rollDie(sides: number, rng: Rng = Math.random): number {
  return 1 + Math.floor(rng() * sides);
}
export function rollDice(count: number, sides: number, rng: Rng = Math.random): number {
  let t = 0;
  for (let i = 0; i < count; i++) t += rollDie(sides, rng);
  return t;
}
function pick<T>(list: readonly T[], rng: Rng): T {
  return list[Math.floor(rng() * list.length) % list.length];
}

/** Coins carried by one creature, per tier: [dice, sides, multiplier, coin]. */
const INDIVIDUAL: [number, number, number, keyof Coins][][] = [
  [
    [4, 6, 1, "cp"],
    [3, 6, 1, "sp"],
    [2, 6, 1, "gp"],
  ],
  [
    [4, 6, 10, "sp"],
    [2, 6, 10, "gp"],
    [1, 6, 1, "pp"],
  ],
  [
    [4, 6, 10, "gp"],
    [1, 6, 10, "pp"],
  ],
  [
    [8, 6, 10, "gp"],
    [4, 6, 10, "pp"],
  ],
];

/** A hoard's coins per tier. */
const HOARD: [number, number, number, keyof Coins][][] = [
  [
    [6, 6, 100, "cp"],
    [3, 6, 100, "sp"],
    [2, 6, 10, "gp"],
  ],
  [
    [2, 6, 100, "sp"],
    [6, 6, 10, "gp"],
    [3, 6, 10, "pp"],
  ],
  [
    [4, 6, 100, "gp"],
    [5, 6, 10, "pp"],
  ],
  [
    [12, 6, 100, "gp"],
    [8, 6, 100, "pp"],
  ],
];

const GEMS: [number, string[]][] = [
  [
    10,
    ["Azurite", "Banded agate", "Blue quartz", "Hematite", "Malachite", "Tiger eye", "Turquoise"],
  ],
  [50, ["Bloodstone", "Carnelian", "Jasper", "Moonstone", "Onyx", "Zircon"]],
  [100, ["Amber", "Amethyst", "Coral", "Garnet", "Jade", "Pearl", "Spinel"]],
  [500, ["Alexandrite", "Aquamarine", "Black pearl", "Topaz"]],
  [1000, ["Black opal", "Blue sapphire", "Emerald", "Fire opal", "Ruby"]],
  [5000, ["Black sapphire", "Diamond", "Jacinth", "Star ruby"]],
];
const ART: [number, string[]][] = [
  [
    25,
    [
      "Silver ewer",
      "Carved bone statuette",
      "Small gold bracelet",
      "Embroidered silk handkerchief",
    ],
  ],
  [
    250,
    [
      "Gold ring set with bloodstones",
      "Carved ivory statuette",
      "Brass mug with jade inlay",
      "Silver chalice",
    ],
  ],
  [
    750,
    [
      "Silver-plated longsword hilt",
      "Carved harp of exotic wood",
      "Gold idol",
      "Painted gold war mask",
    ],
  ],
  [
    2500,
    [
      "Fine gold chain set with a fire opal",
      "Old masterpiece painting",
      "Embroidered velvet mantle with moonstones",
    ],
  ],
  [7500, ["Jeweled gold crown", "Jeweled platinum ring", "Gold cup set with emeralds"]],
];

export const MAGIC_ITEMS: Record<Rarity, string[]> = {
  common: [
    "Potion of Healing",
    "Spell Scroll (cantrip)",
    "Spell Scroll (1st level)",
    "Potion of Climbing",
  ],
  uncommon: [
    "Potion of Greater Healing",
    "Bag of Holding",
    "Cloak of Protection",
    "Boots of Elvenkind",
    "Wand of Magic Missiles",
    "+1 Weapon",
    "Goggles of Night",
    "Ring of Water Walking",
    "Spell Scroll (2nd level)",
    "Pearl of Power",
  ],
  rare: [
    "Potion of Superior Healing",
    "+2 Weapon",
    "+1 Armor",
    "Ring of Protection",
    "Cloak of Displacement",
    "Wand of Fireballs",
    "Boots of Speed",
    "Amulet of Health",
    "Spell Scroll (4th level)",
    "Flame Tongue",
  ],
  "very rare": [
    "Potion of Supreme Healing",
    "+3 Weapon",
    "+2 Armor",
    "Staff of Power",
    "Animated Shield",
    "Manual of Bodily Health",
    "Spell Scroll (7th level)",
  ],
  legendary: [
    "+3 Armor",
    "Holy Avenger",
    "Ring of Three Wishes",
    "Robe of the Archmagi",
    "Staff of the Magi",
    "Vorpal Sword",
  ],
};

/** Rough selling price for a magic item, for the party's records. */
export const RARITY_VALUE: Record<Rarity, number> = {
  common: 75,
  uncommon: 300,
  rare: 3000,
  "very rare": 25000,
  legendary: 100000,
};

/** For hoards: how many magic items and which rarities can show up, per tier. */
const HOARD_MAGIC: { rolls: [number, number]; rarities: Rarity[] }[] = [
  { rolls: [1, 2], rarities: ["common", "common", "uncommon"] },
  { rolls: [1, 3], rarities: ["common", "uncommon", "uncommon", "rare"] },
  { rolls: [1, 4], rarities: ["uncommon", "rare", "rare", "very rare"] },
  { rolls: [2, 4], rarities: ["rare", "very rare", "very rare", "legendary"] },
];
const HOARD_VALUABLES: { gems: number[]; art: number[] }[] = [
  { gems: [10, 50], art: [25] },
  { gems: [50, 100], art: [25, 250] },
  { gems: [500, 1000], art: [250, 750] },
  { gems: [1000, 5000], art: [2500, 7500] },
];

function addTo(c: Coins, coin: keyof Coins, n: number): Coins {
  return { ...c, [coin]: c[coin] + n };
}

function rollCoins(table: [number, number, number, keyof Coins][], rng: Rng): Coins {
  let c: Coins = { ...EMPTY_PURSE };
  // Each line has a fair chance of showing up, so not every creature has every coin.
  table.forEach(([n, s, mult, coin], i) => {
    if (i === 0 || rng() < 0.6) c = addTo(c, coin, rollDice(n, s, rng) * mult);
  });
  return c;
}

function mergeItem(items: RolledItem[], item: RolledItem) {
  const same = items.find((x) => x.name === item.name && x.value_gp === item.value_gp);
  if (same) same.quantity += item.quantity;
  else items.push({ ...item });
}

/** Roll treasure for some creatures of a CR (individual), or one hoard. */
export function rollLoot(
  cr: number,
  kind: LootKind,
  creatures = 1,
  rng: Rng = Math.random,
): RolledLoot {
  const tier = crTier(cr);
  let coins: Coins = { ...EMPTY_PURSE };
  const items: RolledItem[] = [];
  if (kind === "individual") {
    const n = Math.max(1, Math.min(50, Math.trunc(creatures) || 1));
    for (let i = 0; i < n; i++) {
      const c = rollCoins(INDIVIDUAL[tier], rng);
      (Object.keys(c) as (keyof Coins)[]).forEach((k) => {
        coins = addTo(coins, k, c[k]);
      });
    }
    // Now and then someone carries a little extra.
    if (rng() < 0.15 * n && tier >= 0)
      mergeItem(items, {
        name: "Potion of Healing",
        quantity: 1,
        value_gp: 50,
        notes: "Carried by a foe",
      });
    return { coins, items, tier };
  }
  coins = rollCoins(HOARD[tier], rng);
  const val = HOARD_VALUABLES[tier];
  if (rng() < 0.75) {
    const worth = pick(val.gems, rng);
    const names = GEMS.find(([v]) => v === worth)?.[1] ?? ["Gem"];
    mergeItem(items, {
      name: pick(names, rng),
      quantity: rollDice(1, 6, rng),
      value_gp: worth,
      notes: "Gemstone",
    });
  }
  if (rng() < 0.5) {
    const worth = pick(val.art, rng);
    const names = ART.find(([v]) => v === worth)?.[1] ?? ["Art object"];
    mergeItem(items, {
      name: pick(names, rng),
      quantity: rollDice(1, 4, rng),
      value_gp: worth,
      notes: "Art object",
    });
  }
  const magic = HOARD_MAGIC[tier];
  const count = magic.rolls[0] + Math.floor(rng() * (magic.rolls[1] - magic.rolls[0] + 1));
  for (let i = 0; i < count; i++) {
    const rarity = pick(magic.rarities, rng);
    mergeItem(items, {
      name: pick(MAGIC_ITEMS[rarity], rng),
      quantity: 1,
      value_gp: RARITY_VALUE[rarity],
      notes: `Magic item (${rarity})`,
    });
  }
  return { coins, items, tier };
}

export const TIER_LABELS = ["CR 0–4", "CR 5–10", "CR 11–16", "CR 17+"] as const;
