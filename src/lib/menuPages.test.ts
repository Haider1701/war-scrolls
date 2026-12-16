import { describe, expect, it } from "vitest";
import { MENU_PAGES, menuPageTitle, parseMenuPage } from "./menuPages";

describe("menu pages", () => {
  it("has one page per title, with no repeats", () => {
    const ids = MENU_PAGES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(MENU_PAGES.map((p) => p.title)).toContain("Themes");
    expect(MENU_PAGES.map((p) => p.title)).toContain("Settings");
  });
  it("reads only known pages", () => {
    expect(parseMenuPage("themes")).toBe("themes");
    expect(parseMenuPage("dm")).toBeNull();
    expect(parseMenuPage(undefined)).toBeNull();
  });
  it("names each page", () => {
    expect(menuPageTitle("export")).toBe("Export & Backup");
  });
});
