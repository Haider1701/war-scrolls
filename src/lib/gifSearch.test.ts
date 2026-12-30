import { describe, expect, it } from "vitest";
import { giphyRequestUrl, toGifResults } from "./gifSearch";

describe("gif search", () => {
  it("asks for trending with no words and search with words", () => {
    expect(giphyRequestUrl("k", "", 0)).toMatch(/^https:\/\/api\.giphy\.com\/v1\/gifs\/trending\?/);
    expect(giphyRequestUrl("k", "wave", 0, 24, "stickers")).toMatch(/\/v1\/stickers\/search\?/);
    const u = new URL(giphyRequestUrl("k", "  dragon fire ", 48));
    expect(u.pathname).toBe("/v1/gifs/search");
    expect(u.searchParams.get("q")).toBe("dragon fire");
    expect(u.searchParams.get("offset")).toBe("48");
    expect(u.searchParams.get("rating")).toBe("pg-13");
  });

  it("keeps only GIPHY image addresses", () => {
    const out = toGifResults({
      data: [
        { id: "a", title: "Roar", images: { fixed_height: { url: "https://media1.giphy.com/media/a/200.gif", width: "356", height: "200" }, fixed_width_downsampled: { url: "https://media1.giphy.com/media/a/200w_d.gif" } } },
        { id: "b", title: "Bad", images: { fixed_height: { url: "https://evil.example/x.gif" } } },
        null,
      ],
    });
    expect(out).toEqual([{ id: "a", title: "Roar", preview: "https://media1.giphy.com/media/a/200w_d.gif", url: "https://media1.giphy.com/media/a/200.gif", width: 356, height: 200 }]);
    expect(toGifResults({})).toEqual([]);
  });
});
