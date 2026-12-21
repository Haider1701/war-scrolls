import { supabase } from "@/integrations/supabase/client";
import { MAX_NPCS, MAX_PLAYERS } from "@/lib/types";
import {
  BackupError,
  buildBackup,
  withoutOptional,
  type Backup,
  type BackupTable,
} from "./characterBackup";
import { limitScores, sheetScoreCap } from "./abilityScores";

const db = supabase as any;
type Row = Record<string, unknown>;

/** Read everything that belongs to one character. Row level security keeps this to the owner's own data. */
export async function exportCharacter(characterId: string): Promise<Backup> {
  const one = (t: string) => db.from(t).select("*").eq("character_id", characterId).maybeSingle();
  const many = (t: string) => db.from(t).select("*").eq("character_id", characterId);
  const [c, a, sm, cur, tr, fn, sk, at, sp, se, np, eq, rel] = await Promise.all([
    db.from("characters").select("*").eq("id", characterId).maybeSingle(),
    one("ability_scores"),
    one("spell_meta"),
    one("currency"),
    one("traits"),
    one("free_notes"),
    many("skills"),
    many("attacks"),
    many("spells"),
    db.from("sessions").select("*").eq("character_id", characterId).order("session_number"),
    many("npcs"),
    many("equipment"),
    many("npc_relationships"),
  ]);
  if (c.error || !c.data)
    throw new BackupError("Couldn't read this character. Check your connection and try again.");
  return buildBackup({
    character: c.data,
    ability_scores: a.data,
    spell_meta: sm.data,
    currency: cur.data,
    traits: tr.data,
    free_notes: fn.data,
    skills: sk.data ?? [],
    attacks: at.data ?? [],
    spells: sp.data ?? [],
    sessions: se.data ?? [],
    npcs: np.data ?? [],
    equipment: eq.data ?? [],
    npc_relationships: rel.data ?? [],
  });
}

const missingColumn = (e: any) => !!e && (e.code === "42703" || e.code === "PGRST204");

/** Insert, and if the database is missing a newer optional column, try again without those columns. */
async function insert(table: BackupTable, rows: Row[], select?: string) {
  if (!rows.length) return { data: [] as Row[], error: null };
  let q = db.from(table).insert(rows);
  let res = select ? await q.select(select) : await q;
  if (missingColumn(res.error)) {
    q = db.from(table).insert(rows.map((r) => withoutOptional(table, r)));
    res = select ? await q.select(select) : await q;
  }
  return res;
}

/**
 * Restore a backup as a brand-new character owned by the signed-in user.
 * Never overwrites an existing character. Returns the new character's id.
 */
export async function restoreCharacter(userId: string, b: Backup): Promise<string> {
  const type = b.character.character_type === "npc" ? "npc" : "player";
  const { count } = await db
    .from("characters")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("character_type", type);
  const limit = type === "player" ? MAX_PLAYERS : MAX_NPCS;
  if ((count ?? 0) >= limit) {
    throw new BackupError(
      `You already have ${limit} ${type === "player" ? "player characters" : "NPCs"}. Delete one, then restore this backup.`,
    );
  }

  const charRow: Row = { ...b.character, user_id: userId };
  const ins = await insert("characters", [charRow], "id");
  if (ins.error || !ins.data?.[0]?.id)
    throw new BackupError(
      "The character couldn't be restored. Check your connection and try again.",
    );
  const id = ins.data[0].id as string;
  const own = (r: Row | null) => (r ? [{ ...r, character_id: id }] : []);
  const ownAll = (rs: Row[]) => rs.map((r) => ({ ...r, character_id: id }));
  const strip = (r: Row) => {
    const { _id, _session_id, _npc_id, ...rest } = r;
    return rest;
  };

  // The sheet's one-row tables. The create wizard always makes these, so make empty ones when missing.
  await Promise.all([
    // Scores outside the limits (1 to 20 for players below level 20) are brought inside them,
    // the same check the database makes.
    insert(
      "ability_scores",
      own(
        limitScores(
          b.ability_scores ?? {},
          sheetScoreCap({
            isNpc: type === "npc",
            classLevel: typeof b.character.class_level === "string" ? b.character.class_level : "",
            classLevel2:
              typeof b.character.class_level_2 === "string" ? b.character.class_level_2 : "",
          }),
        ),
      ),
    ),
    insert("spell_meta", own(b.spell_meta ?? {})),
    insert("currency", own(b.currency ?? {})),
    insert("traits", own(b.traits ?? {})),
    insert("free_notes", own(b.free_notes ?? {})),
    insert("skills", ownAll(b.skills)),
    insert("attacks", ownAll(b.attacks)),
    insert("spells", ownAll(b.spells)),
    insert("equipment", ownAll(b.equipment)),
  ]);

  // Sessions first, so NPCs can point at their new session ids.
  const sessionMap = new Map<string, string>();
  for (const s of b.sessions) {
    const r = await insert("sessions", [{ ...strip(s), character_id: id }], "id");
    if (s._id && r.data?.[0]?.id) sessionMap.set(s._id as string, r.data[0].id as string);
  }
  const npcMap = new Map<string, string>();
  for (const n of b.npcs) {
    const session_id = n._session_id ? (sessionMap.get(n._session_id as string) ?? null) : null;
    const r = await insert("npcs", [{ ...strip(n), character_id: id, session_id }], "id");
    if (n._id && r.data?.[0]?.id) npcMap.set(n._id as string, r.data[0].id as string);
  }
  const rels = b.npc_relationships
    .map((r) => ({
      ...strip(r),
      character_id: id,
      npc_id: r._npc_id ? npcMap.get(r._npc_id as string) : undefined,
    }))
    .filter((r) => r.npc_id);
  await insert("npc_relationships", rels);
  return id;
}

/** Start a browser download of the backup file. */
export function downloadJson(fileName: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
