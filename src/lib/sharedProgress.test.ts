import { describe, expect, it } from "vitest";
import {
  daysUntil,
  levelForXp,
  sortCalendarEvents,
  splitXp,
  whenText,
  xpProgress,
  XP_THRESHOLDS,
  ACHIEVEMENT_PRESETS,
  DOWNTIME_ACTIVITIES,
} from "./sharedProgress";

describe("XP", () => {
  it("matches the 5e table", () => {
    expect(XP_THRESHOLDS).toHaveLength(20);
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(299)).toBe(1);
    expect(levelForXp(300)).toBe(2);
    expect(levelForXp(6500)).toBe(5);
    expect(levelForXp(354999)).toBe(19);
    expect(levelForXp(1e9)).toBe(20);
    expect(levelForXp(-5)).toBe(1);
    expect(levelForXp(Number.NaN)).toBe(1);
  });
  it("shows progress to the next level", () => {
    expect(xpProgress(600)).toEqual({ level: 2, next: 900, left: 300, percent: 50 });
    expect(xpProgress(400000)).toEqual({ level: 20, next: null, left: 0, percent: 100 });
  });
  it("splits a reward evenly and rounds down", () => {
    expect(splitXp(1000, 3)).toBe(333);
    expect(splitXp(1000, 0)).toBe(1000);
    expect(splitXp(-50, 2)).toBe(0);
  });
});

describe("calendar events", () => {
  const today = { year: 5, month: 3, day: 10 };
  it("counts days to one-time and yearly events", () => {
    expect(daysUntil(today, { year: 5, month: 3, day: 12 })).toBe(2);
    expect(daysUntil(today, { year: 5, month: 3, day: 8 })).toBe(-2);
    expect(daysUntil(today, { year: 6, month: 3, day: 10 })).toBe(360);
    expect(daysUntil(today, { year: null, month: 3, day: 10 })).toBe(0);
    expect(daysUntil(today, { year: null, month: 3, day: 9 })).toBe(359);
    expect(daysUntil(today, { year: null, month: 4, day: 1 })).toBe(21);
  });
  it("puts upcoming first, then past", () => {
    const base = { note: "", visible_to_players: true };
    const out = sortCalendarEvents(today, [
      { id: "past", year: 5, month: 1, day: 1, title: "Old", ...base },
      { id: "far", year: null, month: 12, day: 1, title: "Far", ...base },
      { id: "soon", year: 5, month: 3, day: 11, title: "Soon", ...base },
    ]);
    expect(out.map((e) => e.id)).toEqual(["soon", "far", "past"]);
  });
  it("words the distance", () => {
    expect(whenText(0)).toBe("Today");
    expect(whenText(1)).toBe("Tomorrow");
    expect(whenText(5)).toBe("In 5 days");
    expect(whenText(-3)).toBe("3 days ago");
  });
});

describe("lists", () => {
  it("has unique ids and titles", () => {
    expect(new Set(DOWNTIME_ACTIVITIES.map((a) => a.id)).size).toBe(DOWNTIME_ACTIVITIES.length);
    expect(new Set(ACHIEVEMENT_PRESETS.map((a) => a.title)).size).toBe(ACHIEVEMENT_PRESETS.length);
  });
});
