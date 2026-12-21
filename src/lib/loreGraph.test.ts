import { describe, expect, it } from "vitest";
import { backlinks, buildLoreGraph, layoutCircle, parseLoreLinks } from "./loreGraph";

const pages = [
  {
    id: "a",
    title: "Mayor Vell",
    category: "npc",
    content: "Rival of [[The Ash Guild|rival]] and [[mayor vell]].",
  },
  {
    id: "b",
    title: "The Ash Guild",
    category: "faction",
    content: "Based in [[Old Quarter]]. Hates [[Mayor Vell]] and [[Mayor Vell]]. [[Nowhere]]",
  },
  { id: "c", title: "Old Quarter", category: "location", content: "" },
];

describe("lore links", () => {
  it("parses plain and labelled links", () => {
    expect(parseLoreLinks("[[A]] then [[B|ally]] and [[ ]]")).toEqual([
      { target: "A", label: null },
      { target: "B", label: "ally" },
    ]);
  });
  it("builds edges between existing pages only", () => {
    const g = buildLoreGraph(pages);
    expect(g.edges).toEqual([
      { from: "a", to: "b", label: "rival" },
      { from: "b", to: "c", label: null },
      { from: "b", to: "a", label: null },
    ]);
  });
  it("finds backlinks", () => {
    expect(backlinks(pages, "a").map((p) => p.id)).toEqual(["b"]);
    expect(backlinks(pages, "c").map((p) => p.id)).toEqual(["b"]);
  });
  it("lays nodes inside the box", () => {
    const pos = layoutCircle(pages, 400, 300);
    for (const p of pos.values()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(400);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(300);
    }
    expect(layoutCircle([pages[0]], 400, 300).get("a")).toEqual({ x: 200, y: 150 });
  });
});
