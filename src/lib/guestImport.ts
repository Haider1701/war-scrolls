/**
 * When a guest makes an account, the characters they made on this device move into it.
 * Rows keep their ids, so links between them (an NPC in a session note, a relationship)
 * still point at the right thing. The sample campaign stays behind: a new DM can make a
 * fresh copy of it from the DM side.
 */
import type { Row, Tables } from "./guestDb";
import { GUEST_USER_ID } from "./guest";

/** Tables that belong to a character, moved after the characters themselves. */
export const CHARACTER_TABLES = [
  "ability_scores",
  "skills",
  "spell_meta",
  "spells",
  "attacks",
  "equipment",
  "currency",
  "traits",
  "free_notes",
  "sessions",
  "npcs",
  "npc_relationships",
  "character_events",
  "character_goals",
  "character_quests",
  "character_companions",
  "character_quick_rolls",
] as const;

/** Tables of the guest's own settings. */
export const USER_TABLES = ["user_custom_themes"] as const;

/** Columns the database fills in itself. */
const DROP = new Set(["created_at", "updated_at"]);

export type ImportPlan = { table: string; rows: Row[] }[];

/** What moves into the account, in the order it has to be written. Pure, for tests. */
export function planGuestImport(tables: Tables, userId: string): ImportPlan {
  const chars = (tables.characters ?? []).filter((c) => !c.user_id || c.user_id === GUEST_USER_ID);
  const ids = new Set(chars.map((c) => String(c.id)));
  const clean = (r: Row, extra: Row = {}) => {
    const out: Row = {};
    for (const [k, v] of Object.entries(r)) if (!DROP.has(k)) out[k] = v;
    return { ...out, ...extra };
  };
  const plan: ImportPlan = [];
  if (chars.length)
    plan.push({ table: "characters", rows: chars.map((c) => clean(c, { user_id: userId })) });
  for (const t of CHARACTER_TABLES) {
    const rows = (tables[t] ?? []).filter((r) => ids.has(String(r.character_id)));
    if (!rows.length) continue;
    plan.push({
      table: t,
      rows: rows.map((r) =>
        clean(r, {
          ...("user_id" in r ? { user_id: userId } : {}),
          // Campaign quests stay behind with the sample campaign, so the link can't come along.
          ...(t === "character_quests" && "campaign_quest_id" in r ? { campaign_quest_id: null } : {}),
        }),
      ),
    });
  }
  for (const t of USER_TABLES) {
    const rows = (tables[t] ?? []).filter((r) => !r.user_id || r.user_id === GUEST_USER_ID);
    if (rows.length) plan.push({ table: t, rows: rows.map((r) => clean(r, { user_id: userId })) });
  }
  return plan;
}

/** "Could not find the 'x' column of 'y' in the schema cache" → x */
export function missingColumn(error: { message?: string } | null | undefined): string | null {
  const m = String(error?.message ?? "").match(
    /find the '([^']+)' column|column "?([a-z_0-9]+)"? (?:of relation \S+ )?does not exist/i,
  );
  return m ? (m[1] ?? m[2]) : null;
}

type Client = { from(t: string): any };

export type ImportResult = { characters: number; failed: string[] };

/**
 * Writes the plan with the real client. A column the database doesn't have is dropped
 * and the write tried again; a table that still fails is named in `failed`.
 */
export async function runGuestImport(client: Client, plan: ImportPlan): Promise<ImportResult> {
  const failed: string[] = [];
  let characters = 0;
  for (const step of plan) {
    let rows = step.rows;
    let ok = false;
    for (let attempt = 0; attempt < 8 && rows.length; attempt++) {
      const { error } = await client
        .from(step.table)
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      if (!error) {
        ok = true;
        break;
      }
      const col = missingColumn(error);
      if (col) {
        rows = rows.map((r) => {
          const { [col]: _gone, ...rest } = r;
          return rest;
        });
        continue;
      }
      if (/on conflict|no unique|constraint matching/i.test(String(error.message ?? ""))) {
        const { error: e2 } = await client.from(step.table).insert(rows);
        if (!e2) {
          ok = true;
          break;
        }
        const c2 = missingColumn(e2);
        if (c2) {
          rows = rows.map((r) => {
            const { [c2]: _gone, ...rest } = r;
            return rest;
          });
          continue;
        }
      }
      break;
    }
    if (!ok) {
      failed.push(step.table);
      if (step.table === "characters") return { characters: 0, failed };
    } else if (step.table === "characters") characters = rows.length;
  }
  return { characters, failed };
}
