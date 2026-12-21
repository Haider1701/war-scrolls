import { describe, expect, it } from "vitest";
import { findEntryScript, isNewBuild, toPath } from "./appUpdate";

const page = (entry: string) =>
  `<html><head><link rel="modulepreload" href="/assets/routes-aa.js"></head><body>` +
  `<script type="module" async src="${entry}"></script></body></html>`;

describe("findEntryScript", () => {
  it("finds the main script", () => {
    expect(findEntryScript(page("/assets/index-DFTSnwhk.js"))).toBe("/assets/index-DFTSnwhk.js");
  });
  it("prefers index- over other asset scripts", () => {
    const html = `<script src="/assets/vendor-1.js"></script><script type="module" src="/assets/index-2.js"></script>`;
    expect(findEntryScript(html)).toBe("/assets/index-2.js");
  });
  it("falls back to the first asset script", () => {
    expect(findEntryScript(`<script src="/assets/main-9.js"></script>`)).toBe("/assets/main-9.js");
  });
  it("ignores scripts outside /assets/", () => {
    expect(findEntryScript(`<script src="https://cdn.example/x.js"></script>`)).toBeNull();
  });
  it("returns null for a page with no scripts", () => {
    expect(findEntryScript("<p>offline</p>")).toBeNull();
  });
});

describe("isNewBuild", () => {
  it("is false for the same build", () => {
    expect(
      isNewBuild("/assets/index-a.js", "https://war-scrolls.lovable.app/assets/index-a.js"),
    ).toBe(false);
  });
  it("is true when the server links another build", () => {
    expect(isNewBuild("/assets/index-a.js", "/assets/index-b.js")).toBe(true);
  });
  it("never reports new when either side is unknown", () => {
    expect(isNewBuild(null, "/assets/index-b.js")).toBe(false);
    expect(isNewBuild("/assets/index-a.js", null)).toBe(false);
  });
});

describe("toPath", () => {
  it("drops the origin", () => {
    expect(toPath("https://site.app/assets/x.js")).toBe("/assets/x.js");
  });
});
