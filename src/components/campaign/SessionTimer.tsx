import { useEffect, useRef, useState } from "react";
import {
  breakDue,
  elapsed,
  formatDuration,
  markBreak,
  pauseTimer,
  resetTimer,
  sanitizeTimer,
  sinceBreak,
  startTimer,
  type TimerState,
} from "@/lib/dmToolkit";
import * as accountStorage from "@/lib/accountStorage";
import { CheckIcon, CoffeeIcon, PauseIcon, PlayIcon, TimerIcon } from "lucide-react";

function read(key: string): TimerState {
  try {
    return sanitizeTimer(JSON.parse(accountStorage.getItem(key) ?? "null"));
  } catch {
    return sanitizeTimer(null);
  }
}

/** A soft two-note chime made in the browser, so no sound file is needed. */
function chime() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.connect(g);
      g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.35;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.start(t);
      o.stop(t + 0.32);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* sound is optional */
  }
}

/**
 * Session timer with a break reminder. Reusable: give it any storage key and it keeps its
 * state in this browser, so it survives a page reload. `compact` shows one line for a side bar.
 */
export function SessionTimer({
  storageKey,
  compact = false,
}: {
  storageKey: string;
  compact?: boolean;
}) {
  const [t, setT] = useState<TimerState>(() => read(storageKey));
  const [now, setNow] = useState(() => Date.now());
  const alerted = useRef(false);

  useEffect(() => {
    setT(read(storageKey));
  }, [storageKey]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) setT(read(storageKey));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("storage", onStorage);
    };
  }, [storageKey]);

  function update(next: TimerState) {
    setT(next);
    try {
      accountStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* storage full or blocked */
    }
  }

  const due = breakDue(t, now);
  useEffect(() => {
    if (due && !alerted.current) {
      alerted.current = true;
      chime();
      navigator.vibrate?.(300);
    }
    if (!due) alerted.current = false;
  }, [due]);

  const running = t.startedAt !== null && t.pausedAt === null;
  const total = formatDuration(elapsed(t, now));
  const nextBreak = Math.max(0, t.breakEvery * 60000 - sinceBreak(t, now));

  if (compact) {
    return (
      <div
        className={`flex items-center gap-2 text-sm ${due ? "j-glow-text" : ""}`}
        aria-label="Session timer"
      >
        <span aria-hidden><TimerIcon aria-hidden="true" className="j-ico" /></span>
        <span className="font-mono">{total}</span>
        <button
          type="button"
          className="j-btn-ghost min-h-[44px] px-2"
          aria-label={running ? "Pause session timer" : "Start session timer"}
          onClick={() => update(running ? pauseTimer(t, Date.now()) : startTimer(t, Date.now()))}
        >
          {running ? <PauseIcon aria-hidden="true" className="j-ico" /> : <PlayIcon aria-hidden="true" className="j-ico" />}
        </button>
        {due && (
          <button
            type="button"
            className="j-btn min-h-[44px] px-2"
            onClick={() => update(markBreak(t, Date.now()))}
          >
            Break taken
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="j-card space-y-3" aria-label="Session timer">
      <div className="flex items-center justify-between gap-2">
        <h3 className="j-h text-lg"><TimerIcon aria-hidden="true" className="j-ico" /> Session timer</h3>
        <span className="font-mono j-h text-3xl" aria-live="off">
          {total}
        </span>
      </div>
      {due ? (
        <div className="rounded border border-[var(--color-ember)] p-3 space-y-2" role="alert">
          <div>
            <b>Time for a break.</b> You've played {formatDuration(sinceBreak(t, now))} since the
            last one.
          </div>
          <button
            type="button"
            className="j-btn min-h-[44px]"
            onClick={() => update(markBreak(t, Date.now()))}
          >
            <CheckIcon aria-hidden="true" className="j-ico" /> Break taken
          </button>
        </div>
      ) : (
        t.startedAt !== null && (
          <p className="text-xs text-[var(--color-muted)]">
            {running ? `Next break reminder in ${formatDuration(nextBreak)}.` : "Paused."}
          </p>
        )
      )}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          className="j-btn min-h-[44px]"
          onClick={() => update(running ? pauseTimer(t, Date.now()) : startTimer(t, Date.now()))}
        >
          {running ? <><PauseIcon aria-hidden="true" className="j-ico" /> Pause</> : t.startedAt === null ? <><PlayIcon aria-hidden="true" className="j-ico" /> Start</> : <><PlayIcon aria-hidden="true" className="j-ico" /> Resume</>}
        </button>
        <button
          type="button"
          className="j-btn-ghost min-h-[44px]"
          disabled={t.startedAt === null}
          onClick={() => update(markBreak(t, Date.now()))}
        >
          <CoffeeIcon aria-hidden="true" className="j-ico" /> Break now
        </button>
        <button
          type="button"
          className="j-btn-ghost min-h-[44px]"
          disabled={t.startedAt === null}
          onClick={() => {
            if (window.confirm("Reset the session timer to zero?")) update(resetTimer(t));
          }}
        >
          ↺ Reset
        </button>
      </div>
      <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
        Remind me to take a break every
        <select
          className="j-input min-h-[44px]"
          value={t.breakEvery}
          onChange={(e) => update({ ...t, breakEvery: Number(e.target.value) })}
        >
          {[30, 45, 60, 75, 90, 120, 180].map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}
