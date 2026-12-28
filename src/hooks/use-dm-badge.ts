import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";

const db = supabase as any;

/** How many unread notices the DM has (join requests and the like), kept live. */
export function useDmBadge(userId: string, isDm: boolean): number {
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    if (!isDm) { setPendingCount(0); return; }
    let alive = true;
    async function loadCount() {
      const { data } = await db.from("gm_notifications").select("id").eq("gm_user_id", userId).eq("is_read", false);
      if (alive) setPendingCount((data ?? []).length);
    }
    loadCount();
    const ch = supabase
      .channel("dm-badge-" + userId + "-" + crypto.randomUUID())
      .on("postgres_changes", { event: "*", schema: "public", table: "gm_notifications", filter: `gm_user_id=eq.${userId}` }, loadCount)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [isDm, userId]);

  return pendingCount;
}
