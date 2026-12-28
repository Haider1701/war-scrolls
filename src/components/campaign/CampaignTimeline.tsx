import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { formatCalendar, sanitizeCalendar } from "@/lib/dmTools";
import { TIMELINE_KINDS, timelineKind } from "@/lib/sharedProgress";
import { isMissingTable } from "./WhisperThread";
import { ScrollTextIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Moment = {
  id: string;
  kind: string;
  title: string;
  body: string;
  world_date: string;
  happened_on: string | null;
  visible_to_players: boolean;
  author_id: string;
  author_name: string;
  created_at: string;
};

const today = () => new Date().toISOString().slice(0, 10);

/** The campaign's big moments in order. The DM and the players both add to it. */
export function CampaignTimeline({
  campaignId,
  userId,
  isDm,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
}) {
  const [moments, setMoments] = useState<Moment[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [form, setForm] = useState({
    kind: "session",
    title: "",
    body: "",
    world_date: "",
    happened_on: today(),
    visible_to_players: true,
  });

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("campaign_timeline_events")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("happened_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    setMoments(data ?? []);
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`timeline-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_timeline_events",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      db.removeChannel(ch);
    };
  }, [campaignId, load]);

  async function fillWorldDate() {
    const { data } = await db
      .from("campaigns")
      .select("world_calendar")
      .eq("id", campaignId)
      .maybeSingle();
    setForm((f) => ({
      ...f,
      world_date: formatCalendar(sanitizeCalendar(data?.world_calendar)).slice(0, 80),
    }));
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setError(null);
    const { error: err } = await db.from("campaign_timeline_events").insert({
      campaign_id: campaignId,
      kind: form.kind,
      title: form.title.trim().slice(0, 120),
      body: form.body.trim().slice(0, 2000),
      world_date: form.world_date.trim().slice(0, 80),
      happened_on: form.happened_on || null,
      visible_to_players: isDm ? form.visible_to_players : true,
    });
    if (err) {
      setError(
        /500 moments/.test(err.message ?? "")
          ? "This timeline is full (500). Delete an old moment first."
          : "That moment didn't save. Try again.",
      );
      return;
    }
    setForm({ ...form, title: "", body: "", world_date: "" });
    await load();
  }

  async function remove(m: Moment) {
    if (!window.confirm(`Delete "${m.title}"?`)) return;
    await db.from("campaign_timeline_events").delete().eq("id", m.id);
    await load();
  }

  async function toggleVisible(m: Moment) {
    await db
      .from("campaign_timeline_events")
      .update({ visible_to_players: !m.visible_to_players })
      .eq("id", m.id);
    await load();
  }

  if (missing)
    return (
      <p className="j-card text-sm italic text-[var(--color-muted)]">
        The timeline appears once the database update is applied.
      </p>
    );

  const shown = filter === "all" ? moments : moments.filter((m) => m.kind === filter);

  return (
    <div className="space-y-4">
      <form className="j-card space-y-2" onSubmit={add} aria-label="Add a moment">
        <h3 className="j-h text-xl"><ScrollTextIcon aria-hidden="true" className="j-ico" /> Add a moment</h3>
        <div className="flex gap-2">
          <select
            className="j-input min-h-[44px]"
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value })}
            aria-label="Kind"
          >
            {TIMELINE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {stripEmoji(k.icon)} {stripEmoji(k.label)}
              </option>
            ))}
          </select>
          <input aria-label="What happened?"
            className="j-input flex-1 min-h-[44px]"
            maxLength={120}
            placeholder="What happened?"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </div>
        <textarea aria-label="Details (optional)"
          className="j-input w-full"
          rows={2}
          maxLength={2000}
          placeholder="Details (optional)"
          value={form.body}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="j-input min-h-[44px]"
            type="date"
            value={form.happened_on}
            onChange={(e) => setForm({ ...form, happened_on: e.target.value })}
            aria-label="Real date"
          />
          <input aria-label="In-world date (optional)"
            className="j-input flex-1 min-h-[44px]"
            maxLength={80}
            placeholder="In-world date (optional)"
            value={form.world_date}
            onChange={(e) => setForm({ ...form, world_date: e.target.value })}
          />
          <button
            type="button"
            className="j-btn-ghost min-h-[44px] px-3 text-sm"
            onClick={() => void fillWorldDate()}
          >
            Use today's world date
          </button>
        </div>
        {isDm && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.visible_to_players}
              onChange={(e) => setForm({ ...form, visible_to_players: e.target.checked })}
            />{" "}
            Players can see it
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-[var(--color-blood)]">
            {error}
          </p>
        )}
        <button type="submit" className="j-btn min-h-[44px]" disabled={!form.title.trim()}>
          Add to timeline
        </button>
      </form>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filter moments">
        {[{ id: "all", icon: "✦", label: "All" }, ...TIMELINE_KINDS].map((k) => (
          <button
            key={k.id}
            type="button"
            className={`j-cond-pill whitespace-nowrap min-h-[36px] ${filter === k.id ? "j-glow-text" : ""}`}
            aria-pressed={filter === k.id}
            onClick={() => setFilter(k.id)}
          >
            <Glyph g={k.icon} /> <GlyphLabel text={k.label} />
          </button>
        ))}
      </div>

      <ol
        className="relative border-l border-[var(--color-ember)]/40 ml-3 space-y-4"
        aria-label="Timeline"
      >
        {shown.length === 0 && (
          <li className="ml-4 text-sm italic text-[var(--color-muted)]">Nothing here yet.</li>
        )}
        {shown.map((m) => {
          const k = timelineKind(m.kind);
          const canEdit = isDm || m.author_id === userId;
          return (
            <li key={m.id} className="ml-4">
              <span
                className="absolute -left-3 flex h-6 w-6 items-center justify-center rounded-full bg-black/80 text-sm"
                aria-hidden="true"
              >
                <Glyph g={k.icon} />
              </span>
              <div className="j-card !p-3 space-y-1">
                <div className="flex items-baseline gap-2">
                  <b className="flex-1">{m.title}</b>
                  {!m.visible_to_players && (
                    <span className="j-cond-pill text-[10px]">DM only</span>
                  )}
                </div>
                <div className="text-[11px] text-[var(--color-muted)]">
                  {[
                    m.happened_on
                      ? new Date(`${m.happened_on}T12:00:00`).toLocaleDateString()
                      : null,
                    m.world_date || null,
                    `by ${m.author_name}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {m.body && <p className="text-sm whitespace-pre-wrap">{m.body}</p>}
                {canEdit && (
                  <div className="flex gap-2">
                    {isDm && (
                      <button
                        type="button"
                        className="j-btn-ghost !py-1 text-xs min-h-[36px] px-3"
                        onClick={() => void toggleVisible(m)}
                      >
                        {m.visible_to_players ? "Hide from players" : "Show to players"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="j-btn-ghost !py-1 text-xs min-h-[36px] px-3"
                      onClick={() => void remove(m)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
