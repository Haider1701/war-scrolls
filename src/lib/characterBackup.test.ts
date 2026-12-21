import { describe, expect, it } from "vitest";
import {
  BackupError,
  backupFileName,
  buildBackup,
  parseBackup,
  pickColumns,
  withoutOptional,
} from "./characterBackup";
import { SAMPLE_CHARACTER } from "./sampleCharacter";

const db = {
  character: {
    id: "c1",
    user_id: "owner",
    name: "Mira",
    character_type: "player",
    hp_max: 12,
    level_up_approved_by_dm: true,
    pending_level_up: true,
    image_url: "https://x/y.png",
  },
  ability_scores: { id: "a", character_id: "c1", strength: 8 },
  sessions: [{ id: "s1", character_id: "c1", session_number: 1, title: "Start" }],
  npcs: [{ id: "n1", character_id: "c1", name: "Bob", session_id: "s1" }],
  npc_relationships: [{ id: "r1", npc_id: "n1", relationship_type: "friend" }],
  spells: [{ id: "x", name: "Homebrew Bolt", is_homebrew: true, gm_approved: true }],
};

describe("buildBackup", () => {
  const b = buildBackup(db, new Date("2026-12-15T10:00:00Z"));
  it("keeps sheet data and drops ids, owner, approvals and portraits", () => {
    expect(b.character).toEqual({ name: "Mira", character_type: "player", hp_max: 12 });
    expect(b.ability_scores).toEqual({ strength: 8 });
    expect(b.spells[0]).toEqual({ name: "Homebrew Bolt", is_homebrew: true });
  });
  it("keeps links between sessions, npcs and relationships", () => {
    expect(b.sessions[0]._id).toBe("s1");
    expect(b.npcs[0]).toMatchObject({ _id: "n1", _session_id: "s1" });
    expect(b.npc_relationships[0]._npc_id).toBe("n1");
  });
  it("round-trips through JSON", () => {
    expect(parseBackup(JSON.stringify(b))).toEqual(b);
  });
});

describe("parseBackup safety", () => {
  const good = JSON.stringify(buildBackup(db));
  it("rejects files that aren't backups", () => {
    expect(() => parseBackup("not json")).toThrow(BackupError);
    expect(() => parseBackup("[]")).toThrow(BackupError);
    expect(() =>
      parseBackup(JSON.stringify({ app: "other", version: 1, character: { name: "x" } })),
    ).toThrow(/Ember Chronicle/);
    expect(() =>
      parseBackup(
        JSON.stringify({ app: "ember-chronicle", version: 99, character: { name: "x" } }),
      ),
    ).toThrow(/newer/);
    expect(() =>
      parseBackup(
        JSON.stringify({ app: "ember-chronicle", version: 1, character: { name: "  " } }),
      ),
    ).toThrow(/name/);
    expect(() => parseBackup("x".repeat(2 * 1024 * 1024 + 1))).toThrow(/too big/);
  });
  it("ignores columns it must not set", () => {
    const evil = JSON.parse(good);
    Object.assign(evil.character, {
      id: "victim",
      user_id: "someone-else",
      level_up_approved_by_dm: true,
      character_type: "dragon",
    });
    evil.spells.push({ name: "Wish", gm_approved: true, character_id: "victim" });
    evil.__proto__polluted = true;
    const p = parseBackup(JSON.stringify(evil));
    expect(p.character).not.toHaveProperty("id");
    expect(p.character).not.toHaveProperty("user_id");
    expect(p.character).not.toHaveProperty("level_up_approved_by_dm");
    expect(p.character.character_type).toBe("player");
    expect(p.spells[1]).toEqual({ name: "Wish" });
  });
  it("cuts long text and drops strange values", () => {
    const big = JSON.parse(good);
    big.character.backstory = "a".repeat(50000);
    big.character.hp_max = "NaN";
    big.character.features = { __proto__: { bad: 1 }, constructor: "x", ok: "y" };
    const p = parseBackup(JSON.stringify(big));
    expect((p.character.backstory as string).length).toBe(20000);
    expect(p.character.features).toEqual({ ok: "y" });
  });
});

describe("helpers", () => {
  it("drops optional columns for older databases", () => {
    expect(
      withoutOptional(
        "equipment",
        pickColumns("equipment", { name: "Rope", quantity: 1, weight: 10, attuned: false }),
      ),
    ).toEqual({ name: "Rope", quantity: 1 });
  });
  it("makes a safe file name", () => {
    expect(backupFileName("Sir Johnathen / the Bold!", new Date("2026-12-15T10:00:00Z"))).toBe(
      "sir-johnathen-the-bold-backup-2026-12-15.json",
    );
    expect(backupFileName("🔥", new Date("2026-12-15T10:00:00Z"))).toBe(
      "character-backup-2026-12-15.json",
    );
  });
  it("the sample character is a valid backup", () => {
    const p = parseBackup(JSON.stringify(SAMPLE_CHARACTER));
    expect(p.character.name).toBe("Sir Johnathen");
    expect(p.spells).toHaveLength(8);
    expect(p.equipment[0]).toMatchObject({ name: "Chain mail", weight: 55 });
  });
});

describe("sample character sheet", () => {
  it("has every save and skill with the right modifiers", () => {
    const skills = SAMPLE_CHARACTER.skills;
    expect(skills).toHaveLength(24);
    expect(skills.find((s) => s.name === "Wisdom" && s.kind === "save")).toMatchObject({
      proficient: true,
      modifier: 4,
    });
    expect(skills.find((s) => s.name === "Athletics")).toMatchObject({
      proficient: true,
      modifier: 5,
    });
    expect(skills.find((s) => s.name === "Stealth")).toMatchObject({
      proficient: false,
      modifier: 0,
    });
  });
});
