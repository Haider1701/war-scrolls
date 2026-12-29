import { describe, expect, it } from "vitest";
import { elapsedMs, formatClock, formatShort, isLiveNow, isRunning, type LiveSession } from "./liveSession";

const base: LiveSession = {
  id: "s1",
  campaign_id: "c1",
  started_by: "d1",
  title: "",
  started_at: "2026-12-17T10:00:00.000Z",
  paused_at: null,
  paused_ms: 0,
  ended_at: null,
};
const at = (iso: string) => new Date(iso).getTime();

describe("elapsedMs", () => {
  it("counts from the start while running", () => {
    expect(elapsedMs(base, at("2026-12-17T11:05:09.000Z"))).toBe(65 * 60_000 + 9_000);
  });
  it("leaves out earlier breaks", () => {
    expect(elapsedMs({ ...base, paused_ms: 10 * 60_000 }, at("2026-12-17T11:00:00.000Z"))).toBe(50 * 60_000);
  });
  it("stands still during a break", () => {
    const s = { ...base, paused_at: "2026-12-17T10:30:00.000Z" };
    expect(elapsedMs(s, at("2026-12-17T10:45:00.000Z"))).toBe(30 * 60_000);
    expect(elapsedMs(s, at("2026-12-17T12:00:00.000Z"))).toBe(30 * 60_000);
  });
  it("stops at the end, whatever the clock says now", () => {
    const s = { ...base, ended_at: "2026-12-17T13:00:00.000Z", paused_ms: 15 * 60_000 };
    expect(elapsedMs(s, at("2026-12-18T00:00:00.000Z"))).toBe(165 * 60_000);
  });
  it("never goes below zero, even with a wrong device clock", () => {
    expect(elapsedMs(base, at("2026-12-17T09:00:00.000Z"))).toBe(0);
    expect(elapsedMs({ ...base, paused_ms: 99 * 3600_000 }, at("2026-12-17T11:00:00.000Z"))).toBe(0);
  });
  it("handles no session and junk dates", () => {
    expect(elapsedMs(null)).toBe(0);
    expect(elapsedMs({ ...base, started_at: "nope" })).toBe(0);
  });
});

describe("formatClock / formatShort", () => {
  it("formats hours, minutes and seconds", () => {
    expect(formatClock(0)).toBe("0:00:00");
    expect(formatClock(65 * 60_000 + 9_000)).toBe("1:05:09");
    expect(formatClock(100 * 3600_000)).toBe("100:00:00");
    expect(formatClock(-5)).toBe("0:00:00");
  });
  it("gives a short label", () => {
    expect(formatShort(5 * 60_000 + 59_000)).toBe("5 min");
    expect(formatShort(65 * 60_000)).toBe("1 h 05 min");
  });
  it("knows when a session is running", () => {
    expect(isRunning(base)).toBe(true);
    expect(isRunning({ ...base, ended_at: base.started_at })).toBe(false);
    expect(isRunning(null)).toBe(false);
  });
});

describe("isLiveNow", () => {
  it("counts an open session that is not on a break", () => {
    expect(isLiveNow(base, at("2026-12-17T11:00:00.000Z"))).toBe(true);
  });
  it("leaves out a break, an ended session and a session left open for half a day", () => {
    expect(isLiveNow({ ...base, paused_at: "2026-12-17T10:30:00.000Z" }, at("2026-12-17T11:00:00.000Z"))).toBe(false);
    expect(isLiveNow({ ...base, ended_at: "2026-12-17T10:30:00.000Z" }, at("2026-12-17T11:00:00.000Z"))).toBe(false);
    expect(isLiveNow(base, at("2026-12-18T00:00:00.000Z"))).toBe(false);
    expect(isRunning(base)).toBe(true);
  });
});
