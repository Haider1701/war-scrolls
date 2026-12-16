import { describe, expect, it } from "vitest";
import {
  FRESH_TURN,
  addMove,
  moveBudget,
  newTurn,
  sanitizeTurn,
  syncTurn,
  toggleDash,
  toggleUse,
} from "./actionEconomy";

describe("action economy", () => {
  it("toggles each part on and off", () => {
    const a = toggleUse(FRESH_TURN, "reaction");
    expect(a.reaction).toBe(true);
    expect(toggleUse(a, "reaction").reaction).toBe(false);
    expect(a.action).toBe(false);
  });
  it("keeps movement inside the budget", () => {
    expect(addMove(FRESH_TURN, 50, 30).moved).toBe(30);
    expect(addMove({ ...FRESH_TURN, moved: 10 }, -25, 30).moved).toBe(0);
    expect(addMove(FRESH_TURN, 5, 30).moved).toBe(5);
  });
  it("dash uses the action and doubles movement; undo gives it back", () => {
    const d = toggleDash(FRESH_TURN, 30);
    expect(d.action && d.dashed).toBe(true);
    expect(moveBudget(30, d.dashed)).toBe(60);
    const moved = addMove(d, 50, 30);
    expect(moved.moved).toBe(50);
    const undone = toggleDash(moved, 30);
    expect(undone.dashed || undone.action).toBe(false);
    expect(undone.moved).toBe(30);
  });
  it("starts fresh only when a new turn of mine begins", () => {
    const used = { ...FRESH_TURN, action: true, reaction: true, turnKey: "s:1:a" };
    expect(syncTurn(used, "s:1:a")).toBe(used);
    expect(syncTurn(used, null)).toBe(used);
    const fresh = syncTurn(used, "s:2:a");
    expect(fresh).toEqual(newTurn("s:2:a"));
  });
  it("cleans bad saved data", () => {
    expect(sanitizeTurn(null)).toEqual(FRESH_TURN);
    expect(sanitizeTurn({ action: "yes", moved: -5, turnKey: 3 })).toEqual(FRESH_TURN);
    expect(sanitizeTurn({ bonus: true, moved: 15.4 }).moved).toBe(15);
  });
});
