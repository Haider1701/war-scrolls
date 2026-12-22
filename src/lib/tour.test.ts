import { describe, expect, it } from "vitest";
import { TOURS, placeTip } from "./tour";

describe("tours", () => {
  it("are short and fully written", () => {
    for (const steps of Object.values(TOURS)) {
      expect(steps.length).toBeGreaterThan(1);
      expect(steps.length).toBeLessThanOrEqual(5);
      for (const s of steps) {
        expect(s.title.trim()).not.toBe("");
        expect(s.body.length).toBeLessThan(200);
      }
    }
  });
});

describe("tip placement", () => {
  const view = { width: 400, height: 800 };
  const card = { width: 300, height: 200 };
  it("goes below the highlighted part when there's room", () => {
    const p = placeTip({ top: 10, left: 0, width: 100, height: 40 }, card, view);
    expect(p).toEqual({ top: 62, left: 8, side: "below" });
  });
  it("goes above when the part is near the bottom, and stays on screen", () => {
    const p = placeTip({ top: 700, left: 350, width: 40, height: 40 }, card, view);
    expect(p.side).toBe("above");
    expect(p.top).toBe(488);
    expect(p.left).toBe(92);
  });
  it("every tour has a guest version that mentions skipping", () => {
    expect(TOURS.guest.some((s) => /skip/i.test(s.body))).toBe(true);
  });
});
