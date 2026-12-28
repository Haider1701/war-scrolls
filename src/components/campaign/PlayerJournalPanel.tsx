import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { CampaignDateLine } from "./DmToolsPanel";
import { RecapVotes } from "./RecapVotes";
import { NotebookIcon } from "lucide-react";

const db = supabase as any;

type Entry = { id: string; campaign_id: string; content: string; created_at: string; entry_type: string };

/**
 * Read-only Campaign Journal for players: the approved entries (session recaps and
 * so on) from every campaign this character is in. Database rules already let
 * members read approved entries, so no extra permissions are needed.
 */
export function PlayerJournalPanel({ campaignIds, userId }: { campaignIds: string[]; userId?: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const key = campaignIds.join(",");

  const load = useCallback(async () => {
    if (!campaignIds.length) { setEntries([]); setLoading(false); return; }
    setLoading(true); setError("");
    const [{ data, error: e }, { data: camps }] = await Promise.all([
      db.from("campaign_journal_entries").select("id,campaign_id,content,created_at,entry_type")
        .in("campaign_id", campaignIds).eq("status", "approved").order("created_at", { ascending: false }),
      db.from("campaigns").select("id,name").in("id", campaignIds),
    ]);
    if (e) setError("Couldn't open the campaign journal. Try again in a moment.");
    setEntries((data ?? []) as Entry[]);
    setNames(Object.fromEntries((camps ?? []).map((c: { id: string; name: string }) => [c.id, c.name])));
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { void load(); }, [load]);
  // New recaps from the DM appear without reopening the tab.
  useEffect(() => {
    if (!campaignIds.length) return;
    const ch = supabase.channel(`player-journal-${key}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_journal_entries" }, (payload: any) => {
        const row = payload.new ?? payload.old;
        if (!row?.campaign_id || campaignIds.includes(row.campaign_id)) void load();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load]);

  const many = campaignIds.length > 1;
  return (
    <section className="space-y-3">
      <div>
        <h3 className="j-h text-xl"><NotebookIcon aria-hidden="true" className="j-ico" /> Campaign Journal</h3>
        <p className="text-xs text-[var(--color-muted)]">Session recaps and chronicles shared by your DM</p>
      </div>
      {campaignIds.map((id) => <CampaignDateLine key={id} campaignId={id} />)}
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      {loading ? (
        <div className="py-8 text-center text-[var(--color-muted)]">Opening the chronicle…</div>
      ) : entries.length === 0 ? (
        <div className="j-card py-10 text-center text-sm italic text-[var(--color-muted)]">Your DM hasn't shared any chronicles yet.</div>
      ) : (
        entries.map((entry) => (
          <article key={entry.id} className="j-card">
            <div className="text-[10px] uppercase text-[var(--color-muted)]">
              {many && names[entry.campaign_id] ? `${names[entry.campaign_id]} · ` : ""}
              {entry.entry_type.replaceAll("_", " ")} · {new Date(entry.created_at).toLocaleDateString()}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{entry.content}</p>
            {userId && <RecapVotes entryId={entry.id} campaignId={entry.campaign_id} userId={userId} />}
          </article>
        ))
      )}
    </section>
  );
}
