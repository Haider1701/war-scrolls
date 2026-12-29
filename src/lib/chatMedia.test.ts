import { describe, expect, it } from "vitest";
import { gifMessage, insertAt, isGiphyImageUrl, messagePreview, parseGif } from "./chatMedia";

describe("chat GIFs", () => {
  const url = "https://media2.giphy.com/media/abc123/giphy.gif";

  it("round-trips a GIPHY GIF through the message body", () => {
    const body = gifMessage({ url: `${url}?cid=xyz&rid=giphy.gif`, title: "Dragon | roar\nnow" });
    expect(body).toBe(`::gif::${url}|Dragon roar now`);
    expect(parseGif(body!)).toEqual({ url, title: "Dragon roar now" });
  });

  it("only accepts GIPHY's own https image hosts", () => {
    expect(isGiphyImageUrl(url)).toBe(true);
    expect(isGiphyImageUrl("https://i.giphy.com/abc.webp")).toBe(true);
    expect(isGiphyImageUrl("http://media.giphy.com/media/a/giphy.gif")).toBe(false);
    expect(isGiphyImageUrl("https://media.giphy.com.evil.example/media/a/giphy.gif")).toBe(false);
    expect(isGiphyImageUrl("https://evil.example/giphy.gif")).toBe(false);
    expect(isGiphyImageUrl("https://user@media.giphy.com/media/a/giphy.gif")).toBe(false);
    expect(gifMessage({ url: "https://evil.example/x.gif", title: "" })).toBeNull();
  });

  it("leaves ordinary text and forged markers as text", () => {
    expect(parseGif("hello ::gif::")).toBeNull();
    expect(parseGif("::gif::https://evil.example/x.gif")).toBeNull();
    expect(parseGif(`::gif::${url}\nmore text`)).toBeNull();
  });

  it("shows a short preview for GIF messages", () => {
    expect(messagePreview(`::gif::${url}|Dice roll`)).toBe("GIF: Dice roll");
    expect(messagePreview(`::gif::${url}`)).toBe("GIF");
    expect(messagePreview("a".repeat(70), 10)).toBe("aaaaaaaaaa…");
  });
});

describe("insertAt", () => {
  it("inserts at the cursor or over a selection", () => {
    expect(insertAt("hello world", "🔥", 5, 5)).toEqual({ value: "hello🔥 world", cursor: 7 });
    expect(insertAt("hello world", "X", 0, 5)).toEqual({ value: "X world", cursor: 1 });
    expect(insertAt("hi", "!", null, null)).toEqual({ value: "hi!", cursor: 3 });
  });
});
