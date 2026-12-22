import { describe, expect, it } from "vitest";
import { missingColumn, planGuestImport, runGuestImport } from "./guestImport";
import { GUEST_USER_ID } from "./guest";

const ME = "11111111-1111-4111-8111-111111111111";

const tables = {
  characters: [
    { id: "c1", user_id: GUEST_USER_ID, name: "Brin", created_at: "x", updated_at: "y" },
    { id: "c9", user_id: "someone-else", name: "Not mine" },
  ],
  ability_scores: [
    { id: "a1", character_id: "c1", strength: 15 },
    { id: "a9", character_id: "c9", strength: 8 },
  ],
  spells: [{ id: "s1", character_id: "c1", name: "Shield" }],
  character_quick_rolls: [{ id: "q1", character_id: "c1", user_id: GUEST_USER_ID, dice: [] }],
  campaigns: [{ id: "k1", dm_user_id: GUEST_USER_ID, name: "Sample" }],
  user_custom_themes: [{ id: "t1", user_id: GUEST_USER_ID, name: "Ash" }],
};

describe("moving guest work into an account", () => {
  it("plans characters first, then their pages, under the new account", () => {
    const plan = planGuestImport(tables, ME);
    expect(plan[0].table).toBe("characters");
    expect(plan[0].rows).toEqual([{ id: "c1", user_id: ME, name: "Brin" }]);
    const names = plan.map((p) => p.table);
    expect(names).toContain("ability_scores");
    expect(names).not.toContain("campaigns"); // the sample campaign stays behind
    expect(plan.find((p) => p.table === "ability_scores")!.rows).toEqual([
      { id: "a1", character_id: "c1", strength: 15 },
    ]);
    expect(plan.find((p) => p.table === "character_quick_rolls")!.rows[0].user_id).toBe(ME);
    expect(plan.find((p) => p.table === "user_custom_themes")!.rows[0].user_id).toBe(ME);
  });

  it("reads the missing column out of a database error", () => {
    expect(
      missingColumn({
        message: "Could not find the 'id' column of 'character_quick_rolls' in the schema cache",
      }),
    ).toBe("id");
    expect(missingColumn({ message: 'column "foo" of relation "spells" does not exist' })).toBe(
      "foo",
    );
    expect(missingColumn({ message: "permission denied" })).toBeNull();
  });

  it("drops a column the database doesn't have and tries again", async () => {
    const written: Record<string, any[]> = {};
    const client = {
      from: (t: string) => ({
        upsert: async (rows: any[]) => {
          if (rows.some((r) => "id" in r) && t === "character_quick_rolls") {
            return {
              error: {
                message:
                  "Could not find the 'id' column of 'character_quick_rolls' in the schema cache",
              },
            };
          }
          written[t] = rows;
          return { error: null };
        },
        insert: async () => ({ error: null }),
      }),
    };
    const res = await runGuestImport(client, planGuestImport(tables, ME));
    expect(res).toEqual({ characters: 1, failed: [] });
    expect(written.character_quick_rolls[0]).not.toHaveProperty("id");
  });

  it("stops when the characters themselves can't be saved", async () => {
    const client = {
      from: () => ({
        upsert: async () => ({ error: { message: "new row violates row-level security" } }),
        insert: async () => ({ error: null }),
      }),
    };
    const res = await runGuestImport(client, planGuestImport(tables, ME));
    expect(res).toEqual({ characters: 0, failed: ["characters"] });
  });
});
