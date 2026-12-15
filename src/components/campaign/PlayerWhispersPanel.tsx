import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { WhisperThread } from "./WhisperThread";

const db = supabase as any;

type Camp = { id: string; name: string; dm_user_id: string; dm_name: string };

/** Player side of whispers: one private thread with the DM of each campaign this character is in. */
export function PlayerWhispersPanel({ campaignIds, userId }: { campaignIds: string[]; userId: string }) {
  const [camps, setCamps] = useState<Camp[] | null>(null);
  const key = campaignIds.join(",");

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!campaignIds.length) { setCamps([]); return; }
      const { data } = await db.from("campaigns").select("id,name,dm_user_id").in("id", campaignIds);
      const dmIds = Array.from(new Set<string>((data ?? []).map((c: any) => c.dm_user_id)));
      const { data: profs } = dmIds.length ? await db.from("user_profiles").select("user_id,display_name").in("user_id", dmIds) : { data: [] };
      const names = new Map<string, string>((profs ?? []).map((p: any) => [p.user_id, p.display_name]));
      if (alive) setCamps((data ?? []).map((c: any) => ({ ...c, dm_name: names.get(c.dm_user_id) || "your DM" })));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <section className="space-y-4">
      <div>
        <h3 className="j-h text-xl">🤫 Whispers</h3>
        <p className="text-xs text-[var(--color-muted)]">Private notes between you and your DM. Other players can't see them.</p>
      </div>
      {camps === null && <div className="py-8 text-center text-[var(--color-muted)]">Listening…</div>}
      {camps?.length === 0 && <div className="j-card py-10 text-center text-sm italic text-[var(--color-muted)]">Join a campaign to whisper with your DM.</div>}
      {camps?.map((c) => (
        <div key={c.id} className="j-card space-y-2">
          {camps.length > 1 && <div className="text-[10px] uppercase text-[var(--color-muted)]">{c.name}</div>}
          <WhisperThread campaignId={c.id} userId={userId} otherUserId={c.dm_user_id} otherName={c.dm_name} />
        </div>
      ))}
    </section>
  );
}
