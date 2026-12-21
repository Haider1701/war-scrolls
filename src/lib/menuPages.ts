/** The pages the ☰ menu opens. Each is a full journal page of its own. */

export type MenuPageId = "campaigns" | "notifications" | "themes" | "settings" | "export" | "learn";

export const MENU_PAGES: { id: MenuPageId; title: string; icon: string; blurb: string }[] = [
  {
    id: "campaigns",
    title: "Campaigns",
    icon: "🛡️",
    blurb: "Join a campaign with a code, or start your own.",
  },
  {
    id: "notifications",
    title: "Notifications",
    icon: "🔔",
    blurb: "Requests from your DM to see your sheet.",
  },
  { id: "themes", title: "Themes", icon: "🎨", blurb: "How this character's journal looks." },
  {
    id: "settings",
    title: "Settings",
    icon: "⚙️",
    blurb: "Reading mode, text size, page turns and Game Master mode.",
  },
  {
    id: "export",
    title: "Export & Backup",
    icon: "📦",
    blurb: "A printable PDF sheet or a backup file.",
  },
  {
    id: "learn",
    title: "Learn to Play",
    icon: "🎓",
    blurb: "Short lessons and practice rolls for people new to D&D.",
  },
];

export function parseMenuPage(v: unknown): MenuPageId | null {
  return MENU_PAGES.some((p) => p.id === v) ? (v as MenuPageId) : null;
}

export function menuPageTitle(id: MenuPageId): string {
  return MENU_PAGES.find((p) => p.id === id)?.title ?? "";
}
