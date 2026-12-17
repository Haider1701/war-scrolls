import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SKIN,
  DICE_SKINS,
  readDiceLook,
  restingTilt,
  saveDiceLook,
  skinById,
} from "./diceSkins";

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  clear: () => store.clear(),
};
(globalThis as any).window = (globalThis as any).window ?? { dispatchEvent: () => true };

describe("dice skins", () => {
  afterEach(() => store.clear());
  it("falls back to the default skin", () => {
    expect(skinById("nope")).toBe(DEFAULT_SKIN);
    expect(skinById(null)).toBe(DEFAULT_SKIN);
  });
  it("has unique ids", () => {
    expect(new Set(DICE_SKINS.map((s) => s.id)).size).toBe(DICE_SKINS.length);
  });
  it("saves and reads the look", () => {
    expect(readDiceLook().tumble).toBe(true);
    saveDiceLook({ skin: "frost", tumble: false });
    const look = readDiceLook();
    expect(look.skin.id).toBe("frost");
    expect(look.tumble).toBe(false);
  });
  it("tilts stay small", () => {
    for (let v = 0; v < 30; v++) {
      const t = restingTilt(v);
      expect(Math.abs(t.x)).toBeLessThanOrEqual(12);
      expect(Math.abs(t.y)).toBeLessThanOrEqual(15);
    }
  });
});
