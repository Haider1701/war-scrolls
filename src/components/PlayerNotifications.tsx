import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { CircleCheckIcon, CircleXIcon } from "lucide-react";

const db = supabase as any;

type PlayerNotif = {
  id: string;
  player_user_id: string;
  from_user_id: string;
  campaign_id: string | null;
  membership_id: string | null;
  character_id: string | null;
  kind: string;
  message: string;
  status: string;
  is_read: boolean;
  created_at: string;
};

/** Sheet-access requests from DMs, kept up to date as they arrive. */
export function usePlayerNotifications(userId: string) {
  const [notifs, setNotifs] = useState<PlayerNotif[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await db
      .from("player_notifications")
      .select("*")
      .eq("player_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    setNotifs((data ?? []) as PlayerNotif[]);
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const ch = supabase
      .channel("player-notifs-" + userId + "-" + Math.random().toString(36).slice(2))
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "player_notifications", filter: `player_user_id=eq.${userId}` },
        () => load(),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, load]);

  async function respond(n: PlayerNotif, grant: boolean) {
    setBusy(n.id);
    if (grant && n.membership_id) {
      await db.from("campaign_members").update({ share_sheet_with_dm: true }).eq("id", n.membership_id);
    }
    await db
      .from("player_notifications")
      .update({ status: grant ? "granted" : "declined", is_read: true })
      .eq("id", n.id);
    setBusy(null);
    await load();
  }

  const pending = notifs.filter((n) => n.status === "pending").length;
  return { notifs, pending, busy, respond };
}

/** The Notifications page: each request with Grant and Decline. */
export function PlayerNotificationsList({ userId }: { userId: string }) {
  const { notifs, busy, respond } = usePlayerNotifications(userId);
  if (notifs.length === 0) {
    return <div className="text-[var(--color-muted)] italic text-sm py-6 text-center">Nothing here yet. When a DM asks to see your sheet, it shows up here.</div>;
  }
  return (
    <div className="space-y-2">
      {notifs.map((n) => (
        <div key={n.id} className="j-card text-sm">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
            {new Date(n.created_at).toLocaleString()}
          </div>
          <div className="mt-1">{n.message}</div>
          {n.status === "pending" ? (
            <div className="flex gap-2 mt-2">
              <button className="j-btn flex-1" disabled={busy === n.id} onClick={() => respond(n, true)}>
                <CircleCheckIcon aria-hidden="true" className="j-ico" /> Grant Access
              </button>
              <button className="j-btn j-btn-ghost flex-1" disabled={busy === n.id} onClick={() => respond(n, false)}>
                <CircleXIcon aria-hidden="true" className="j-ico" /> Decline
              </button>
            </div>
          ) : (
            <div className={`text-xs italic mt-2 ${n.status === "granted" ? "text-[var(--color-ally)]" : "text-[var(--color-blood)]"}`}>
              {n.status === "granted" ? <><CircleCheckIcon aria-hidden="true" className="j-ico" /> Access granted</> : <><CircleXIcon aria-hidden="true" className="j-ico" /> Declined</>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
