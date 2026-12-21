import { describe, expect, it } from "vitest";
import {
  buildPortraitPrompt,
  classWords,
  cleanText,
  imageMimeFromBase64,
  isPortraitStyle,
} from "./portraitPrompt";

describe("portrait prompt", () => {
  it("describes the character without the name or levels", () => {
    const p = buildPortraitPrompt(
      {
        race: "Tiefling",
        class_level: "Warlock 5",
        class_level_2: "Bard 2",
        background: "Charlatan",
      },
      "painted",
      "red skin, curled horns",
    );
    expect(p).toContain("character: a Tiefling Warlock and Bard, with a Charlatan background.");
    expect(p).toContain("Appearance: red skin, curled horns.");
    expect(p).toContain("oil-painted");
    expect(p).not.toMatch(/\b5\b|\b2\b/);
  });
  it("falls back when the sheet is empty", () => {
    expect(buildPortraitPrompt({}, "ink", "")).toMatch(
      /^Portrait of a Dungeons & Dragons character: an adventurer\. Style: /,
    );
  });
  it("flattens and caps the player's words", () => {
    const p = buildPortraitPrompt(
      { race: "Elf" },
      "dark",
      "line one\nline two\u0000" + "x".repeat(500),
    );
    expect(p).not.toContain("\n");
    expect(p).not.toContain("\u0000");
    expect(p.match(/Appearance: (.*?)\. Style/)![1].length).toBeLessThanOrEqual(300);
  });
  it("cleans text and class words", () => {
    expect(cleanText("  a \t b  ", 10)).toBe("a b");
    expect(cleanText(42, 10)).toBe("");
    expect(classWords("Fighter 3", null)).toBe("Fighter");
  });
  it("knows the styles", () => {
    expect(isPortraitStyle("heroic")).toBe(true);
    expect(isPortraitStyle("toString")).toBe(false);
    expect(isPortraitStyle(undefined)).toBe(false);
  });
  it("reads the picture type", () => {
    expect(imageMimeFromBase64("iVBORw0KGgoAAA")).toBe("image/png");
    expect(imageMimeFromBase64("/9j/4AAQ")).toBe("image/jpeg");
    expect(imageMimeFromBase64("UklGRiQ")).toBe("image/webp");
    expect(imageMimeFromBase64("PHN2Zz4=")).toBeNull();
  });
});
