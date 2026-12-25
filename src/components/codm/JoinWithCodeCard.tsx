import { useCallback, useEffect, useState } from "react";
import { joinWithCode, loadWatched, normalizeCampaignCode, removeHelper, type JoinResult, type Watched } from "@/lib/coDm";
import { notifyDmChanged } from "@/lib/dmAccess";
import { SpectatorScreen } from "./SpectatorScreen";
import { EyeIcon } from "lucide-react";

/**
 * Enter a co-DM or watch code from a DM. Also lists the games this person watches.
 */
export function JoinWithCodeCard({ userId, onJoinedCoDm }: { userId: string; onJoinedCoDm?: (campaignId: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<JoinResult | null>(null);
  const [watched, setWatched] = useState<Watched[]>([]);
  const [watching, setWatching] = useState<Watched | null>(null);

  const refresh = useCallback(async () => setWatched(await loadWatched()), []);
  useEffect(() => { void refresh(); }, [refresh]);

  async function submit() {
    setBusy(true);
    setError("");
    setDone(null);
    const { result, error: e } = await joinWithCode(code);
    setBusy(false);
    if (e || !result) { setError(e ?? "That didn't work. Try again."); return; }
    setDone(result);
    setCode("");
    if (result.joinedAs === "co_dm") {
      notifyDmChanged();
      onJoinedCoDm?.(result.campaignId);
    } else {
      void refresh();
    }
  }

  async function stopWatching(w: Watched) {
    if (!window.confirm(`Stop watching ${w.name}?`)) return;
    const e = await removeHelper(w.campaign_id, { user_id: userId, role: "spectator" });
    if (e) setError(e);
    void refresh();
  }

  return (
    <div className="space-y-2">
      <div className="text-xs text-[var(--color-muted)]">Co-DM or watch a game</div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <input
          className="j-input flex-1 uppercase tracking-widest"
          placeholder="8-letter code from a DM"
          aria-label="Co-DM or watch code"
          value={code}
          maxLength={12}
          onChange={(e) => setCode(normalizeCampaignCode(e.target.value))}
        />
        <button className="j-btn j-btn-ghost" type="submit" disabled={busy || code.length < 8}>{busy ? "Checking…" : "Use code"}</button>
      </form>
      {error && <div className="text-xs text-[var(--color-blood)] italic" role="alert">{error}</div>}
      {done && (
        <div className="text-xs text-[var(--color-ember)]" role="status">
          {done.joinedAs === "co_dm"
            ? `You're now a co-DM of ${done.campaignName}. Open the DM side to help run it.`
            : `You can now watch ${done.campaignName}.`}
        </div>
      )}
      {watched.length > 0 && (
        <ul className="space-y-1">
          {watched.map((w) => (
            <li key={w.campaign_id} className="j-card flex items-center gap-2 !py-2">
              <div className="flex-1 min-w-0">
                <div className="j-glow-text truncate"><EyeIcon aria-hidden="true" className="j-ico" /> {w.name}</div>
                <div className="text-[11px] text-[var(--color-muted)]">DM: {w.dm_name}</div>
              </div>
              <button className="j-btn !py-1 !px-2 text-xs" onClick={() => setWatching(w)}>Watch</button>
              <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" onClick={() => void stopWatching(w)}>Stop</button>
            </li>
          ))}
        </ul>
      )}
      {watching && <SpectatorScreen campaignId={watching.campaign_id} fallbackName={watching.name} onClose={() => setWatching(null)} />}
    </div>
  );
}
