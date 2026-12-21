import { afterEach, describe, expect, it } from "vitest";
import { friendlyError } from "./friendlyError";

const setOnline = (v: boolean) =>
  Object.defineProperty(globalThis, "navigator", { value: { onLine: v }, configurable: true });

describe("friendlyError", () => {
  afterEach(() => setOnline(true));
  it("explains being offline first", () => {
    setOnline(false);
    expect(friendlyError({ code: "42501" }, "upload the image")).toBe(
      "You're offline, so I couldn't upload the image. Reconnect and try again.",
    );
  });
  it("maps network, permission and value errors", () => {
    setOnline(true);
    expect(friendlyError(new TypeError("Failed to fetch"))).toMatch(/Couldn't reach the server/);
    expect(
      friendlyError(
        { code: "42501", message: "new row violates row-level security policy" },
        "approve this",
      ),
    ).toBe("You don't have permission to approve this.");
    expect(friendlyError({ code: "23514", message: "violates check constraint" })).toMatch(
      /isn't allowed/,
    );
    expect(friendlyError({ code: "23505" })).toBe("That already exists.");
  });
  it("passes through our own short database messages only", () => {
    setOnline(true);
    expect(friendlyError({ code: "P0001", message: "Only 3 items can be attuned at once." })).toBe(
      "Only 3 items can be attuned at once.",
    );
    expect(friendlyError({ code: "XX000", message: "internal: relation foo at line 3" })).toMatch(
      /^Something went wrong/,
    );
    expect(friendlyError(null)).toMatch(/^Something went wrong/);
  });
});
