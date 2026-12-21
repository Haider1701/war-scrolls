import { describe, expect, it } from "vitest";
import { shouldRegisterServiceWorker } from "./pwa";

const base = {
  prod: true,
  protocol: "https:",
  hostname: "ember.example",
  inIframe: false,
  supported: true,
};

describe("shouldRegisterServiceWorker", () => {
  it("registers on a real https visit", () => expect(shouldRegisterServiceWorker(base)).toBe(true));
  it("skips in development", () =>
    expect(shouldRegisterServiceWorker({ ...base, prod: false })).toBe(false));
  it("skips inside the editor preview iframe", () =>
    expect(shouldRegisterServiceWorker({ ...base, inIframe: true })).toBe(false));
  it("skips on plain http except localhost", () => {
    expect(shouldRegisterServiceWorker({ ...base, protocol: "http:" })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...base, protocol: "http:", hostname: "localhost" })).toBe(
      true,
    );
  });
  it("skips when the browser has no service workers", () =>
    expect(shouldRegisterServiceWorker({ ...base, supported: false })).toBe(false));
});
