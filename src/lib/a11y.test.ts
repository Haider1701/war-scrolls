import { describe, expect, it } from "vitest";
import { contrastRatio, ensureContrast, parseHex, toHex } from "./a11y";

describe("contrast", () => {
  it("black on white is 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });
  it("same colour is 1", () => {
    expect(contrastRatio("#7f9d7c", "#7f9d7c")).toBeCloseTo(1, 5);
  });
  it("parses short hex and rejects junk", () => {
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    expect(parseHex("red")).toBeNull();
    expect(toHex([255, 0, 16])).toBe("#ff0010");
  });
});

describe("ensureContrast", () => {
  it("leaves passing colours alone", () => {
    expect(ensureContrast("#b38f5a", "#241808")).toBe("#b38f5a");
  });
  it("lightens dim text on a dark page until readable", () => {
    const out = ensureContrast("#4a3a20", "#1b1205");
    expect(contrastRatio(out, "#1b1205")).toBeGreaterThanOrEqual(4.5);
  });
  it("darkens pale text on a light page", () => {
    const out = ensureContrast("#e0d0b0", "#f4e6c8");
    expect(contrastRatio(out, "#f4e6c8")).toBeGreaterThanOrEqual(4.5);
  });
  it("returns invalid input unchanged", () => {
    expect(ensureContrast("not-a-colour", "#000")).toBe("not-a-colour");
  });
  it("every built-in muted colour passes on its page", () => {
    const pairs: [string, string][] = [
      ["#b38f5a", "#241808"], // ember
      ["#8aa6c2", "#0e1e36"], // frost
      ["#d6b47c", "#503820"], // tome (dark parts)
      ["#a585c4", "#1c0a2a"], // shadow
      ["#7f9d7c", "#142612"], // druid
    ];
    for (const [fg, bg] of pairs) expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
