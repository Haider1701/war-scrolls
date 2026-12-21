import { describe, expect, it } from "vitest";
import { effectiveTurnStyle, leafSlice, turnDirection } from "./pageTurn";

describe("effectiveTurnStyle", () => {
  it("defaults to the book turn on a normal device", () => {
    expect(effectiveTurnStyle({ saved: null, reducedMotion: false, cores: 8, memoryGb: 8 })).toBe(
      "book",
    );
  });
  it("uses the simple slide on weak or data-saving devices", () => {
    expect(effectiveTurnStyle({ saved: null, reducedMotion: false, cores: 2 })).toBe("simple");
    expect(effectiveTurnStyle({ saved: null, reducedMotion: false, cores: 8, memoryGb: 1 })).toBe(
      "simple",
    );
    expect(effectiveTurnStyle({ saved: null, reducedMotion: false, saveData: true })).toBe(
      "simple",
    );
  });
  it("the reader's choice wins", () => {
    expect(effectiveTurnStyle({ saved: "book", reducedMotion: false, cores: 2 })).toBe("book");
    expect(effectiveTurnStyle({ saved: "off", reducedMotion: false })).toBe("off");
  });
  it("reduced motion never gets the 3D turn", () => {
    expect(effectiveTurnStyle({ saved: "book", reducedMotion: true })).toBe("simple");
    expect(effectiveTurnStyle({ saved: null, reducedMotion: true })).toBe("simple");
    expect(effectiveTurnStyle({ saved: "off", reducedMotion: true })).toBe("off");
  });
});

describe("turnDirection", () => {
  const order = ["cover", "table", "stats", "spells"];
  it("forward and back", () => {
    expect(turnDirection(order, "cover", "stats")).toBe("next");
    expect(turnDirection(order, "spells", "table")).toBe("prev");
  });
  it("unknown pages count as forward", () => {
    expect(turnDirection(order, "cover", "lore")).toBe("next");
    expect(turnDirection(order, "lore", "cover")).toBe("next");
  });
});

describe("leafSlice", () => {
  it("covers the visible part of a page that starts below the top bar", () => {
    expect(leafSlice({ newTop: 120, newHeight: 3000, oldHeight: 2000, viewport: 800 })).toEqual({
      top: 0,
      height: 680,
    });
  });
  it("starts where the screen starts when the page is scrolled", () => {
    expect(leafSlice({ newTop: -500, newHeight: 3000, oldHeight: 1200, viewport: 800 })).toEqual({
      top: 500,
      height: 800,
    });
  });
  it("is no taller than the pages on a short page", () => {
    expect(leafSlice({ newTop: 100, newHeight: 300, oldHeight: 250, viewport: 800 })).toEqual({
      top: 0,
      height: 300,
    });
  });
  it("is empty when the page is off screen", () => {
    expect(leafSlice({ newTop: 900, newHeight: 300, oldHeight: 300, viewport: 800 }).height).toBe(
      0,
    );
  });
});
