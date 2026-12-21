import { describe, expect, it } from "vitest";
import {
  bestOption,
  calendarLink,
  cleanOptions,
  localToIso,
  sameTime,
  tallyPoll,
} from "./schedule";

describe("schedule", () => {
  it("tallies answers and ignores bad votes", () => {
    const t = tallyPoll(3, [{ answers: [2, 1, 0] }, { answers: [2, 0, 0] }, { answers: [2, 2] }]);
    expect(t[0]).toMatchObject({ yes: 2, maybe: 0, no: 0, score: 4 });
    expect(t[1]).toMatchObject({ yes: 0, maybe: 1, no: 1 });
    expect(t[2].no).toBe(2);
  });
  it("picks the time with fewest can't, then most can", () => {
    expect(bestOption(tallyPoll(2, [{ answers: [2, 2] }, { answers: [0, 1] }]))).toBe(1);
    expect(bestOption(tallyPoll(2, [{ answers: [2, 2] }, { answers: [2, 2] }]))).toBe(0);
    expect(bestOption(tallyPoll(2, []))).toBeNull();
    expect(bestOption([])).toBeNull();
  });
  it("cleans options", () => {
    const a = "2026-12-21T15:00:00.000Z",
      b = "2026-12-20T15:00:00.000Z";
    expect(cleanOptions([a, b, a, "nope"])).toEqual([b, a]);
    expect(
      cleanOptions(
        Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 0, i + 1)).toISOString()),
      ),
    ).toHaveLength(12);
  });
  it("reads typed dates", () => {
    expect(localToIso("2026-12-20", "19:30")).toMatch(/^2026-12-2\dT/);
    expect(localToIso("20/12/2026", "19:30")).toBeNull();
    expect(localToIso("2026-12-20", "")).toBeNull();
  });
  it("compares instants", () => {
    expect(sameTime("2026-12-20T15:00:00Z", "2026-12-20 20:00:00+05")).toBe(true);
    expect(sameTime(null, "2026-12-20T15:00:00Z")).toBe(false);
  });
  it("builds a calendar link", () => {
    expect(calendarLink("Game night", "2026-12-20T15:00:00Z")).toContain(
      "dates=20261220T150000Z/20261220T180000Z",
    );
  });
});
