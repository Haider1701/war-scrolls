import { useEffect, useState } from "react";
import { PREMADE_CAMPAIGNS } from "@/lib/premadeCampaigns";
import { PlayIcon } from "lucide-react";
import { Glyph } from "@/components/ui/Glyph";

/**
 * Cards for the ready-to-run campaigns. Starting one makes a new campaign
 * with its quests, lore, handouts, factions, monsters and maps.
 */
export function PremadePicker({
  busy,
  step,
  onStart,
}: {
  busy: boolean;
  step: string | null;
  onStart: (id: string) => void;
}) {
  // Which card was pressed, so only that one says "Starting…" and shows progress.
  const [startingId, setStartingId] = useState<string | null>(null);
  useEffect(() => {
    if (!busy) setStartingId(null);
  }, [busy]);
  return (
    <div className="space-y-2 text-left">
      <div className="text-sm j-h">Ready-to-run campaigns</div>
      <p className="text-xs text-[var(--color-muted)]">
        Each comes with quests, lore and people, handouts, factions, a prep list, new monsters and
        three battle maps. Only the first quest is shown to players; you reveal the rest.
      </p>
      <ul className="grid gap-2">
        {PREMADE_CAMPAIGNS.map((c) => (
          <li key={c.id} className="j-card !p-3 flex gap-3 items-start">
            <div className="text-3xl leading-none" aria-hidden="true">
              <Glyph g={c.icon} />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="j-h">{c.name}</div>
              <div className="text-sm">{c.tagline}</div>
              <div className="text-xs text-[var(--color-muted)]">
                {c.mood} · {c.levels} · {c.maps.length} maps
              </div>
              <button
                type="button"
                className="j-btn !py-1 !px-3 text-sm mt-1"
                disabled={busy}
                onClick={() => {
                  setStartingId(c.id);
                  onStart(c.id);
                }}
                aria-label={`Start ${c.name}`}
              >
                {busy && startingId === c.id ? "Starting…" : <><PlayIcon aria-hidden="true" className="j-ico" /> Start this campaign</>}
              </button>
              {busy && step && startingId === c.id && (
                <p role="status" className="text-xs text-[var(--color-flame)]">
                  {step} Keep this page open, the maps are drawn on your device.
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {busy && step && !startingId && (
        <p role="status" className="text-xs text-[var(--color-flame)]">
          {step} Keep this page open, the maps are drawn on your device.
        </p>
      )}
    </div>
  );
}
