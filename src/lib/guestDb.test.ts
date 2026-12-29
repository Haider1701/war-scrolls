import { describe, expect, it } from "vitest";
import { GuestDb, createGuestClient, memoryGuestStore, repairGuestTables } from "./guestDb";
import { GUEST_LIMITS, GUEST_USER_ID } from "./guest";

const fresh = () => new GuestDb(memoryGuestStore());

describe("guest database", () => {
  it("inserts rows with an id, timestamps and the table's defaults", async () => {
    const db = fresh();
    const { data, error } = await db
      .from("characters")
      .insert({ user_id: GUEST_USER_ID, name: "Brin" })
      .select()
      .single();
    expect(error).toBeNull();
    expect(data.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(data.name).toBe("Brin");
    expect(data.hp_max).toBe(10); // from the migrations' defaults
    expect(data.created_at).toBeTruthy();
  });

  it("filters, orders and limits like the real client", async () => {
    const db = fresh();
    await db.from("spells").insert([
      { character_id: "a", name: "Shield", spell_level: 1 },
      { character_id: "a", name: "Fireball", spell_level: 3 },
      { character_id: "b", name: "Light", spell_level: 0 },
      { character_id: "a", name: "Mage Hand", spell_level: 0 },
    ]);
    const { data } = await db
      .from("spells")
      .select("*")
      .eq("character_id", "a")
      .order("spell_level", { ascending: false })
      .limit(2);
    expect(data.map((s: any) => s.name)).toEqual(["Fireball", "Shield"]);
    const inList = await db.from("spells").select("name").in("name", ["Light", "Shield"]);
    expect(inList.data).toHaveLength(2);
    const none = await db.from("spells").select("*").eq("name", "Wish").maybeSingle();
    expect(none).toMatchObject({ data: null, error: null });
    const many = await db.from("spells").select("*").eq("character_id", "a").single();
    expect(many.error?.code).toBe("PGRST116");
  });

  it("counts without rows when asked for head only", async () => {
    const db = fresh();
    await db.from("characters").insert([
      { name: "A", character_type: "npc" },
      { name: "B", character_type: "npc" },
    ]);
    const { data, count } = await db
      .from("characters")
      .select("id", { count: "exact", head: true })
      .eq("character_type", "npc");
    expect(count).toBe(2);
    expect(data).toBeNull();
  });

  it("updates, upserts and deletes", async () => {
    const db = fresh();
    const { data: row } = await db
      .from("currency")
      .insert({ character_id: "c1", gp: 5 })
      .select()
      .single();
    await db.from("currency").update({ gp: 12 }).eq("id", row.id);
    expect((await db.from("currency").select("*").eq("id", row.id).single()).data.gp).toBe(12);
    await db
      .from("user_preferences")
      .upsert({ user_id: GUEST_USER_ID, is_gm: true }, { onConflict: "user_id" });
    await db
      .from("user_preferences")
      .upsert({ user_id: GUEST_USER_ID, is_gm: false }, { onConflict: "user_id" });
    expect((await db.from("user_preferences").select("*")).data).toHaveLength(1);
    const del = await db.from("currency").delete().eq("id", row.id).select();
    expect(del.data).toHaveLength(1);
    expect((await db.from("currency").select("*")).data).toHaveLength(0);
  });

  it("embeds child rows named in the select", async () => {
    const db = fresh();
    const { data: q } = await db
      .from("quests")
      .insert({ campaign_id: "k", title: "Lamps" })
      .select()
      .single();
    await db.from("quest_objectives").insert([
      { quest_id: q.id, text: "Find Edda" },
      { quest_id: "other", text: "x" },
    ]);
    const { data } = await db
      .from("quests")
      .select("*, quest_objectives(*)")
      .eq("id", q.id)
      .single();
    expect(data.quest_objectives.map((o: any) => o.text)).toEqual(["Find Edda"]);
  });

  it("won't start a campaign, except a ready-made one", async () => {
    const db = fresh();
    const own = await db.from("campaigns").insert({ name: "Mine" }).select().single();
    expect(own.error?.code).toBe("GUEST");
    const sample = await db.withSeed(() =>
      db.from("campaigns").insert({ name: "Sample" }).select().single(),
    );
    expect(sample.error).toBeNull();
  });

  it("blocks chat, invites and sharing, but not reading them", async () => {
    const db = fresh();
    for (const t of [
      "campaign_members",
      "campaign_chat_messages",
      "campaign_whispers",
      "character_images",
    ]) {
      const res = await db.from(t).insert({ campaign_id: "k" });
      expect(res.error?.code).toBe("GUEST");
      expect((await db.from(t).select("*")).error).toBeNull();
    }
  });

  it("caps guest characters, not NPCs", async () => {
    const db = fresh();
    for (let i = 0; i < GUEST_LIMITS.characters; i++) {
      expect((await db.from("characters").insert({ name: `Hero ${i}` })).error).toBeNull();
    }
    expect((await db.from("characters").insert({ name: "One too many" })).error?.code).toBe(
      "GUEST",
    );
    expect(
      (await db.from("characters").insert({ name: "Bartender", character_type: "npc" })).error,
    ).toBeNull();
  });

  it("answers database functions without the server", async () => {
    const db = fresh();
    expect((await db.rpc("is_verified_account")).data).toBe(true);
    expect((await db.rpc("campaign_party_list", {})).data).toEqual([]);
    expect((await db.rpc("quick_stat_rolls", {})).error?.code).toBe("PGRST202");
    expect((await db.rpc("join_campaign", { code: "X" })).error?.code).toBe("GUEST");
  });

  it("gives a guest user and quiet realtime channels", async () => {
    const client = createGuestClient(fresh());
    expect((await client.auth.getUser()).data.user.id).toBe(GUEST_USER_ID);
    const ch = client
      .channel("x")
      .on("postgres_changes", {}, () => {})
      .subscribe();
    expect(ch.presenceState()).toEqual({});
    const up = await client.storage.from("character-portraits").upload("a.png", new Blob(["x"]));
    expect(up.error?.code).toBe("GUEST");
  });

  it("keeps what's written in the store", async () => {
    const store = memoryGuestStore();
    await new GuestDb(store).from("free_notes").insert({ character_id: "c", content: "hello" });
    const again = await new GuestDb(store).from("free_notes").select("*");
    expect(again.data[0].content).toBe("hello");
  });
});

describe("guest database paging and or-filters", () => {
  it("pages with range and filters with or", async () => {
    const db = fresh();
    await db.from("npcs").insert(
      [1, 2, 3, 4, 5].map((n) => ({
        character_id: "c",
        name: `N${n}`,
        disposition: n % 2 ? "friendly" : "hostile",
      })),
    );
    const page2 = await db.from("npcs").select("*").order("name").range(2, 3);
    expect(page2.data.map((r: any) => r.name)).toEqual(["N3", "N4"]);
    const either = await db.from("npcs").select("*").or("name.eq.N1,disposition.eq.hostile");
    expect(either.data.map((r: any) => r.name).sort()).toEqual(["N1", "N2", "N4"]);
    await db.from("npcs").delete().or("name.bogus.x");
    expect((await db.from("npcs").select("*")).data).toHaveLength(5); // a part it can't read deletes nothing
  });
});

describe("guest list columns", () => {
  it("gives new rows empty lists for list columns, not empty objects", async () => {
    const db = fresh();
    const { data } = await db.from("characters").insert({ user_id: GUEST_USER_ID, name: "Brin" }).select().single();
    expect(data.status_conditions).toEqual([]);
    const c = await db.from("combat_combatants").insert({ name: "Goblin" }).select().single();
    expect(c.data.status_conditions).toEqual([]);
  });

  it("repairs older saved rows that stored {} in a list column", () => {
    const t = repairGuestTables({
      characters: [{ id: "a", status_conditions: {} }, { id: "b", status_conditions: ["Prone"] }],
      battle_tokens: [{ id: "t", conditions: {} }],
    });
    expect(t.characters[0].status_conditions).toEqual([]);
    expect(t.characters[1].status_conditions).toEqual(["Prone"]);
    expect(t.battle_tokens[0].conditions).toEqual([]);
  });
});
