import { describe, expect, it } from "vitest";
import { BASE_FONTS_URL, FONT_PAIRS, GOOGLE_FONTS_URL, fontsUrl } from "./themes";
import { loadWithRetry } from "./lazyNamed";

describe("fonts", () => {
  it("loads only the default pair with the page", () => {
    expect(BASE_FONTS_URL).toContain("family=Cinzel:");
    expect(BASE_FONTS_URL).toContain("family=Alegreya:");
    expect(BASE_FONTS_URL.match(/family=/g)).toHaveLength(2);
    expect(BASE_FONTS_URL.endsWith("&display=swap")).toBe(true);
  });
  it("still has every pair for the theme picker", () => {
    for (const p of FONT_PAIRS) {
      for (const f of [p.heading, p.body])
        expect(GOOGLE_FONTS_URL).toContain("family=" + f.replace(/ /g, "+"));
    }
  });
  it("skips unknown families and repeats", () => {
    expect(fontsUrl(["Lora", "Lora", "Nope"]).match(/family=/g)).toHaveLength(1);
  });
});

describe("loading a screen's code", () => {
  it("tries a second time before giving up", async () => {
    let n = 0;
    const get = loadWithRetry(async () => {
      n++;
      if (n === 1) throw new Error("blip");
      return "ok";
    });
    expect(await get()).toBe("ok");
    expect(n).toBe(2);
  });
  it("passes the error on when both tries fail (no page to reload in tests)", async () => {
    const get = loadWithRetry(async () => {
      throw new Error("gone");
    });
    await expect(get()).rejects.toThrow("gone");
  });
});
