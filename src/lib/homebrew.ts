/** Campaign homebrew: items, spells and monsters the DM makes for the table. */
export type HomebrewKind = "item" | "spell" | "monster";
export type ItemData = {
  rarity: string;
  item_type: string;
  attunement: boolean;
  value_gp: number | null;
  description: string;
};
export type SpellData = {
  level: number;
  school: string;
  casting_time: string;
  range: string;
  components: string;
  duration: string;
  description: string;
  upcast: string;
};
export type MonsterData = {
  size: string;
  creature_type: string;
  cr: string;
  ac: number;
  hp: number;
  speed: string;
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
  actions: string;
  description: string;
};
export type HomebrewData = ItemData | SpellData | MonsterData;
export type HomebrewEntry = {
  id: string;
  campaign_id: string;
  kind: HomebrewKind;
  name: string;
  data: Record<string, unknown>;
  visible_to_players: boolean;
  created_at?: string;
  updated_at?: string;
};

export const KIND_LABELS: Record<HomebrewKind, string> = {
  item: "🗡️ Item",
  spell: "✨ Spell",
  monster: "🐲 Monster",
};
export const RARITIES = ["Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact"];
export const SCHOOLS = [
  "Abjuration",
  "Conjuration",
  "Divination",
  "Enchantment",
  "Evocation",
  "Illusion",
  "Necromancy",
  "Transmutation",
];
export const SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];

export function defaultData(kind: HomebrewKind): HomebrewData {
  if (kind === "item")
    return {
      rarity: "Uncommon",
      item_type: "Wondrous item",
      attunement: false,
      value_gp: null,
      description: "",
    };
  if (kind === "spell")
    return {
      level: 1,
      school: "Evocation",
      casting_time: "1 action",
      range: "60 feet",
      components: "V, S",
      duration: "Instantaneous",
      description: "",
      upcast: "",
    };
  return {
    size: "Medium",
    creature_type: "Monstrosity",
    cr: "1",
    ac: 12,
    hp: 20,
    speed: "30 ft.",
    str: 10,
    dex: 10,
    con: 10,
    int: 10,
    wis: 10,
    cha: 10,
    actions: "",
    description: "",
  };
}

const clampInt = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const text = (v: unknown, max: number) =>
  (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, max);

/** Fill gaps and keep numbers in range, so saved homebrew always has a usable shape. */
export function normalizeData(
  kind: HomebrewKind,
  raw: Record<string, unknown> | null | undefined,
): HomebrewData {
  const d = { ...(defaultData(kind) as Record<string, unknown>), ...(raw ?? {}) };
  if (kind === "item") {
    const value = d.value_gp === "" || d.value_gp == null ? null : Number(d.value_gp);
    return {
      rarity: text(d.rarity, 40),
      item_type: text(d.item_type, 60),
      attunement: !!d.attunement,
      value_gp:
        value != null && Number.isFinite(value) && value >= 0 ? Math.min(value, 100_000_000) : null,
      description: text(d.description, 6000),
    };
  }
  if (kind === "spell") {
    return {
      level: clampInt(d.level, 0, 9, 1),
      school: text(d.school, 40),
      casting_time: text(d.casting_time, 60),
      range: text(d.range, 60),
      components: text(d.components, 200),
      duration: text(d.duration, 60),
      description: text(d.description, 6000),
      upcast: text(d.upcast, 1000),
    };
  }
  return {
    size: text(d.size, 20),
    creature_type: text(d.creature_type, 60),
    cr: text(d.cr, 8),
    ac: clampInt(d.ac, 1, 40, 12),
    hp: clampInt(d.hp, 1, 5000, 20),
    speed: text(d.speed, 80),
    str: clampInt(d.str, 1, 30, 10),
    dex: clampInt(d.dex, 1, 30, 10),
    con: clampInt(d.con, 1, 30, 10),
    int: clampInt(d.int, 1, 30, 10),
    wis: clampInt(d.wis, 1, 30, 10),
    cha: clampInt(d.cha, 1, 30, 10),
    actions: text(d.actions, 6000),
    description: text(d.description, 6000),
  };
}

export function validateHomebrew(name: string): string | null {
  const n = name.trim();
  if (!n) return "Give it a name.";
  if (n.length > 120) return "Keep the name under 120 letters.";
  return null;
}

const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

/** One line under the name, e.g. "Rare wondrous item (attunement)". */
export function summaryLine(kind: HomebrewKind, raw: Record<string, unknown>): string {
  const d = normalizeData(kind, raw) as any;
  if (kind === "item")
    return `${d.rarity} ${d.item_type.toLowerCase()}${d.attunement ? " (attunement)" : ""}${d.value_gp != null ? ` · ${d.value_gp} gp` : ""}`;
  if (kind === "spell")
    return d.level === 0
      ? `${d.school} cantrip`
      : `${ordinal(d.level)}-level ${d.school.toLowerCase()}`;
  return `${d.size} ${d.creature_type.toLowerCase()} · CR ${d.cr} · AC ${d.ac} · ${d.hp} HP`;
}

export const abilityMod = (score: number) => Math.floor((score - 10) / 2);

/** Row for the spells table when a player adds a campaign spell to their sheet. */
export function toSpellRow(name: string, raw: Record<string, unknown>, characterId: string) {
  const d = normalizeData("spell", raw) as SpellData;
  return {
    character_id: characterId,
    name: name.trim(),
    spell_level: d.level,
    school: d.school,
    casting_time: d.casting_time,
    range: d.range,
    components: d.components,
    duration: d.duration,
    description: d.description,
    upcast_note: d.upcast || null,
    is_homebrew: true,
    gm_approved: true,
    gm_denied: false,
  };
}

/** Row for the combat tracker when the DM drops a homebrew monster into a fight. */
export function toCombatantRow(
  name: string,
  raw: Record<string, unknown>,
  ids: { sessionId: string; campaignId: string; order: number; copy: number },
) {
  const d = normalizeData("monster", raw) as MonsterData;
  return {
    combat_session_id: ids.sessionId,
    campaign_id: ids.campaignId,
    name: ids.copy > 0 ? `${name.trim()} ${ids.copy}` : name.trim(),
    combatant_type: "monster",
    character_id: null,
    player_user_id: null,
    hp_current: d.hp,
    hp_max: d.hp,
    hp_temp: 0,
    ac: d.ac,
    speed: Number.parseInt(d.speed, 10) || 30,
    initiative_modifier: abilityMod(d.dex),
    dex_score: d.dex,
    initiative_roll: 0,
    turn_order: ids.order,
    is_defeated: false,
    color: "#b91c1c",
  };
}

/** Row for the party loot table when the DM hands out a homebrew item. */
export function toLootRow(
  name: string,
  raw: Record<string, unknown>,
  campaignId: string,
  userId: string,
) {
  const d = normalizeData("item", raw) as ItemData;
  return {
    campaign_id: campaignId,
    name: name.trim(),
    quantity: 1,
    value_gp: d.value_gp,
    notes: `${d.rarity} ${d.item_type}${d.attunement ? " (attunement)" : ""}`.slice(0, 1000),
    added_by: userId,
  };
}
