/**
 * Where the list of pages sits on tablets and laptops: a sidebar on the left
 * ("side", the default) or the older row of tabs along the top ("top").
 * Phones always keep the row of tabs. Saved per device, like text size.
 */
import { useEffect, useState } from "react";

export type NavLayout = "side" | "top";
const LAYOUT_KEY = "ember-codex.nav-layout";
const COLLAPSED_KEY = "ember-codex.nav-collapsed";
const EVENT = "ember:nav-layout";

function store(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readNavLayout(): NavLayout {
  return store()?.getItem(LAYOUT_KEY) === "top" ? "top" : "side";
}

export function saveNavLayout(layout: NavLayout) {
  try {
    store()?.setItem(LAYOUT_KEY, layout);
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/**
 * Whether the sidebar shows only icons. With nothing saved it starts narrow on
 * tablet-sized screens (under 1024px) and wide on laptops.
 */
export function readNavCollapsed(viewWidth?: number): boolean {
  const saved = store()?.getItem(COLLAPSED_KEY);
  if (saved === "1") return true;
  if (saved === "0") return false;
  const w = viewWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1280);
  return w < 1024;
}

export function saveNavCollapsed(collapsed: boolean) {
  try {
    store()?.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** The saved layout, kept up to date when it changes in Settings or another tab. */
export function useNavLayout(): NavLayout {
  const [layout, setLayout] = useState<NavLayout>("side");
  useEffect(() => {
    const update = () => setLayout(readNavLayout());
    update();
    window.addEventListener(EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return layout;
}

export type NavItem = { id: string; label: string; icon?: string };
export type NavGroup<T extends NavItem = NavItem> = { title: string; items: T[] };

// Leading emoji (with any variation selector or joiner) at the start of a label.
const LEADING_EMOJI =
  /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic}))*)\s*/u;

/** "📜 Quests" -> { icon: "📜", text: "Quests" }. Labels with no emoji keep the fallback icon. */
export function splitTabLabel(label: string, fallbackIcon = "•"): { icon: string; text: string } {
  const m = label.match(LEADING_EMOJI);
  if (!m) return { icon: fallbackIcon, text: label.trim() };
  return { icon: m[1], text: label.slice(m[0].length).trim() || label.trim() };
}

/**
 * Sorts the tabs that exist right now into sidebar groups, in the order the
 * groups list them. Tabs no group names go at the end of the last group, so a
 * new tab never disappears from the sidebar. Empty groups are dropped.
 */
export function groupTabs<T extends NavItem>(
  tabs: T[],
  groups: { title: string; ids: string[] }[],
): NavGroup<T>[] {
  const byId = new Map(tabs.map((t) => [t.id, t]));
  const used = new Set<string>();
  const out: NavGroup<T>[] = groups.map((g) => ({
    title: g.title,
    items: g.ids.flatMap((id) => {
      const t = byId.get(id);
      if (!t || used.has(id)) return [];
      used.add(id);
      return [t];
    }),
  }));
  const rest = tabs.filter((t) => !used.has(t.id));
  if (rest.length) {
    if (out.length === 0) out.push({ title: "More", items: [] });
    out[out.length - 1].items.push(...rest);
  }
  return out.filter((g) => g.items.length > 0);
}

/** The ids in the order the sidebar shows them (for which way a page turns). */
export function navOrder(groups: NavGroup[]): string[] {
  return groups.flatMap((g) => g.items.map((i) => i.id));
}

/** Which group holds a tab (its place in the list), or -1 when no group does. */
export function groupIndexOf(groups: NavGroup[], id: string): number {
  return groups.findIndex((g) => g.items.some((i) => i.id === id));
}
