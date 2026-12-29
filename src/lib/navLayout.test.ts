import { beforeEach, describe, expect, it } from "vitest";
import {
  groupIndexOf,
  groupTabs,
  navOrder,
  readNavCollapsed,
  readNavLayout,
  saveNavCollapsed,
  saveNavLayout,
  splitTabLabel,
} from "./navLayout";

describe("splitTabLabel", () => {
  it("takes the leading emoji as the icon", () => {
    expect(splitTabLabel("📜 Quests")).toEqual({ icon: "📜", text: "Quests" });
    expect(splitTabLabel("⚒️ Crafting")).toEqual({ icon: "⚒️", text: "Crafting" });
    expect(splitTabLabel("🗓️ Next Session")).toEqual({ icon: "🗓️", text: "Next Session" });
  });
  it("keeps labels with no emoji and uses the fallback icon", () => {
    expect(splitTabLabel("Stats", "📊")).toEqual({ icon: "📊", text: "Stats" });
    expect(splitTabLabel("NPCs & Gear")).toEqual({ icon: "•", text: "NPCs & Gear" });
  });
});

describe("groupTabs", () => {
  const tabs = [
    { id: "cover", label: "Cover" },
    { id: "stats", label: "Stats" },
    { id: "quests", label: "Quests" },
    { id: "newthing", label: "New" },
  ];
  it("puts tabs in their groups, in group order, and drops empty groups", () => {
    const g = groupTabs(tabs, [
      { title: "Character", ids: ["stats", "cover", "spells"] },
      { title: "Map", ids: ["map"] },
      { title: "Campaign", ids: ["quests"] },
    ]);
    expect(g.map((x) => x.title)).toEqual(["Character", "Campaign"]);
    expect(g[0].items.map((i) => i.id)).toEqual(["stats", "cover"]);
  });
  it("never loses a tab that no group names", () => {
    const g = groupTabs(tabs, [{ title: "Character", ids: ["cover"] }]);
    expect(navOrder(g)).toEqual(["cover", "stats", "quests", "newthing"]);
  });
  it("lists a tab only once", () => {
    const g = groupTabs(tabs, [
      { title: "A", ids: ["cover"] },
      { title: "B", ids: ["cover", "stats"] },
    ]);
    expect(navOrder(g).filter((id) => id === "cover")).toHaveLength(1);
  });
});

describe("saved layout", () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 1280,
      localStorage: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
      },
      dispatchEvent: () => true,
    };
  });
  it("defaults to the sidebar and remembers the top tabs", () => {
    expect(readNavLayout()).toBe("side");
    saveNavLayout("top");
    expect(readNavLayout()).toBe("top");
    saveNavLayout("side");
    expect(readNavLayout()).toBe("side");
  });
  it("starts narrow on tablets, wide on laptops, then keeps the choice", () => {
    expect(readNavCollapsed(820)).toBe(true);
    expect(readNavCollapsed(1366)).toBe(false);
    saveNavCollapsed(false);
    expect(readNavCollapsed(820)).toBe(false);
    saveNavCollapsed(true);
    expect(readNavCollapsed(1366)).toBe(true);
  });
});

describe("groupIndexOf", () => {
  const groups = groupTabs(
    [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }],
    [{ title: "One", ids: ["a"] }, { title: "Two", ids: ["b", "c"] }],
  );
  it("finds the group that holds a tab", () => {
    expect(groupIndexOf(groups, "a")).toBe(0);
    expect(groupIndexOf(groups, "c")).toBe(1);
  });
  it("gives -1 for a tab no group holds", () => {
    expect(groupIndexOf(groups, "zzz")).toBe(-1);
  });
});
