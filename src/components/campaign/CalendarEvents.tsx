import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import {
  DAYS_PER_MONTH,
  formatCalendar,
  sanitizeCalendar,
  type WorldCalendar,
} from "@/lib/dmTools";
import { sortCalendarEvents, whenText, type CalendarEvent } from "@/lib/sharedProgress";
import { isMissingTable } from "./WhisperThread";
import { CalendarIcon, PlusIcon, XIcon } from "lucide-react";

const db = supabase as any;

/** Festivals, deadlines and moons on the in-world calendar, counted from today's world date. */
export function CalendarEvents({ campaignId, isDm }: { campaignId: string; isDm: boolean }) {
  const [cal, setCal] = useState<WorldCalendar>(sanitizeCalendar(null));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    note: "",
    month: 1,
    day: 1,
    yearly: true,
    year: 1,
    visible_to_players: true,
  });

  const load = useCallback(async () => {
    const [c, e] = await Promise.all([
      db.from("campaigns").select("world_calendar").eq("id", campaignId).maybeSingle(),
      db.from("campaign_calendar_events").select("*").eq("campaign_id", campaignId),
    ]);
    const next = sanitizeCalendar(c.data?.world_calendar);
    setCal(next);
    if (e.error) {
      if (isMissingTable(e.error)) setMissing(true);
      return;
    }
    setEvents(e.data ?? []);
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`calendar-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "campaigns", filter: `id=eq.${campaignId}` },
        () => void load(),
      )
      .subscribe();
    return () => {
      db.removeChannel(ch);
    };
  }, [campaignId, load]);

  useEffect(() => {
    setForm((f) => ({ ...f, month: cal.month, day: cal.day, year: cal.year }));
  }, [cal.month, cal.day, cal.year]);

  if (missing)
    return (
      <p className="j-card text-sm italic text-[var(--color-muted)]">
        Calendar events appear once the database update is applied.
      </p>
    );

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setError(null);
    const { error: err } = await db.from("campaign_calendar_events").insert({
      campaign_id: campaignId,
      title: form.title.trim().slice(0, 80),
      note: form.note.trim().slice(0, 500),
      month: form.month,
      day: form.day,
      year: form.yearly ? null : form.year,
      visible_to_players: form.visible_to_players,
    });
    if (err) {
      setError("That event didn't save. Try again.");
      return;
    }
    setForm({ ...form, title: "", note: "" });
    await load();
  }

  async function remove(ev: CalendarEvent) {
    if (!window.confirm(`Delete "${ev.title}"?`)) return;
    await db.from("campaign_calendar_events").delete().eq("id", ev.id);
    await load();
  }

  const sorted = sortCalendarEvents(cal, events);
  const dateOf = (ev: CalendarEvent) =>
    `${ev.day} ${cal.months[ev.month - 1]}${ev.year === null ? " (every year)" : `, year ${ev.year}`}`;

  return (
    <div className="space-y-4">
      <section className="j-card space-y-1" aria-label="Today in the world">
        <h3 className="j-h text-xl"><CalendarIcon aria-hidden="true" className="j-ico" /> Today in the world</h3>
        <div className="j-h text-2xl">{formatCalendar(cal)}</div>
        <p className="text-xs text-[var(--color-muted)]">
          {isDm
            ? "Move the date in DM Tools. Events below count from it."
            : "Your DM moves the date as the story goes on."}
        </p>
      </section>

      <section className="j-card space-y-2" aria-label="Calendar events">
        <h3 className="j-h text-xl">Coming up</h3>
        {sorted.length === 0 && (
          <p className="text-sm italic text-[var(--color-muted)]">No events on the calendar yet.</p>
        )}
        {sorted.map((ev) => (
          <div
            key={ev.id}
            className={`flex items-start gap-2 border-b border-white/5 pb-1 ${ev.daysUntil < 0 ? "opacity-60" : ""}`}
          >
            <div className="flex-1">
              <div className="text-sm">
                <b>{ev.title}</b>{" "}
                {!ev.visible_to_players && <span className="j-cond-pill text-[10px]">DM only</span>}
              </div>
              <div className="text-[11px] text-[var(--color-muted)]">
                {dateOf(ev)} ·{" "}
                <span className={ev.daysUntil >= 0 && ev.daysUntil <= 7 ? "j-glow-text" : ""}>
                  {whenText(ev.daysUntil)}
                </span>
              </div>
              {ev.note && <p className="text-xs whitespace-pre-wrap">{ev.note}</p>}
            </div>
            {isDm && (
              <button
                type="button"
                className="j-btn-ghost !py-1 text-xs min-h-[36px] px-2 j-icon-btn"
                aria-label={`Delete ${ev.title}`}
                onClick={() => void remove(ev)}
              >
                <XIcon aria-hidden="true" className="j-ico" />
              </button>
            )}
          </div>
        ))}
      </section>

      {isDm && (
        <form className="j-card space-y-2" onSubmit={add} aria-label="Add a calendar event">
          <h3 className="j-h text-xl"><PlusIcon aria-hidden="true" className="j-ico" /> Add an event</h3>
          <input aria-label="Event name"
            className="j-input w-full min-h-[44px]"
            maxLength={80}
            placeholder="Festival of Lanterns, the cult's ritual…"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <select
              className="j-input min-h-[44px] w-auto"
              value={form.day}
              onChange={(e) => setForm({ ...form, day: Number(e.target.value) })}
              aria-label="Day"
            >
              {Array.from({ length: DAYS_PER_MONTH }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
            <select
              className="j-input min-h-[44px] w-auto min-w-0 flex-1 sm:flex-none"
              value={form.month}
              onChange={(e) => setForm({ ...form, month: Number(e.target.value) })}
              aria-label="Month"
            >
              {cal.months.map((m, i) => (
                <option key={m + i} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            {!form.yearly && (
              <input
                className="j-input w-24 min-h-[44px]"
                type="number"
                min={-99999}
                max={99999}
                value={form.year}
                onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                aria-label="Year"
              />
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.yearly}
              onChange={(e) => setForm({ ...form, yearly: e.target.checked })}
            />{" "}
            Happens every year
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.visible_to_players}
              onChange={(e) => setForm({ ...form, visible_to_players: e.target.checked })}
            />{" "}
            Players can see it
          </label>
          <textarea aria-label="Note (optional)"
            className="j-input w-full"
            rows={2}
            maxLength={500}
            placeholder="Note (optional)"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
          {error && (
            <p role="alert" className="text-sm text-[var(--color-blood)]">
              {error}
            </p>
          )}
          <button type="submit" className="j-btn min-h-[44px]" disabled={!form.title.trim()}>
            Add event
          </button>
        </form>
      )}
    </div>
  );
}
