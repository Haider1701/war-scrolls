import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { summarizeVotes, type RecapVote } from "@/lib/playerStory";
import { isMissingTable } from "./WhisperThread";
import { StarIcon } from "lucide-react";

const db = supabase as any;

export type PartyMember = {
  character_id: string;
  character_name: string;
  player_user_id: string;
  player_name: string;
  inspiration: boolean;
  level_text: string;
};

/** Who is in the party (character and player names). Members and the DM can read it. */
export function useParty(campaignId: string | null) {
  const [party, setParty] = useState<PartyMember[]>([]);
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    if (!campaignId) {
      setParty([]);
      return;
    }
    const { data, error } = await db.rpc("campaign_party_list", { _campaign_id: campaignId });
    if (error) {
      if (isMissingTable(error) || error.code === "42883") setMissing(true);
      return;
    }
    setParty(data ?? []);
  }, [campaignId]);
  useEffect(() => {
    void load();
  }, [load]);
  return { party, missing, reload: load };
}

/**
 * Stars and an MVP vote under a session recap. Each player votes once and can change it;
 * everyone in the campaign sees the average and the MVP count. The DM sees the results only.
 */
export function RecapVotes({
  entryId,
  campaignId,
  userId,
  isDm,
}: {
  entryId: string;
  campaignId: string;
  userId: string;
  isDm?: boolean;
}) {
  const [votes, setVotes] = useState<(RecapVote & { comment: string })[]>([]);
  const [missing, setMissing] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { party } = useParty(campaignId);
  const mineSaved = votes.find((v) => v.voter_id === userId);
  const [stars, setStars] = useState(0);
  const [mvp, setMvp] = useState<string>("");
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("journal_recap_votes")
      .select("voter_id,stars,mvp_user_id,comment")
      .eq("entry_id", entryId);
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    setVotes(data ?? []);
  }, [entryId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const ch = supabase
      .channel(`recap-votes-${entryId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "journal_recap_votes",
          filter: `entry_id=eq.${entryId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [entryId, load]);
  useEffect(() => {
    if (mineSaved) {
      setStars(mineSaved.stars);
      setMvp(mineSaved.mvp_user_id ?? "");
      setComment(mineSaved.comment ?? "");
    }
  }, [mineSaved?.stars, mineSaved?.mvp_user_id, mineSaved?.comment]);

  if (missing) return null;
  const sum = summarizeVotes(votes);
  const nameOf = (uid: string) => {
    const p = party.find((m) => m.player_user_id === uid);
    return p ? `${p.character_name} (${p.player_name})` : "A player";
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stars) return;
    setError(null);
    const row = {
      entry_id: entryId,
      campaign_id: campaignId,
      voter_id: userId,
      stars,
      mvp_user_id: mvp || null,
      comment: comment.trim().slice(0, 200),
    };
    const { error: err } = await db
      .from("journal_recap_votes")
      .upsert(row, { onConflict: "entry_id,voter_id" });
    if (err) {
      setError("Your vote didn't save. Try again.");
      return;
    }
    setOpen(false);
    await load();
  }

  return (
    <div className="mt-3 border-t border-[rgba(255,106,0,0.2)] pt-2 space-y-2 text-sm">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span>
          {sum.count ? (
            <>
              <StarIcon aria-hidden="true" className="j-ico" /> <b>{sum.average}</b> from {sum.count} vote{sum.count === 1 ? "" : "s"}
              {sum.mvp[0] ? (
                <>
                  {" "}
                  · MVP: <b>{nameOf(sum.mvp[0].userId)}</b> ({sum.mvp[0].count})
                </>
              ) : null}
            </>
          ) : (
            <span className="text-[var(--color-muted)]">No votes on this session yet.</span>
          )}
        </span>
        {!isDm && (
          <button
            type="button"
            className="j-tap j-btn-ghost !py-1 text-sm"
            onClick={() => setOpen((o) => !o)}
          >
            {mineSaved ? "Change my vote" : "Rate this session"}
          </button>
        )}
      </div>
      {isDm && votes.some((v) => v.comment) && (
        <ul className="text-xs text-[var(--color-muted)] space-y-1">
          {votes
            .filter((v) => v.comment)
            .map((v) => (
              <li key={v.voter_id}>
                “{v.comment}” · {nameOf(v.voter_id)}
              </li>
            ))}
        </ul>
      )}
      {open && !isDm && (
        <form className="space-y-2" onSubmit={submit}>
          <div className="flex gap-1" role="radiogroup" aria-label="Stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={stars === n}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                className={`j-tap text-2xl ${n <= stars ? "j-glow-text" : "opacity-40"}`}
                onClick={() => setStars(n)}
              >
                ★
              </button>
            ))}
          </div>
          <label className="block text-xs text-[var(--color-muted)]">
            Most valuable player
            <select
              className="j-input mt-1 w-full j-tap"
              value={mvp}
              onChange={(e) => setMvp(e.target.value)}
            >
              <option value="">No pick</option>
              {party
                .filter((m) => m.player_user_id !== userId)
                .map((m) => (
                  <option key={m.character_id} value={m.player_user_id}>
                    {m.character_name} ({m.player_name})
                  </option>
                ))}
            </select>
          </label>
          <input aria-label="Best moment (optional)"
            className="j-input w-full j-tap"
            placeholder="Best moment (optional)"
            maxLength={200}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-[var(--color-blood)]">
              {error}
            </p>
          )}
          <button type="submit" className="j-tap j-btn" disabled={!stars}>
            Save vote
          </button>
        </form>
      )}
    </div>
  );
}
