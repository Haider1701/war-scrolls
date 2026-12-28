import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuestDb, memoryGuestStore } from "./guestDb";
import { GUEST_USER_ID } from "./guest";
import { buildBackup } from "./characterBackup";

// Restores write through "@/lib/db"; point it at an in-memory database where a table can
// be told to refuse inserts.
const state = vi.hoisted(() => ({ db: null as any, refuseInsert: new Set<string>() }));
vi.mock("@/lib/db", () => ({
  supabase: {
    from(t: string) {
      const q = state.db.from(t);
      if (!state.refuseInsert.has(t)) return q;
      const refused = { data: null, error: { message: "insert refused" } };
      const thenable = { select: () => Promise.resolve(refused), then: (r: any, j: any) => Promise.resolve(refused).then(r, j) };
      return new Proxy(q, { get: (o, k) => (k === "insert" ? () => thenable : (o as any)[k]) });
    },
  },
}));

const { restoreCharacter } = await import("./characterBackupIo");

const backup = () => buildBackup({
  character: { name: "Brin", class_level: "Fighter 3", character_type: "player" },
  ability_scores: { strength: 16 },
  skills: [{ name: "Athletics", kind: "skill", modifier: 5, proficient: true }],
  spells: [{ name: "Shield", spell_level: 1 }],
});

describe("restoring a backup", () => {
  beforeEach(() => {
    state.db = new GuestDb(memoryGuestStore());
    state.refuseInsert.clear();
  });

  it("restores the whole sheet", async () => {
    const id = await restoreCharacter(GUEST_USER_ID, backup());
    const t = state.db.tables();
    expect(t.characters.map((c: any) => c.id)).toEqual([id]);
    expect(t.skills).toHaveLength(1);
    expect(t.spells).toHaveLength(1);
  });

  it("saves nothing when a part fails, and says which part", async () => {
    state.refuseInsert.add("spells");
    await expect(restoreCharacter(GUEST_USER_ID, backup())).rejects.toThrow(/spells/);
    expect(state.db.tables().characters ?? []).toHaveLength(0);
  });
});
