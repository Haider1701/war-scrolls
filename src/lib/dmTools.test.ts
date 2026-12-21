import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TABLES,
  DEFAULT_MONTHS,
  advanceCalendar,
  formatCalendar,
  parseEntries,
  rollOnTable,
  sanitizeCalendar,
} from "./dmTools";

describe("calendar", () => {
  const start = sanitizeCalendar({ year: 1492, month: 12, day: 29, era: "DR" });
  it("advances across months and years", () => {
    expect(advanceCalendar(start, 1)).toMatchObject({ year: 1492, month: 12, day: 30 });
    expect(advanceCalendar(start, 2)).toMatchObject({ year: 1493, month: 1, day: 1 });
    expect(advanceCalendar(start, 360)).toMatchObject({ year: 1493, month: 12, day: 29 });
  });
  it("goes backwards", () => {
    expect(advanceCalendar(sanitizeCalendar({ year: 5, month: 1, day: 1 }), -1)).toMatchObject({
      year: 4,
      month: 12,
      day: 30,
    });
  });
  it("formats a readable date", () => {
    expect(formatCalendar(start)).toBe("29th of Longnight, year 1492 DR");
    expect(formatCalendar(sanitizeCalendar({ day: 1, month: 2, year: 3 }))).toBe(
      "1st of Thawing, year 3",
    );
    expect(formatCalendar(sanitizeCalendar({ day: 12, month: 1, year: 3 }))).toBe(
      "12th of Deepwinter, year 3",
    );
  });
  it("cleans bad stored values", () => {
    expect(sanitizeCalendar("nope")).toMatchObject({
      year: 1,
      month: 1,
      day: 1,
      months: DEFAULT_MONTHS,
    });
    expect(sanitizeCalendar({ month: 40, day: -3, months: ["a"] })).toMatchObject({
      month: 12,
      day: 1,
      months: DEFAULT_MONTHS,
    });
  });
});

describe("random tables", () => {
  it("parses one entry per line", () => {
    expect(parseEntries("A\n\n  B  \r\nC")).toEqual(["A", "B", "C"]);
    expect(parseEntries(Array.from({ length: 150 }, (_, i) => `x${i}`).join("\n"))).toHaveLength(
      100,
    );
  });
  it("rolls inside the table", () => {
    expect(rollOnTable([], () => 0.5)).toBeNull();
    expect(rollOnTable(["a", "b", "c"], () => 0)).toEqual({ index: 0, entry: "a" });
    expect(rollOnTable(["a", "b", "c"], () => 0.9999)).toEqual({ index: 2, entry: "c" });
  });
  it("built-in tables have entries", () => {
    for (const t of BUILT_IN_TABLES) expect(t.entries.length).toBeGreaterThanOrEqual(10);
  });
});
