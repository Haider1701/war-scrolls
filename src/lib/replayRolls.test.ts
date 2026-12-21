import { describe, expect, it } from "vitest";
import type { Move } from "./battleStory";
import {
  rollLine,
  rollsAfterLastMove,
  rollsAtStep,
  rollWindow,
  type ReplayRoll,
} from "./replayRolls";

const at = (min: number) => new Date(Date.UTC(2026, 11, 16, 20, min)).toISOString();
const move = (id: number, min: number): Move => ({
  id,
  token_id: "t",
  x0: 0,
  y0: 0,
  x1: 1,
  y1: 1,
  round: 1,
  at: at(min),
});
const roll = (id: string, min: number, extra: Partial<ReplayRoll> = {}): ReplayRoll => ({
  id,
  roller_name: "Aria",
  label: "Attack",
  total: 15,
  crit: null,
  damage_total: null,
  visibility: "party",
  created_at: at(min),
  ...extra,
});
const moves = [move(1, 20), move(2, 25), move(3, 30)];
const rolls = [
  roll("old", 5),
  roll("init", 15),
  roll("a", 22),
  roll("b", 25),
  roll("c", 28),
  roll("after", 40),
];

describe("replay rolls", () => {
  it("puts each roll with the move it led up to", () => {
    expect(rollsAtStep(rolls, moves, 0)).toEqual([]);
    expect(rollsAtStep(rolls, moves, 1).map((r) => r.id)).toEqual(["init"]);
    expect(rollsAtStep(rolls, moves, 2).map((r) => r.id)).toEqual(["a", "b"]);
    expect(rollsAtStep(rolls, moves, 3).map((r) => r.id)).toEqual(["c"]);
    expect(rollsAtStep(rolls, moves, 99).map((r) => r.id)).toEqual(["c"]);
    expect(rollsAfterLastMove(rolls, moves).map((r) => r.id)).toEqual(["after"]);
    expect(rollsAtStep(rolls, [], 1)).toEqual([]);
  });
  it("loads from a little before the first move", () => {
    const w = rollWindow(moves, Date.UTC(2026, 11, 16, 21, 0))!;
    expect(w.from).toBe(at(10));
    expect(w.to).toBe(new Date(Date.UTC(2026, 11, 16, 21, 0)).toISOString());
    expect(rollWindow([])).toBeNull();
  });
  it("writes a short line", () => {
    expect(rollLine(roll("x", 1, { crit: "hit", total: 25, damage_total: 14 }))).toBe(
      "Aria · Attack: 25 (natural 20) · 14 damage",
    );
    expect(rollLine(roll("y", 1))).toBe("Aria · Attack: 15");
  });
});
