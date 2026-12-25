import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { isMissingTable } from "./WhisperThread";
import { MapIcon, PlusIcon, SquareCheckIcon, SquareIcon, StarIcon, XIcon } from "lucide-react";

const db = supabase as any;

type CampaignQuest = { id: string; title: string; status?: string };
type MyQuest = {
  id: string;
  campaign_quest_id: string | null;
  title: string;
  notes: string;
  status: "active" | "done" | "dropped";
  tracked: boolean;
};

/**
 * The player's own quest log: star the campaign quests you care about, and keep
 * personal quests the DM didn't give you. Only this character's owner can see it.
 */
export function MyQuestTracker({
  characterId,
  campaignQuests,
  readOnly,
}: {
  characterId: string;
  campaignQuests: CampaignQuest[];
  readOnly?: boolean;
}) {
  const [mine, setMine] = useState<MyQuest[]>([]);
  const [missing, setMissing] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("character_quests")
      .select("*")
      .eq("character_id", characterId)
      .order("created_at");
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    setMine(data ?? []);
  }, [characterId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (missing) return null;

  const byCampaign = new Map(
    mine.filter((q) => q.campaign_quest_id).map((q) => [q.campaign_quest_id as string, q]),
  );
  const tracked = campaignQuests.filter((q) => byCampaign.get(q.id)?.tracked);
  const personal = mine.filter((q) => !q.campaign_quest_id && (showDone || q.status === "active"));

  async function run(p: PromiseLike<{ error: any }>) {
    setError(null);
    const { error: err } = await p;
    if (err) setError("That didn't save. Try again.");
    await load();
  }

  function toggleTrack(q: CampaignQuest) {
    if (readOnly) return;
    const row = byCampaign.get(q.id);
    if (row)
      void run(db.from("character_quests").update({ tracked: !row.tracked }).eq("id", row.id));
    else
      void run(
        db
          .from("character_quests")
          .insert({
            character_id: characterId,
            campaign_quest_id: q.id,
            title: q.title.slice(0, 120),
            tracked: true,
          }),
      );
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || readOnly) return;
    void run(
      db
        .from("character_quests")
        .insert({
          character_id: characterId,
          title: title.trim().slice(0, 120),
          notes: notes.trim().slice(0, 2000),
        }),
    );
    setTitle("");
    setNotes("");
  }

  return (
    <section className="space-y-3" aria-label="My quest log">
      <div className="j-card space-y-2">
        <h4 className="j-h"><StarIcon aria-hidden="true" className="j-ico" /> Tracked quests</h4>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-blood)]">
            {error}
          </p>
        )}
        {tracked.length === 0 ? (
          <p className="text-xs italic text-[var(--color-muted)]">
            Tap ☆ on a campaign quest below to pin it here.
          </p>
        ) : (
          tracked.map((q) => (
            <div key={q.id} className="text-sm">
              ★ {q.title}
            </div>
          ))
        )}
        {campaignQuests.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {campaignQuests.map((q) => {
              const on = !!byCampaign.get(q.id)?.tracked;
              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={readOnly}
                  aria-pressed={on}
                  onClick={() => toggleTrack(q)}
                  className={`j-tap rounded border px-3 text-sm ${on ? "border-[var(--color-ember)] j-glow-text" : "border-[rgba(255,106,0,0.25)] text-[var(--color-muted)]"}`}
                >
                  {on ? "★" : "☆"} {q.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="j-card space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="j-h"><MapIcon aria-hidden="true" className="j-ico" /> My personal quests</h4>
          <label className="text-xs flex items-center gap-1 min-h-[44px]">
            <input
              type="checkbox"
              checked={showDone}
              onChange={(e) => setShowDone(e.target.checked)}
            />{" "}
            Show finished
          </label>
        </div>
        {personal.length === 0 && (
          <p className="text-xs italic text-[var(--color-muted)]">
            Things your character wants to do on their own. Only you can see these.
          </p>
        )}
        {personal.map((q) => (
          <div key={q.id} className="flex items-start gap-2">
            <button
              type="button"
              className="j-tap text-lg"
              disabled={readOnly}
              aria-label={q.status === "done" ? `Mark ${q.title} not done` : `Mark ${q.title} done`}
              onClick={() =>
                void run(
                  db
                    .from("character_quests")
                    .update({ status: q.status === "done" ? "active" : "done" })
                    .eq("id", q.id),
                )
              }
            >
              {q.status === "done" ? <SquareCheckIcon aria-hidden="true" className="j-ico" /> : <SquareIcon aria-hidden="true" className="j-ico" />}
            </button>
            <div className={`flex-1 ${q.status !== "active" ? "line-through opacity-60" : ""}`}>
              <div className="text-sm">{q.title}</div>
              {q.notes && (
                <div className="text-xs text-[var(--color-muted)] whitespace-pre-wrap">
                  {q.notes}
                </div>
              )}
            </div>
            <button
              type="button"
              className="j-tap j-btn-ghost !py-1 text-xs j-icon-btn"
              disabled={readOnly}
              aria-label={`Delete ${q.title}`}
              onClick={() => void run(db.from("character_quests").delete().eq("id", q.id))}
            >
              <XIcon aria-hidden="true" className="j-ico" />
            </button>
          </div>
        ))}
        {!readOnly && (
          <form className="space-y-2" onSubmit={add}>
            <input aria-label="New personal quest"
              className="j-input w-full j-tap"
              placeholder="New personal quest"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <textarea aria-label="Notes (optional)"
              className="j-input w-full"
              rows={2}
              placeholder="Notes (optional)"
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <button type="submit" className="j-tap j-btn" disabled={!title.trim()}>
              <PlusIcon aria-hidden="true" className="j-ico" /> Add quest
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
