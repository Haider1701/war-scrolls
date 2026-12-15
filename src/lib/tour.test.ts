import { describe, expect, it } from "vitest";
import { TOURS } from "./tour";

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
