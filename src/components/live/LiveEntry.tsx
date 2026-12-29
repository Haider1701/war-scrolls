import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import { elapsedMs, formatClock, isLiveNow, isRunning, useLiveSession, useNow } from "@/lib/liveSession";
import { PlayIcon } from "lucide-react";

const db = supabase as any;

/** DM campaign header: opens the live table, and shows the clock when a session is running. */
export function DmLiveButton({ campaignId, onOpen }: { campaignId: string; onOpen: () => void }) {
  const ids = useMemo(() => [campaignId], [campaignId]);
  const { session } = useLiveSession(ids);
  const now = useNow(1000);
  const running = isRunning(session);
  const live = isLiveNow(session, now);
  return (
    <button
      className={`j-btn ${running ? "" : "lt-go"} !py-1.5 !px-3 text-sm lt-live-pill`}
      onClick={onOpen}
      aria-label={running ? `Open the live table. Session ${live ? "running" : "paused"} at ${formatClock(elapsedMs(session, now))}` : "Open the live table to run this campaign"}
    >
      {running ? (
        <>
          {live && <span className="lt-clock-dot" aria-hidden />}
          <span>{live ? "Live" : "Paused"}</span>
          <span className="tabular-nums">{formatClock(elapsedMs(session, now))}</span>
          <span className="hidden sm:inline">· Open table</span>
        </>
      ) : (
        <><PlayIcon aria-hidden="true" className="j-ico" /> Run live session</>
      )}
    </button>
  );
}

/**
 * Player side: a banner when one of the player's campaigns is being played right now.
 * Players can also open the table before the DM starts, to look at the map.
 */
export function PlayerLiveBanner({ campaignIds, onJoin }: { campaignIds: string[]; onJoin: (campaignId: string) => void }) {
  const { session } = useLiveSession(campaignIds);
  const now = useNow(1000);
  const [name, setName] = useState("");
  // A break, or a session the DM left open and walked away from, isn't shown as being played.
  const live = isLiveNow(session, now) ? session : null;
  const liveCampaign = live?.campaign_id ?? null;
  useEffect(() => {
    if (!liveCampaign) return;
    let alive = true;
    void db.from("campaigns").select("name").eq("id", liveCampaign).maybeSingle()
      .then(({ data }: any) => { if (alive) setName(data?.name ?? ""); });
    return () => { alive = false; };
  }, [liveCampaign]);
  if (!live) return null;
  return (
    <div className="lt-live-banner" role="status">
      <span className="lt-clock-dot" aria-hidden />
      <span className="min-w-0 flex-1">
        <strong>{name || "Your campaign"}</strong> is being played now
        <span className="text-[var(--color-muted)] tabular-nums"> · {formatClock(elapsedMs(live, now))}</span>
      </span>
      <button className="j-btn lt-go !py-1 !px-3 text-sm" onClick={() => onJoin(live.campaign_id)}>Join the table</button>
    </div>
  );
}
