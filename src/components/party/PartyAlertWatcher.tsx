import { useCallback, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/Toast";
import { partyAlerts, type AlertRow } from "@/lib/partyAlerts";

const db = supabase as any;

/**
 * Watches the party and pops a message when someone drops to 0 HP, fails a
 * death save, becomes stable, dies or gets back up. Shows nothing by itself.
 */
export function PartyAlertWatcher({
  campaignId,
  userId,
  isDm,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
}) {
  const toast = useToast();
  const prev = useRef<AlertRow[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(async () => {
    const res = isDm
      ? await db
          .from("party_status")
          .select(
            "membership_id,player_user_id,name,hp_current,death_save_successes,death_save_failures",
          )
          .eq("campaign_id", campaignId)
      : await db.rpc("party_view", { _campaign_id: campaignId });
    if (res.error) return;
    const rows = ((res.data ?? []) as AlertRow[]).map((r) => ({
      membership_id: r.membership_id,
      player_user_id: r.player_user_id,
      name: r.name,
      hp_current: Number(r.hp_current) || 0,
      death_save_successes: Number(r.death_save_successes) || 0,
      death_save_failures: Number(r.death_save_failures) || 0,
    }));
    const alerts = partyAlerts(prev.current, rows, isDm ? undefined : userId);
    prev.current = rows;
    for (const a of alerts) toast(a.text);
    if (alerts.some((a) => a.tone === "danger")) {
      try {
        navigator.vibrate?.([200, 80, 200]);
      } catch {
        /* not supported */
      }
    }
  }, [campaignId, isDm, userId, toast]);

  useEffect(() => {
    prev.current = null;
    void check();
    const soon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void check();
      }, 400);
    };
    const ch = supabase
      .channel(`party-alerts-${campaignId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: isDm ? "party_status" : "campaign_party_pings",
          filter: `campaign_id=eq.${campaignId}`,
        },
        soon,
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [campaignId, isDm, check]);

  return null;
}
