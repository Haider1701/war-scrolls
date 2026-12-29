import { describe, expect, it } from "vitest";
import { cantripsGainedAtLevel, spellsLearnedAtLevel } from "./levelUpData";

const known = (cls: string, start: number, to: number) => {
  let n = start;
  for (let l = 2; l <= to; l++) n += spellsLearnedAtLevel(cls, l);
  return n;
};

describe("spells learned per level (PHB tables)", () => {
  it("Bard spells known match the table at every level", () => {
    const table = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22];
    table.forEach((n, i) => expect(known("Bard", 4, i + 1), `level ${i + 1}`).toBe(n));
  });
  it("Rangers learn two spells at level 2", () => {
    const table = [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11];
    table.forEach((n, i) => expect(known("Ranger", 0, i + 1), `level ${i + 1}`).toBe(n));
  });
  it("Artificers get cantrips at 10 and 14 only", () => {
    expect([4, 10, 14].map((l) => cantripsGainedAtLevel("Artificer", l))).toEqual([0, 1, 1]);
  });
});
