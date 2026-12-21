import { describe, expect, it } from "vitest";
import { turnInfo } from "./initiative";

const r = (id: string, opts: Partial<{ dead: boolean; user: string; char: string }> = {}) => ({
  id,
  name: id,
  is_defeated: !!opts.dead,
  player_user_id: opts.user ?? null,
  character_id: opts.char ?? null,
});

describe("turnInfo", () => {
  const rows = [
    r("goblin"),
    r("orc", { dead: true }),
    r("aria", { user: "u1", char: "c1" }),
    r("brom", { user: "u2" }),
  ];
  it("skips defeated when finding next", () => {
    const t = turnInfo(rows, 0, { userId: "u1" });
    expect(t.current?.id).toBe("goblin");
    expect(t.next?.id).toBe("aria");
    expect(t.meNext).toBe(true);
    expect(t.turnsUntilMine).toBe(1);
  });
  it("knows my turn by character too", () => {
    const t = turnInfo(rows, 2, { userId: "other", characterId: "c1" });
    expect(t.myTurn).toBe(true);
    expect(t.turnsUntilMine).toBe(0);
    expect(t.next?.id).toBe("brom");
  });
  it("wraps around", () => {
    const t = turnInfo(rows, 3, { userId: "u1" });
    expect(t.next?.id).toBe("goblin");
    expect(t.turnsUntilMine).toBe(2);
  });
  it("handles not in fight and empty", () => {
    expect(turnInfo(rows, 0, { userId: "zz" }).turnsUntilMine).toBeNull();
    expect(turnInfo([], 0, { userId: "u1" }).current).toBeNull();
    expect(turnInfo(rows, 99, { userId: "u2" }).myTurn).toBe(true);
  });
});
