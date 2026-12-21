import { describe, expect, it } from "vitest";
import { forcedMarchDCs, milesPerDay, planTravel, sanitizeTravel } from "./travel";

const always = (v: number) => () => v;

describe("travel planner", () => {
  it("uses 30/24/18 miles a day and halves it in hard ground", () => {
    expect(milesPerDay("fast", "road", 8)).toBe(30);
    expect(milesPerDay("normal", "road", 8)).toBe(24);
    expect(milesPerDay("slow", "road", 8)).toBe(18);
    expect(milesPerDay("normal", "forest", 8)).toBe(12);
  });
  it("splits a trip into days and ends exactly at zero", () => {
    const p = planTravel(
      {
        miles: 60,
        pace: "normal",
        terrain: "road",
        hoursPerDay: 8,
        travellers: 4,
        encounterOneIn: 0,
      },
      always(0.5),
    );
    expect(p.days.map((d) => d.miles)).toEqual([24, 24, 12]);
    expect(p.days.at(-1)?.milesLeft).toBe(0);
    expect(p.foodLb).toBe(12);
    expect(p.waterGal).toBe(12);
  });
  it("doubles water in the heat", () => {
    expect(planTravel({ miles: 24, travellers: 3, hot: true, encounterOneIn: 0 }).waterGal).toBe(6);
  });
  it("asks for a save after each hour past eight", () => {
    expect(forcedMarchDCs(8)).toEqual([]);
    expect(forcedMarchDCs(10)).toEqual([11, 12]);
    const p = planTravel({ miles: 30, hoursPerDay: 10, encounterOneIn: 0 });
    expect(p.days[0].forcedMarchDCs).toEqual([11, 12]);
  });
  it("rolls encounters: a 1 hits, anything else misses", () => {
    expect(
      planTravel({ miles: 24, encounterOneIn: 6, checksPerDay: 3 }, always(0)).days[0].encounters,
    ).toEqual([1, 2, 3]);
    expect(
      planTravel({ miles: 24, encounterOneIn: 6, checksPerDay: 3 }, always(0.99)).days[0]
        .encounters,
    ).toEqual([]);
  });
  it("cleans bad input and never loops forever", () => {
    const t = sanitizeTravel({
      miles: -5,
      pace: "zoom" as never,
      terrain: "moon" as never,
      hoursPerDay: 99,
    });
    expect(t).toMatchObject({ miles: 0, pace: "normal", terrain: "road", hoursPerDay: 16 });
    expect(
      planTravel({ miles: 1e9, hoursPerDay: 1, pace: "slow", terrain: "swamp" }).days.length,
    ).toBeLessThanOrEqual(365);
    expect(planTravel({ miles: 0 }).days).toEqual([]);
  });
});
