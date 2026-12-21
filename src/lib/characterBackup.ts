// Character backup as a JSON file: build one from database rows, and check one
// before it is restored. Pure functions only (the database calls live in
// characterBackupIo.ts), so the safety rules here are easy to test.

export const BACKUP_APP = "ember-chronicle";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_TEXT = 20000;

/**
 * Columns that a restore may write, per table. Anything else in the file is ignored,
 * so a file can't set ids, owners, DM approvals or campaign links.
 * `optional` columns come from later migrations and are dropped if the database doesn't have them yet.
 */
export const BACKUP_COLUMNS = {
  characters: {
    base: [
      "character_type",
      "name",
      "subtitle",
      "class_level",
      "class_level_2",
      "race",
      "alignment",
      "background",
      "proficiency_bonus",
      "passive_perception",
      "affliction_note",
      "hp_current",
      "hp_max",
      "armor_class",
      "speed",
      "languages",
      "armor_prof",
      "weapons_prof",
      "tools_prof",
      "backstory",
      "features",
      "npc_quotes",
      "npc_actions",
      "theme",
      "custom_theme",
      "player_name",
      "character_quote",
      "initiative",
      "hit_dice",
      "combat_notes",
      "armor_notes",
      "racial_traits",
      "feats",
      "goals",
      "magic_items",
      "consumables",
      "backpack",
      "important_notes",
      "in_game_age",
      "temp_hp",
      "status_conditions",
      "concentration_spell",
      "death_save_successes",
      "death_save_failures",
    ],
    optional: ["hit_dice_used", "class_resources"],
  },
  ability_scores: {
    base: ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"],
    optional: [],
  },
  skills: { base: ["name", "kind", "modifier", "proficient"], optional: [] },
  attacks: { base: ["weapon_name", "attack_bonus", "damage_dice", "damage_type"], optional: [] },
  spells: {
    base: [
      "spell_level",
      "name",
      "school",
      "casting_time",
      "range",
      "components",
      "duration",
      "description",
      "upcast_note",
      "is_homebrew",
    ],
    optional: [],
  },
  spell_meta: {
    base: [
      "spellcasting_ability",
      "spell_save_dc",
      "spell_attack_bonus",
      "slot_counts",
      "slots_used",
    ],
    optional: [],
  },
  sessions: {
    base: ["session_number", "title", "date_played", "notes", "encounter_notes"],
    optional: [],
  },
  npcs: { base: ["name", "role", "description", "disposition", "emoji_icon"], optional: [] },
  equipment: {
    base: ["name", "emoji_icon", "quantity"],
    optional: ["weight", "rarity", "requires_attunement", "attuned"],
  },
  currency: { base: ["cp", "sp", "ep", "gp", "pp"], optional: [] },
  traits: { base: ["personality", "ideal", "bond", "flaw"], optional: [] },
  free_notes: { base: ["content"], optional: [] },
  npc_relationships: { base: ["relationship_type", "notes"], optional: [] },
} as const;

export type BackupTable = keyof typeof BACKUP_COLUMNS;
type Row = Record<string, unknown>;

/** What a backup holds. Links between rows use the ids from the original database. */
export type Backup = {
  app: typeof BACKUP_APP;
  version: number;
  exported_at: string;
  character: Row;
  ability_scores: Row | null;
  spell_meta: Row | null;
  currency: Row | null;
  traits: Row | null;
  free_notes: Row | null;
  skills: Row[];
  attacks: Row[];
  spells: Row[];
  /** `_id` keeps the original id so npcs can point at their session. */
  sessions: Row[];
  /** `_id` and `_session_id` keep links to sessions and relationships. */
  npcs: Row[];
  equipment: Row[];
  /** `_npc_id` points at an npc's `_id`. */
  npc_relationships: Row[];
};

export class BackupError extends Error {}

function cleanValue(v: unknown, depth = 0): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.slice(0, MAX_TEXT);
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  if (depth > 4) return null;
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => cleanValue(x, depth + 1));
  if (typeof v === "object") {
    const out: Row = {};
    for (const [k, x] of Object.entries(v as Row).slice(0, 100)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k.slice(0, 64)] = cleanValue(x, depth + 1);
    }
    return out;
  }
  return null;
}

/** Keep only the allowed columns (base + optional), with cleaned values. */
export function pickColumns(table: BackupTable, row: unknown): Row {
  const src = row && typeof row === "object" && !Array.isArray(row) ? (row as Row) : {};
  const cols = [...BACKUP_COLUMNS[table].base, ...BACKUP_COLUMNS[table].optional] as string[];
  const out: Row = {};
  for (const c of cols)
    if (Object.prototype.hasOwnProperty.call(src, c) && src[c] !== undefined)
      out[c] = cleanValue(src[c]);
  return out;
}

/** Remove the optional columns, for a database that doesn't have them yet. */
export function withoutOptional(table: BackupTable, row: Row): Row {
  const out = { ...row };
  for (const c of BACKUP_COLUMNS[table].optional) delete out[c];
  return out;
}

const rows = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_ROWS) : []);
const idOf = (v: unknown) => (typeof v === "string" && v.length <= 64 ? v : null);

/** Turn database rows into a backup file object. */
export function buildBackup(
  data: {
    character: Row;
    ability_scores?: Row | null;
    spell_meta?: Row | null;
    currency?: Row | null;
    traits?: Row | null;
    free_notes?: Row | null;
    skills?: Row[];
    attacks?: Row[];
    spells?: Row[];
    sessions?: Row[];
    npcs?: Row[];
    equipment?: Row[];
    npc_relationships?: Row[];
  },
  now = new Date(),
): Backup {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exported_at: now.toISOString(),
    character: pickColumns("characters", data.character),
    ability_scores: data.ability_scores ? pickColumns("ability_scores", data.ability_scores) : null,
    spell_meta: data.spell_meta ? pickColumns("spell_meta", data.spell_meta) : null,
    currency: data.currency ? pickColumns("currency", data.currency) : null,
    traits: data.traits ? pickColumns("traits", data.traits) : null,
    free_notes: data.free_notes ? pickColumns("free_notes", data.free_notes) : null,
    skills: (data.skills ?? []).map((r) => pickColumns("skills", r)),
    attacks: (data.attacks ?? []).map((r) => pickColumns("attacks", r)),
    spells: (data.spells ?? []).map((r) => pickColumns("spells", r)),
    sessions: (data.sessions ?? []).map((r) => ({
      ...pickColumns("sessions", r),
      _id: idOf(r.id),
    })),
    npcs: (data.npcs ?? []).map((r) => ({
      ...pickColumns("npcs", r),
      _id: idOf(r.id),
      _session_id: idOf(r.session_id),
    })),
    equipment: (data.equipment ?? []).map((r) => pickColumns("equipment", r)),
    npc_relationships: (data.npc_relationships ?? []).map((r) => ({
      ...pickColumns("npc_relationships", r),
      _npc_id: idOf(r.npc_id),
    })),
  };
}

/** Read and check a backup file's text. Throws BackupError with a message a player can act on. */
export function parseBackup(text: string): Backup {
  if (new Blob([text]).size > MAX_BACKUP_BYTES)
    throw new BackupError("That file is too big to be a character backup (over 2 MB).");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError(
      "That file isn't a character backup. Choose the .json file you downloaded from Ember Chronicle.",
    );
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new BackupError("That file isn't a character backup.");
  const o = raw as Row;
  if (o.app !== BACKUP_APP)
    throw new BackupError("That file isn't an Ember Chronicle character backup.");
  if (typeof o.version !== "number" || o.version > BACKUP_VERSION)
    throw new BackupError(
      "This backup was made by a newer version of the app. Refresh the page and try again.",
    );
  const character = pickColumns("characters", o.character);
  if (typeof character.name !== "string" || !character.name.trim())
    throw new BackupError("This backup has no character name, so it can't be restored.");
  const type = character.character_type === "npc" ? "npc" : "player";
  const one = (t: BackupTable, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? pickColumns(t, v) : null;
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exported_at: typeof o.exported_at === "string" ? o.exported_at.slice(0, 40) : "",
    character: { ...character, character_type: type, name: character.name.trim().slice(0, 120) },
    ability_scores: one("ability_scores", o.ability_scores),
    spell_meta: one("spell_meta", o.spell_meta),
    currency: one("currency", o.currency),
    traits: one("traits", o.traits),
    free_notes: one("free_notes", o.free_notes),
    skills: rows(o.skills)
      .map((r) => pickColumns("skills", r))
      .filter((r) => typeof r.name === "string" && r.name),
    attacks: rows(o.attacks).map((r) => pickColumns("attacks", r)),
    spells: rows(o.spells).map((r) => pickColumns("spells", r)),
    sessions: rows(o.sessions).map((r) => ({
      ...pickColumns("sessions", r),
      _id: idOf((r as Row)?._id),
    })),
    npcs: rows(o.npcs).map((r) => ({
      ...pickColumns("npcs", r),
      _id: idOf((r as Row)?._id),
      _session_id: idOf((r as Row)?._session_id),
    })),
    equipment: rows(o.equipment).map((r) => pickColumns("equipment", r)),
    npc_relationships: rows(o.npc_relationships).map((r) => ({
      ...pickColumns("npc_relationships", r),
      _npc_id: idOf((r as Row)?._npc_id),
    })),
  };
}

/** Safe file name like "sir-johnathen-backup-2026-12-15.json". */
export function backupFileName(name: string, now = new Date()): string {
  const slug =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "character";
  return `${slug}-backup-${now.toISOString().slice(0, 10)}.json`;
}
