/** Session scheduler: the DM proposes times, everyone answers can / maybe / can't. */
export type ScheduleAnswer = 0 | 1 | 2; // 0 = can't, 1 = maybe, 2 = can
export const ANSWER_LABELS: Record<ScheduleAnswer, string> = { 0: "Can't", 1: "Maybe", 2: "Can" };
export const MAX_OPTIONS = 12;

export type OptionTally = { index: number; yes: number; maybe: number; no: number; score: number };

/** Count answers per proposed time. Votes with the wrong number of answers are ignored. */
export function tallyPoll(optionCount: number, votes: { answers: number[] }[]): OptionTally[] {
  const rows: OptionTally[] = Array.from({ length: optionCount }, (_, index) => ({
    index,
    yes: 0,
    maybe: 0,
    no: 0,
    score: 0,
  }));
  for (const vote of votes) {
    if (!Array.isArray(vote.answers) || vote.answers.length !== optionCount) continue;
    vote.answers.forEach((answer, i) => {
      if (answer === 2) rows[i].yes++;
      else if (answer === 1) rows[i].maybe++;
      else if (answer === 0) rows[i].no++;
    });
  }
  for (const row of rows) row.score = row.yes * 2 + row.maybe;
  return rows;
}

/** The time that suits most people: fewest "can't", then most "can", then most "maybe", then earliest. */
export function bestOption(tallies: OptionTally[]): number | null {
  if (!tallies.length) return null;
  const sorted = [...tallies].sort(
    (a, b) => a.no - b.no || b.yes - a.yes || b.maybe - a.maybe || a.index - b.index,
  );
  const top = sorted[0];
  return top.yes + top.maybe === 0 ? null : top.index;
}

/** Turn a date ("2026-12-20") and a time ("19:30") typed in the browser into an ISO time, or null. */
export function localToIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Sort, drop repeats and bad values, keep at most 12. */
export function cleanOptions(isoTimes: string[]): string[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const iso of isoTimes) {
    const t = new Date(iso).getTime();
    if (Number.isNaN(t) || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out
    .sort((a, b) => a - b)
    .slice(0, MAX_OPTIONS)
    .map((t) => new Date(t).toISOString());
}

/** Same instant? Postgres and JS can print the same time differently. */
export function sameTime(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return new Date(a).getTime() === new Date(b).getTime();
}

/** "Sat 20 Dec, 7:30 PM" in the reader's own time zone. */
export function formatSessionTime(iso: string, locale?: string): string {
  const d = new Date(iso);
  return d.toLocaleString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** A Google Calendar link for the chosen time (3 hours long by default). */
export function calendarLink(title: string, iso: string, hours = 3): string {
  const start = new Date(iso);
  const end = new Date(start.getTime() + hours * 3600_000);
  const f = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(start)}/${f(end)}`;
}
