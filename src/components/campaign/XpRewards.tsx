import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { splitXp, xpProgress } from "@/lib/sharedProgress";
import { distinctNames } from "@/lib/names";
import { useParty } from "./RecapVotes";
import { isMissingTable } from "./WhisperThread";
import { ArrowUpIcon, GiftIcon, ScrollTextIcon, StarIcon } from "lucide-react";

const db = supabase as any;
const NEEDS_UPDATE = "XP and milestones appear once the database update is applied.";

type Progress = {
  character_id: string;
  character_name: string;
  player_user_id: string;
  experience_points: number;
  pending_level_up: boolean;
};
type Reward = {
  id: string;
  kind: "xp" | "milestone";
  amount: number;
  reason: string;
  character_names: string[];
  leveled: string[];
  created_at: string;
};

/** XP bars for the party, the DM's award form, and the reward log. */
export function XpRewards({
  campaignId,
  userId,
  isDm,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
}) {
  const [party, setParty] = useState<Progress[]>([]);
  const { party: people } = useParty(campaignId);
  const playerOf = (uid: string) => people.find((p) => p.player_user_id === uid)?.player_name;
  const labels = distinctNames(party.map((m) => ({ key: m.character_id, name: m.character_name, player: playerOf(m.player_user_id) })));
  const [log, setLog] = useState<Reward[]>([]);
  const [missing, setMissing] = useState(false);
  const [kind, setKind] = useState<"xp" | "milestone">("xp");
  const [amount, setAmount] = useState(100);
  const [split, setSplit] = useState(true);
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, r] = await Promise.all([
      db.rpc("campaign_party_progress", { _campaign_id: campaignId }),
      db
        .from("campaign_rewards")
        .select("*")
        .eq("campaign_id", campaignId)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);
    if (p.error || r.error) {
      if (isMissingTable(p.error) || isMissingTable(r.error)) setMissing(true);
      return;
    }
    setParty(p.data ?? []);
    setLog(r.data ?? []);
    setPicked((old) => {
      const next: Record<string, boolean> = {};
      for (const m of (p.data ?? []) as Progress[])
        next[m.character_id] = old[m.character_id] ?? true;
      return next;
    });
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`rewards-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_rewards",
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
    return <p className="j-card text-sm italic text-[var(--color-muted)]">{NEEDS_UPDATE}</p>;

  const chosen = party.filter((m) => picked[m.character_id]);
  const each =
    kind === "xp" ? (split ? splitXp(amount, chosen.length) : Math.max(0, Math.floor(amount))) : 0;

  async function award(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen.length || (kind === "xp" && each < 1)) return;
    setBusy(true);
    setMessage(null);
    const { data, error } = await db.rpc("dm_award", {
      _campaign_id: campaignId,
      _kind: kind,
      _amount: each,
      _reason: reason.trim(),
      _character_ids: chosen.map((m) => m.character_id),
    });
    setBusy(false);
    if (error) {
      setMessage("That reward didn't save. Try again.");
      return;
    }
    const ready: string[] = data ?? [];
    setMessage(ready.length ? `Saved. Level up is ready for ${ready.join(", ")}.` : "Saved.");
    setReason("");
    await load();
  }

  return (
    <div className="space-y-4">
      <section className="j-card space-y-3" aria-label="Party XP">
        <h3 className="j-h text-xl"><StarIcon aria-hidden="true" className="j-ico" /> Party XP</h3>
        {party.length === 0 && (
          <p className="text-sm italic text-[var(--color-muted)]">
            No characters in this campaign yet.
          </p>
        )}
        {party.map((m) => {
          const p = xpProgress(m.experience_points);
          return (
            <div key={m.character_id} className="space-y-1">
              <div className="flex items-baseline gap-2 text-sm">
                <b className="flex-1">
                  {labels[m.character_id] ?? m.character_name}
                  {m.player_user_id === userId ? " (you)" : ""}
                </b>
                <span className="text-[var(--color-muted)]">
                  {m.experience_points.toLocaleString()} XP · XP level {p.level}
                </span>
              </div>
              <div
                className="h-2 rounded bg-black/60 overflow-hidden"
                role="progressbar"
                aria-valuenow={p.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${m.character_name} XP to next level`}
              >
                <div
                  className="h-full bg-[var(--color-ember)]"
                  style={{ width: `${p.percent}%` }}
                />
              </div>
              <div className="text-[11px] text-[var(--color-muted)]">
                {m.pending_level_up
                  ? <><ArrowUpIcon aria-hidden="true" className="j-ico" /> Level up ready</>
                  : p.next
                    ? `${p.left.toLocaleString()} XP to level ${p.level + 1}`
                    : "Top level"}
              </div>
            </div>
          );
        })}
      </section>

      {isDm && party.length > 0 && (
        <form className="j-card space-y-3" onSubmit={award} aria-label="Give a reward">
          <h3 className="j-h text-xl"><GiftIcon aria-hidden="true" className="j-ico" /> Give a reward</h3>
          <div className="flex gap-2" role="radiogroup" aria-label="Reward kind">
            {(["xp", "milestone"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                className={`j-tap ${kind === k ? "j-btn" : "j-btn-ghost"} px-3`}
                onClick={() => setKind(k)}
              >
                {k === "xp" ? "XP" : "Milestone (level up)"}
              </button>
            ))}
          </div>
          {kind === "xp" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="j-input w-32 min-h-[44px]"
                type="number"
                min={1}
                max={1000000}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                aria-label="XP amount"
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={split}
                  onChange={(e) => setSplit(e.target.checked)}
                />{" "}
                Split between them
              </label>
              <span className="text-xs text-[var(--color-muted)]">
                {each.toLocaleString()} XP each
              </span>
            </div>
          )}
          <fieldset className="flex flex-wrap gap-2">
            <legend className="text-xs text-[var(--color-muted)] mb-1">Who gets it</legend>
            {party.map((m) => (
              <label
                key={m.character_id}
                className="j-cond-pill flex items-center gap-1 min-h-[36px]"
              >
                <input
                  type="checkbox"
                  checked={!!picked[m.character_id]}
                  onChange={(e) => setPicked({ ...picked, [m.character_id]: e.target.checked })}
                />{" "}
                {labels[m.character_id] ?? m.character_name}
              </label>
            ))}
          </fieldset>
          <input aria-label="Why? (Beat the troll, saved the town)"
            className="j-input w-full min-h-[44px]"
            maxLength={300}
            placeholder="Why? (Beat the troll, saved the town)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {message && (
            <p role="status" className="text-sm j-glow-text">
              {message}
            </p>
          )}
          <button
            type="submit"
            className="j-btn min-h-[44px]"
            disabled={busy || !chosen.length || (kind === "xp" && each < 1)}
          >
            {busy
              ? "Saving…"
              : kind === "xp"
                ? `Give ${each.toLocaleString()} XP each`
                : "Give milestone"}
          </button>
        </form>
      )}

      <section className="j-card space-y-2" aria-label="Reward log">
        <h3 className="j-h text-xl"><ScrollTextIcon aria-hidden="true" className="j-ico" /> Reward log</h3>
        {log.length === 0 && (
          <p className="text-sm italic text-[var(--color-muted)]">No rewards yet.</p>
        )}
        {log.map((r) => (
          <div key={r.id} className="text-sm border-b border-white/5 pb-1">
            <b>{r.kind === "xp" ? `+${r.amount.toLocaleString()} XP each` : "Milestone"}</b> to{" "}
            {r.character_names.join(", ")}
            {r.reason ? <span className="text-[var(--color-muted)]"> · {r.reason}</span> : null}
            {r.leveled.length > 0 && (
              <div className="text-xs j-glow-text"><ArrowUpIcon aria-hidden="true" className="j-ico" /> Level up ready: {r.leveled.join(", ")}</div>
            )}
            <div className="text-[10px] text-[var(--color-muted)]">
              {new Date(r.created_at).toLocaleString()}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
