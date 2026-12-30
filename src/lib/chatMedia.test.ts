import { describe, expect, it } from "vitest";
import {
  chatMediaPath, emberStickerMessage, gifMessage, giphyStickerMessage, imageMessage, insertAt, isGiphyImageUrl,
  isMediaMessage, mediaFilePath, messagePreview, parseChatMedia, parseGif, voiceMessage,
} from "./chatMedia";

const C = "11111111-1111-4111-8111-111111111111";
const U = "22222222-2222-4222-8222-222222222222";
const R = "33333333-3333-4333-8333-333333333333";
const F = "44444444-4444-4444-8444-444444444444";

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

describe("photos, voice messages and stickers", () => {
  it("builds file places in the campaign and sender folders", () => {
    expect(chatMediaPath(C, U, "jpg", null, F)).toBe(`${C}/${U}/${F}.jpg`);
    expect(chatMediaPath(C, U, "webm", R, F)).toBe(`${C}/${U}/to-${R}/${F}.webm`);
  });

  it("round-trips photos and voice messages", () => {
    const img = imageMessage(`${C}/${U}/${F}.jpg`)!;
    expect(parseChatMedia(img)).toEqual({ kind: "image", path: `${C}/${U}/${F}.jpg` });
    const voice = voiceMessage(`${C}/${U}/to-${R}/${F}.webm`, 7.6)!;
    expect(parseChatMedia(voice)).toEqual({ kind: "voice", path: `${C}/${U}/to-${R}/${F}.webm`, seconds: 8 });
    expect(messagePreview(img)).toBe("Photo");
    expect(messagePreview(voice)).toBe("Voice message (0:08)");
    expect(mediaFilePath(voice)).toBe(`${C}/${U}/to-${R}/${F}.webm`);
  });

  it("refuses other places and wrong kinds", () => {
    expect(imageMessage(`../${U}/${F}.jpg`)).toBeNull();
    expect(imageMessage(`${C}/${U}/${F}.webm`)).toBeNull();
    expect(voiceMessage(`${C}/${U}/${F}.jpg`, 3)).toBeNull();
    expect(parseChatMedia(`::img::${C}/${U}/${F}.svg`)).toBeNull();
    expect(parseChatMedia(`::img::https://evil.example/x.png`)).toBeNull();
  });

  it("handles stickers", () => {
    const s = emberStickerMessage("nat20")!;
    expect(parseChatMedia(s)).toMatchObject({ kind: "sticker", sticker: { id: "nat20" } });
    expect(messagePreview(s)).toBe("Sticker: NAT 20!");
    expect(emberStickerMessage("nope")).toBeNull();
    const g = giphyStickerMessage({ url: "https://media1.giphy.com/media/s/200.gif", title: "Wave" })!;
    expect(parseChatMedia(g)).toEqual({ kind: "sticker", url: "https://media1.giphy.com/media/s/200.gif", title: "Wave" });
    expect(isMediaMessage(g)).toBe(true);
    expect(isMediaMessage("just text")).toBe(false);
    expect(mediaFilePath(g)).toBeNull();
  });
});

describe("insertAt", () => {
  it("inserts at the cursor or over a selection", () => {
    expect(insertAt("hello world", "🔥", 5, 5)).toEqual({ value: "hello🔥 world", cursor: 7 });
    expect(insertAt("hello world", "X", 0, 5)).toEqual({ value: "X world", cursor: 1 });
    expect(insertAt("hi", "!", null, null)).toEqual({ value: "hi!", cursor: 3 });
  });
});
