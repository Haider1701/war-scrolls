import { describe, expect, it } from "vitest";
import {
  NEW_TIMER,
  PREP_TEMPLATES,
  breakDue,
  crToXp,
  elapsed,
  encounterBudget,
  formatDuration,
  generateNpc,
  markBreak,
  npcToText,
  pauseTimer,
  resetTimer,
  sanitizeAbilities,
  sanitizeTimer,
  sinceBreak,
  splitBlocks,
  startTimer,
} from "./dmToolkit";

const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe("quick NPC", () => {
  it("builds a full NPC from the tables", () => {
    const n = generateNpc(seq(0));
    expect(n.name).toBe("Aldric Ashdown");
    expect(n.ancestry).toBe("Human");
    expect(Object.values(n).every((v) => typeof v === "string" && v.length > 0)).toBe(true);
    const last = generateNpc(seq(0.9999));
    expect(last.name).toBe("Zara Underhill");
  });
  it("writes the secret last", () => {
    const t = npcToText(generateNpc(seq(0.5)));
    expect(t.split("\n").pop()).toMatch(/^Secret \(DM only\)/);
  });
});

describe("prep templates", () => {
  it("all have items that fit the prep list", () => {
    for (const t of PREP_TEMPLATES) {
      expect(t.items.length).toBeGreaterThan(2);
      for (const i of t.items) expect(i.length).toBeLessThanOrEqual(200);
    }
  });
});

describe("encounter budget", () => {
  const th: [number, number, number, number] = [100, 200, 300, 400];
  it("finds the next step and XP left", () => {
    expect(encounterBudget(150, th).next).toEqual({ name: "Medium", xpLeft: 50 });
    expect(encounterBudget(0, th).next).toEqual({ name: "Easy", xpLeft: 100 });
    expect(encounterBudget(500, th).next).toBeNull();
    expect(encounterBudget(500, th).percent).toBe(100);
    expect(encounterBudget(200, th).percent).toBe(50);
  });
  it("maps CR to XP", () => {
    expect(crToXp("1/4")).toBe(50);
    expect(crToXp("5")).toBe(1800);
    expect(crToXp("x")).toBe(0);
  });
});

describe("custom monsters", () => {
  it("cleans ability scores", () => {
    expect(sanitizeAbilities({ str: 40, dex: "12", con: null, int: 0 })).toEqual({
      str: 30,
      dex: 12,
      con: 10,
      int: 1,
      wis: 10,
      cha: 10,
    });
    expect(sanitizeAbilities("bad").cha).toBe(10);
  });
  it("splits action text", () => {
    expect(splitBlocks("Bite. Melee +4, 1d6.\n\nRoar: everyone scared\nplain line")).toEqual([
      { name: "Bite", desc: "Melee +4, 1d6." },
      { name: "Roar", desc: "everyone scared" },
      { name: "", desc: "plain line" },
    ]);
  });
});

describe("session timer", () => {
  it("counts play time without pauses", () => {
    let t = startTimer(NEW_TIMER, 0);
    t = pauseTimer(t, 10 * 60000);
    expect(elapsed(t, 50 * 60000)).toBe(10 * 60000);
    t = startTimer(t, 20 * 60000);
    expect(elapsed(t, 30 * 60000)).toBe(20 * 60000);
  });
  it("warns when a break is due and resets after a break", () => {
    let t = { ...startTimer(NEW_TIMER, 0), breakEvery: 60 };
    expect(breakDue(t, 59 * 60000)).toBe(false);
    expect(breakDue(t, 60 * 60000)).toBe(true);
    t = markBreak(t, 60 * 60000);
    expect(sinceBreak(t, 70 * 60000)).toBe(10 * 60000);
    expect(breakDue(t, 70 * 60000)).toBe(false);
    expect(breakDue(pauseTimer(t, 200 * 60000), 300 * 60000)).toBe(false);
  });
  it("sanitizes stored state and resets", () => {
    expect(sanitizeTimer({ startedAt: "x", breakEvery: 5 })).toEqual(NEW_TIMER);
    expect(sanitizeTimer({ startedAt: 5, breakEvery: 45 }).breakEvery).toBe(45);
    expect(resetTimer({ ...NEW_TIMER, startedAt: 9, breakEvery: 30 })).toEqual({
      ...NEW_TIMER,
      breakEvery: 30,
    });
  });
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0:00:00");
    expect(formatDuration(3723000)).toBe("1:02:03");
  });
});

describe("CR_LIST order", () => {
  it("runs from lowest to highest, fractions first", async () => {
    const { CR_LIST } = await import("./dmToolkit");
    expect(CR_LIST.slice(0, 5)).toEqual(["0", "1/8", "1/4", "1/2", "1"]);
    expect(CR_LIST[CR_LIST.length - 1]).toBe("30");
  });
});
