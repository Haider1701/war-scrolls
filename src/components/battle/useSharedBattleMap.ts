import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { findSharedMap } from "@/lib/battleApi";

const CHECK_MS = 40_000;

/** True when one of these campaigns has a battle map showing to players. Re-checks now and then. */
export function useSharedBattleMap(campaignIds: string[]) {
  const [found, setFound] = useState<{ id: string; campaign_id: string } | null>(null);
  const key = campaignIds.join(",");
  useEffect(() => {
    let alive = true;
    const ids = key ? key.split(",") : [];
    const check = async () => {
      const m = ids.length ? await findSharedMap(ids) : null;
      if (alive)
        setFound((cur) =>
          cur?.id === m?.id ? cur : m ? { id: m.id, campaign_id: m.campaign_id } : null,
        );
    };
    void check();
    // A newly shown map arrives over realtime. A map being hidden doesn't, so also check every so often.
    const ch = ids.length
      ? supabase
          .channel(`battle-find-${ids[0]}-${crypto.randomUUID()}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "battle_maps" },
            () => void check(),
          )
          .subscribe()
      : null;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, CHECK_MS);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
      if (ch) void supabase.removeChannel(ch);
    };
  }, [key]);
  return found;
}
