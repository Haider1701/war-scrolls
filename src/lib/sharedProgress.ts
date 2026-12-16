// Pure helpers for shared progress: XP, downtime, achievements, timeline and calendar events.
import { DAYS_PER_MONTH, type WorldCalendar } from "./dmTools";

/** XP needed to reach each level (index 0 = level 1), from the 5e rules. */
export const XP_THRESHOLDS = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000,
  195000, 225000, 265000, 305000, 355000,
];

export function levelForXp(xp: number): number {
  const n = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  for (let i = 1; i < XP_THRESHOLDS.length; i++) if (n >= XP_THRESHOLDS[i]) level = i + 1;
  return level;
}

/** Progress toward the next level. At level 20 there is no next level. */
export function xpProgress(xp: number): {
  level: number;
  next: number | null;
  left: number;
  percent: number;
} {
  const n = Math.max(0, Math.floor(Number(xp) || 0));
  const level = levelForXp(n);
  if (level >= 20) return { level, next: null, left: 0, percent: 100 };
  const from = XP_THRESHOLDS[level - 1];
  const to = XP_THRESHOLDS[level];
  return { level, next: to, left: to - n, percent: Math.round(((n - from) / (to - from)) * 100) };
}

/** Split a total XP reward evenly. Rounds down, like the table does. */
export function splitXp(total: number, people: number): number {
  const t = Math.max(0, Math.floor(Number(total) || 0));
  const p = Math.max(1, Math.floor(Number(people) || 1));
  return Math.floor(t / p);
}

export const DOWNTIME_ACTIVITIES: { id: string; label: string; hint: string }[] = [
  {
    id: "crafting",
    label: "🔨 Crafting",
    hint: "Make an item. Half its price in materials, progress each day.",
  },
  {
    id: "training",
    label: "📚 Training",
    hint: "Learn a tool or language. Usually many weeks and a teacher.",
  },
  { id: "research", label: "🔍 Research", hint: "Dig up lore in a library or from sages." },
  { id: "work", label: "💼 Working", hint: "Earn a living with a trade or a performance." },
  {
    id: "carousing",
    label: "🍻 Carousing",
    hint: "Make contacts, hear rumours, maybe make enemies.",
  },
  {
    id: "recuperating",
    label: "🛌 Recuperating",
    hint: "Shake off a disease, poison or lasting wound.",
  },
  { id: "religious", label: "🙏 Religious service", hint: "Serve a temple and earn its favour." },
  { id: "crime", label: "🗝 Crime", hint: "A heist or a con. The DM decides how it goes." },
  { id: "other", label: "✨ Something else", hint: "Describe your plan." },
];
export const downtimeLabel = (id: string) =>
  DOWNTIME_ACTIVITIES.find((a) => a.id === id)?.label ?? id;

export const DOWNTIME_STATUS: Record<string, { label: string; tone: string }> = {
  proposed: { label: "Waiting for DM", tone: "var(--color-muted)" },
  approved: { label: "Approved", tone: "var(--color-flame)" },
  declined: { label: "Not this time", tone: "var(--color-blood)" },
  done: { label: "Done", tone: "#4caf6e" },
};

export const TIMELINE_KINDS: { id: string; icon: string; label: string }[] = [
  { id: "session", icon: "📜", label: "Session" },
  { id: "battle", icon: "⚔️", label: "Battle" },
  { id: "discovery", icon: "🗝", label: "Discovery" },
  { id: "story", icon: "📖", label: "Story" },
  { id: "travel", icon: "🧭", label: "Travel" },
  { id: "victory", icon: "🏆", label: "Victory" },
  { id: "loss", icon: "🕯", label: "Loss" },
];
export const timelineKind = (id: string) =>
  TIMELINE_KINDS.find((k) => k.id === id) ?? TIMELINE_KINDS[3];

export const ACHIEVEMENT_PRESETS: { icon: string; title: string; description: string }[] = [
  { icon: "🐉", title: "Dragon Slayer", description: "Brought down a dragon." },
  { icon: "🎲", title: "Natural 20", description: "Rolled a 20 when it mattered most." },
  { icon: "💀", title: "Back From the Brink", description: "Survived three death saves." },
  { icon: "🗣", title: "Silver Tongue", description: "Talked the party out of a fight." },
  { icon: "🛡", title: "Unbreakable", description: "Held the line while the party escaped." },
  { icon: "💰", title: "Treasure Hunter", description: "Found the hidden hoard." },
  { icon: "🎭", title: "Best Roleplay", description: "Stole the show this session." },
  { icon: "🤝", title: "Loyal Friend", description: "Put a party member first." },
  { icon: "🔥", title: "Overkill", description: "Dealt far more damage than needed." },
  { icon: "🧭", title: "Pathfinder", description: "Found the way when everyone was lost." },
];

export type CalendarEvent = {
  id: string;
  year: number | null;
  month: number;
  day: number;
  title: string;
  note: string;
  visible_to_players: boolean;
};

const dayIndex = (year: number, month: number, day: number) =>
  year * 12 * DAYS_PER_MONTH + (month - 1) * DAYS_PER_MONTH + (day - 1);

/**
 * Days from today's world date until an event. A yearly event (year null) counts to its
 * next date; a one-time event already past gives a negative number.
 */
export function daysUntil(
  cal: Pick<WorldCalendar, "year" | "month" | "day">,
  ev: Pick<CalendarEvent, "year" | "month" | "day">,
): number {
  const today = dayIndex(cal.year, cal.month, cal.day);
  if (ev.year === null || ev.year === undefined) {
    let d = dayIndex(cal.year, ev.month, ev.day) - today;
    if (d < 0) d += 12 * DAYS_PER_MONTH;
    return d;
  }
  return dayIndex(ev.year, ev.month, ev.day) - today;
}

/** Upcoming first (soonest), then past one-time events, most recent first. */
export function sortCalendarEvents<T extends CalendarEvent>(
  cal: Pick<WorldCalendar, "year" | "month" | "day">,
  events: T[],
): (T & { daysUntil: number })[] {
  const withDays = events.map((e) => ({ ...e, daysUntil: daysUntil(cal, e) }));
  const upcoming = withDays
    .filter((e) => e.daysUntil >= 0)
    .sort((a, b) => a.daysUntil - b.daysUntil);
  const past = withDays.filter((e) => e.daysUntil < 0).sort((a, b) => b.daysUntil - a.daysUntil);
  return [...upcoming, ...past];
}

export function whenText(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1) return `In ${days} days`;
  if (days === -1) return "Yesterday";
  return `${-days} days ago`;
}
