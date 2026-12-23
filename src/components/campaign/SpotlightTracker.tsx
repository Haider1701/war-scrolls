import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/dmToolkit";
import {
  giveSpotlight,
  NEW_SPOTLIGHT,
  quietest,
  sanitizeSpotlight,
  spotlightSeconds,
  type Spotlight,
} from "@/lib/tableExtras";
import { useParty } from "./RecapVotes";
import * as accountStorage from "@/lib/accountStorage";
import { FlashlightIcon } from "lucide-react";

/** DM only, kept on this device: who has had the scene, and for how long, so nobody is left out. */
export function SpotlightTracker({ campaignId }: { campaignId: string }) {
  const { party } = useParty(campaignId);
  const key = `ember:spotlight:${campaignId}`;
  const [s, setS] = useState<Spotlight>(() => {
    try {
      return sanitizeSpotlight(JSON.parse(accountStorage.getItem(key) ?? "null"));
    } catch {
      return NEW_SPOTLIGHT;
    }
  });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      accountStorage.setItem(key, JSON.stringify(s));
    } catch {
      /* storage full or blocked: the tracker still works for this visit */
    }
  }, [key, s]);

  const running = s.current !== null;
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [running]);

  if (party.length === 0) return null;
  const ids = party.map((m) => m.character_id);
  const quiet = quietest(s, ids, now);
  const quietName = party.find((m) => m.character_id === quiet)?.character_name;
  const max = Math.max(1, ...ids.map((id) => spotlightSeconds(s, id, now)));

  return (
    <section className="j-card space-y-2" aria-label="Spotlight tracker">
      <div className="flex items-center gap-2">
        <h3 className="j-h text-lg flex-1"><FlashlightIcon aria-hidden="true" className="j-ico" /> Spotlight</h3>
        <button
          type="button"
          className="j-btn-ghost min-h-[40px] px-3 text-xs"
          onClick={() => {
            if (window.confirm("Start the spotlight count again?"))
              setS({ ...NEW_SPOTLIGHT, seconds: {}, turns: {} });
          }}
        >
          Reset
        </button>
      </div>
      <p className="text-xs text-[var(--color-muted)]">
        Tap a character when the scene turns to them. Tap again to pause.
      </p>
      {party.map((m) => {
        const secs = spotlightSeconds(s, m.character_id, now);
        const on = s.current === m.character_id;
        return (
          <button
            key={m.character_id}
            type="button"
            aria-pressed={on}
            className={`w-full text-left rounded border px-2 py-1 min-h-[44px] ${on ? "border-[var(--color-ember)] j-glow-text" : "border-white/10"}`}
            onClick={() => {
              const t = Date.now();
              setNow(t);
              setS((cur) => giveSpotlight(cur, m.character_id, t));
            }}
          >
            <div className="flex items-baseline gap-2 text-sm">
              <span className="flex-1">
                {on ? <><FlashlightIcon aria-hidden="true" className="j-ico" /> </> : ""}
                {m.character_name}
              </span>
              <span className="text-xs text-[var(--color-muted)]">
                {formatDuration(secs * 1000)} · {s.turns[m.character_id] ?? 0}×
              </span>
            </div>
            <div className="h-1 mt-1 rounded bg-black/50 overflow-hidden">
              <div
                className="h-full bg-[var(--color-ember)]"
                style={{ width: `${(secs / max) * 100}%` }}
              />
            </div>
          </button>
        );
      })}
      {quietName && (
        <p className="text-xs">
          Quietest so far: <b>{quietName}</b>. Maybe turn the scene to them next.
        </p>
      )}
    </section>
  );
}
