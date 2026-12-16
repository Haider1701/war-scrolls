import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

/** Keep only picture addresses a browser can show safely in an <img>. */
export function portraitMap(rows: { character_id?: string | null; image_url?: string | null }[]) {
  const out: Record<string, string> = {};
  for (const r of rows) {
    const url = (r.image_url ?? "").trim();
    if (!r.character_id || !url) continue;
    if (/^https:\/\//i.test(url) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(url)) out[r.character_id] = url;
  }
  return out;
}

/** Portraits of the party's characters, for faces on their map tokens. */
export function usePartyPortraits(campaignId: string | null | undefined, isDm: boolean) {
  const [portraits, setPortraits] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!campaignId) {
      setPortraits({});
      return;
    }
    let alive = true;
    const load = async () => {
      const res = isDm
        ? await db.from("party_status").select("character_id,image_url").eq("campaign_id", campaignId)
        : await db.rpc("party_view", { _campaign_id: campaignId });
      if (alive && !res.error) setPortraits(portraitMap(res.data ?? []));
    };
    void load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 120_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [campaignId, isDm]);
  return portraits;
}
