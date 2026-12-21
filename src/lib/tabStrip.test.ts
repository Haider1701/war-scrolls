import { describe, expect, it } from "vitest";
import { scrollLeftToShow } from "./tabStrip";

describe("scrollLeftToShow", () => {
  it("leaves the row alone when the tab is already in view", () => {
    expect(scrollLeftToShow({ tabLeft: 100, tabWidth: 80, scrollLeft: 0, viewWidth: 400 })).toBe(0);
  });
  it("scrolls right just far enough for a tab past the right edge", () => {
    // tab spans 600..700, plus 24 of room = 724; view is 400 wide
    expect(scrollLeftToShow({ tabLeft: 600, tabWidth: 100, scrollLeft: 0, viewWidth: 400 })).toBe(
      324,
    );
  });
  it("scrolls left for a tab before the left edge", () => {
    expect(scrollLeftToShow({ tabLeft: 50, tabWidth: 100, scrollLeft: 300, viewWidth: 400 })).toBe(
      26,
    );
  });
  it("never goes below zero", () => {
    expect(scrollLeftToShow({ tabLeft: 10, tabWidth: 100, scrollLeft: 200, viewWidth: 400 })).toBe(
      0,
    );
  });
  it("lines up a tab wider than the view with its left edge", () => {
    expect(scrollLeftToShow({ tabLeft: 500, tabWidth: 380, scrollLeft: 0, viewWidth: 400 })).toBe(
      476,
    );
  });
});
