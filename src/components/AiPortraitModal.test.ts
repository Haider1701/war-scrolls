import { describe, expect, it } from "vitest";
import { readPortraitReply } from "./AiPortraitModal";

describe("readPortraitReply", () => {
  it("returns the picture", () => {
    expect(readPortraitReply(200, true, { image: "abc", mime: "image/png" })).toEqual({ picture: { b64: "abc", mime: "image/png" } });
  });
  it("shows the server's message", () => {
    expect(readPortraitReply(429, false, { error: "The painter is busy." })).toEqual({ error: "The painter is busy." });
  });
  it("explains a timeout page that isn't JSON", () => {
    expect(readPortraitReply(504, false, null).error).toMatch(/too long/);
  });
  it("explains an expired sign-in", () => {
    expect(readPortraitReply(401, false, null).error).toMatch(/sign-in/);
  });
  it("never treats an ok reply without a picture as success", () => {
    expect(readPortraitReply(200, true, {}).error).toBeTruthy();
  });
});
