import { useTableSounds } from "@/lib/useTableSounds";

/**
 * Player's sound switch in the live table's top bar. Sounds the DM plays on the
 * soundboard play here too once it's on (a browser only allows sound after a tap).
 */
export function PlayerTableSound({ campaignId }: { campaignId: string }) {
  const t = useTableSounds(campaignId);
  return (
    <>
      <div
        className={`lt-sound-pill${t.on ? " is-on" : ""}`}
        role="group"
        aria-label="Table sound"
        data-table-sound
      >
        <button
          type="button"
          className="lt-icon-btn"
          aria-pressed={t.on}
          onClick={() => (t.on ? t.turnOff() : t.turnOn())}
          aria-label={t.on ? "Turn table sound off" : "Turn table sound on"}
          title={t.on ? "Table sound is on" : "Turn on table sound to hear the DM's sounds"}
        >
          {t.on ? "🔊" : "🔇"}
        </button>
        {t.on && (
          <input
            type="range"
            className="hidden sm:block w-20 accent-[var(--color-ember)]"
            min={0}
            max={100}
            value={t.volume}
            aria-label="Table sound volume"
            onChange={(e) => t.setVolume(Number(e.target.value))}
          />
        )}
      </div>
      {t.unsupported && (
        <div className="lt-sound-nudge" role="alert">
          This browser can't play sounds. Try Chrome, Edge, Firefox or Safari.
        </div>
      )}
      {!t.on && !t.unsupported && t.missed && (
        <div className="lt-sound-nudge" role="status" data-table-sound>
          <span>🎵 The DM is playing sounds.</span>
          <button type="button" className="j-btn !py-0.5 !px-2 text-xs" onClick={t.turnOn}>
            Turn on sound
          </button>
        </div>
      )}
    </>
  );
}
