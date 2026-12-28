import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { DOWNTIME_ACTIVITIES, DOWNTIME_STATUS, downtimeLabel } from "@/lib/sharedProgress";
import { useParty } from "./RecapVotes";
import { isMissingTable } from "./WhisperThread";
import { Trash2Icon, WrenchIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Plan = {
  id: string;
  character_id: string;
  activity: string;
  days: number;
  details: string;
  status: string;
  dm_note: string;
  outcome: string;
  created_at: string;
};

/** Players propose what they do between adventures; the DM answers. */
export function DowntimePanel({
  campaignId,
  userId,
  isDm,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
}) {
  const { party } = useParty(campaignId);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = party.filter((m) => m.player_user_id === userId);
  const [form, setForm] = useState({
    character_id: "",
    activity: "crafting",
    days: 5,
    details: "",
  });

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("downtime_activities")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false });
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    setPlans(data ?? []);
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`downtime-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "downtime_activities",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      db.removeChannel(ch);
    };
  }, [campaignId, load]);

  if (missing)
    return (
      <p className="j-card text-sm italic text-[var(--color-muted)]">
        Downtime appears once the database update is applied.
      </p>
    );

  const nameOf = (id: string) =>
    party.find((m) => m.character_id === id)?.character_name ?? "A character";
  const characterId = form.character_id || mine[0]?.character_id || "";
  const hint = DOWNTIME_ACTIVITIES.find((a) => a.id === form.activity)?.hint;

  async function propose(e: React.FormEvent) {
    e.preventDefault();
    if (!characterId) return;
    setError(null);
    const { error: err } = await db.from("downtime_activities").insert({
      campaign_id: campaignId,
      character_id: characterId,
      activity: form.activity,
      days: Math.max(1, Math.min(365, Math.floor(form.days) || 1)),
      details: form.details.trim().slice(0, 1000),
    });
    if (err) {
      setError(
        /5 plans/.test(err.message ?? "")
          ? "You already have 5 plans waiting for your DM."
          : "That plan didn't save. Try again.",
      );
      return;
    }
    setForm({ ...form, details: "" });
    await load();
  }

  async function answer(p: Plan, patch: Partial<Plan>) {
    setError(null);
    const { error: err } = await db.from("downtime_activities").update(patch).eq("id", p.id);
    if (err) setError("That didn't save. Try again.");
    await load();
  }

  async function remove(p: Plan) {
    if (!window.confirm("Delete this downtime plan?")) return;
    await db.from("downtime_activities").delete().eq("id", p.id);
    await load();
  }

  return (
    <div className="space-y-4">
      {!isDm && mine.length > 0 && (
        <form className="j-card space-y-2" onSubmit={propose} aria-label="Plan downtime">
          <h3 className="j-h text-xl"><WrenchIcon aria-hidden="true" className="j-ico" /> Plan your downtime</h3>
          {mine.length > 1 && (
            <select
              className="j-input w-full min-h-[44px]"
              value={characterId}
              onChange={(e) => setForm({ ...form, character_id: e.target.value })}
              aria-label="Character"
            >
              {mine.map((m) => (
                <option key={m.character_id} value={m.character_id}>
                  {m.character_name}
                </option>
              ))}
            </select>
          )}
          <div className="flex gap-2">
            <select
              className="j-input flex-1 min-h-[44px]"
              value={form.activity}
              onChange={(e) => setForm({ ...form, activity: e.target.value })}
              aria-label="Activity"
            >
              {DOWNTIME_ACTIVITIES.map((a) => (
                <option key={a.id} value={a.id}>
                  {stripEmoji(a.label)}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-sm">
              <input
                className="j-input w-20 min-h-[44px]"
                type="number"
                min={1}
                max={365}
                value={form.days}
                onChange={(e) => setForm({ ...form, days: Number(e.target.value) })}
                aria-label="Days"
              />{" "}
              days
            </label>
          </div>
          {hint && <p className="text-xs text-[var(--color-muted)]">{hint}</p>}
          <textarea aria-label="What exactly do you want to do?"
            className="j-input w-full"
            rows={3}
            maxLength={1000}
            placeholder="What exactly do you want to do?"
            value={form.details}
            onChange={(e) => setForm({ ...form, details: e.target.value })}
          />
          <button type="submit" className="j-btn min-h-[44px]">
            Send to DM
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
      <section className="j-card space-y-3" aria-label="Downtime plans">
        <h3 className="j-h text-xl">{isDm ? <><WrenchIcon aria-hidden="true" className="j-ico" /> Downtime plans</> : "Your plans"}</h3>
        {plans.length === 0 && (
          <p className="text-sm italic text-[var(--color-muted)]">
            {isDm ? "No plans from players yet." : "No plans yet."}
          </p>
        )}
        {plans.map((p) => (
          <PlanRow
            key={p.id}
            plan={p}
            name={nameOf(p.character_id)}
            isDm={isDm}
            onAnswer={answer}
            onDelete={remove}
          />
        ))}
      </section>
    </div>
  );
}

function PlanRow({
  plan,
  name,
  isDm,
  onAnswer,
  onDelete,
}: {
  plan: Plan;
  name: string;
  isDm: boolean;
  onAnswer: (p: Plan, patch: Partial<Plan>) => void;
  onDelete: (p: Plan) => void;
}) {
  const [note, setNote] = useState(plan.dm_note);
  const [outcome, setOutcome] = useState(plan.outcome);
  const status = DOWNTIME_STATUS[plan.status] ?? DOWNTIME_STATUS.proposed;
  return (
    <div className="border-b border-white/5 pb-2 space-y-1">
      <div className="flex items-center gap-2 text-sm">
        <b className="flex-1">
          {name}: {downtimeLabel(plan.activity)} · {plan.days} {plan.days === 1 ? "day" : "days"}
        </b>
        <span className="text-xs" style={{ color: status.tone }}>
          <GlyphLabel text={status.label} />
        </span>
      </div>
      {plan.details && <p className="text-sm whitespace-pre-wrap">{plan.details}</p>}
      {!isDm && plan.dm_note && (
        <p className="text-xs text-[var(--color-muted)]">DM: {plan.dm_note}</p>
      )}
      {!isDm && plan.outcome && <p className="text-sm j-glow-text">Result: {plan.outcome}</p>}
      {isDm && (
        <div className="space-y-1">
          <input aria-label="Note to the player (cost, rolls needed)"
            className="j-input w-full"
            maxLength={1000}
            placeholder="Note to the player (cost, rolls needed)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <input aria-label="Outcome (what happened)"
            className="j-input w-full"
            maxLength={1000}
            placeholder="Outcome (what happened)"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="j-btn !py-1 text-sm min-h-[40px]"
              onClick={() => onAnswer(plan, { status: "approved", dm_note: note, outcome })}
            >
              Approve
            </button>
            <button
              type="button"
              className="j-btn !py-1 text-sm min-h-[40px]"
              onClick={() => onAnswer(plan, { status: "done", dm_note: note, outcome })}
            >
              Mark done
            </button>
            <button
              type="button"
              className="j-btn-ghost !py-1 text-sm min-h-[40px] px-3"
              onClick={() => onAnswer(plan, { status: "declined", dm_note: note, outcome })}
            >
              Decline
            </button>
            <button
              type="button"
              className="j-btn-ghost !py-1 text-sm min-h-[40px] px-3 j-icon-btn"
              aria-label="Delete plan"
              onClick={() => onDelete(plan)}
            >
              <Trash2Icon aria-hidden="true" className="j-ico" />
            </button>
          </div>
        </div>
      )}
      {!isDm && plan.status === "proposed" && (
        <button
          type="button"
          className="j-btn-ghost !py-1 text-xs min-h-[36px] px-3"
          onClick={() => onDelete(plan)}
        >
          Cancel plan
        </button>
      )}
    </div>
  );
}
