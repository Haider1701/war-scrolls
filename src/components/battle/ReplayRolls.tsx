import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { Move } from "@/lib/battleStory";
import { rollLine, rollsAfterLastMove, rollsAtStep, rollWindow, type ReplayRoll } from "@/lib/replayRolls";
import { DicesIcon, LockIcon } from "lucide-react";

const db = supabase as any;

/** The dice rolls that go with the replay position. DM only, like the replay itself. */
export function ReplayRolls({ campaignId, moves, step }: { campaignId: string; moves: Move[]; step: number | null }) {
  const [rolls, setRolls] = useState<ReplayRoll[] | null>(null);
  const firstId = moves[0]?.id ?? null;
  const lastId = moves[moves.length - 1]?.id ?? null;

  useEffect(() => {
    const w = rollWindow(moves);
    if (!w) { setRolls([]); return; }
    let alive = true;
    void (async () => {
      const { data, error } = await db
        .from("campaign_rolls")
        .select("id,roller_name,label,total,crit,damage_total,visibility,created_at")
        .eq("campaign_id", campaignId)
        .gte("created_at", w.from)
        .lte("created_at", w.to)
        .order("created_at", { ascending: true })
        .limit(1000);
      if (alive) setRolls(error ? [] : ((data ?? []) as ReplayRoll[]));
    })();
    return () => { alive = false; };
    // Reload when the set of moves changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, firstId, lastId, moves.length]);

  if (!rolls || !moves.length) return null;
  if (!rolls.length) return <div className="text-xs italic text-[var(--color-muted)]">No dice were rolled in the app during these moves.</div>;

  const atEnd = step == null || step >= moves.length;
  const shown = step == null ? [] : rollsAtStep(rolls, moves, step);
  const after = atEnd ? rollsAfterLastMove(rolls, moves) : [];
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="text-xs text-[var(--color-muted)]"><DicesIcon aria-hidden="true" className="j-ico" /> {rolls.length} roll{rolls.length === 1 ? "" : "s"} during this fight.{step == null ? " Play the replay to see them move by move." : ""}</div>
      {step != null && (shown.length || after.length ? (
        <ul className="space-y-0.5 text-xs">
          {shown.map((r) => <RollItem key={r.id} r={r} />)}
          {after.length > 0 && <li className="text-[var(--color-muted)] italic pt-1">After the last move:</li>}
          {after.map((r) => <RollItem key={r.id} r={r} />)}
        </ul>
      ) : (
        <div className="text-xs italic text-[var(--color-muted)]">No rolls at this point.</div>
      ))}
    </div>
  );
}

function RollItem({ r }: { r: ReplayRoll }) {
  return (
    <li className={r.crit === "hit" ? "text-[var(--color-ember)]" : r.crit === "miss" ? "text-[var(--color-blood)]" : ""}>
      <span className="text-[var(--color-muted)]">{new Date(r.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} </span>
      {rollLine(r)}{r.visibility === "dm" ? <> <LockIcon aria-hidden="true" className="j-ico" /></> : ""}
    </li>
  );
}
