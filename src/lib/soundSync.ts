/**
 * Table sounds: what the DM plays on the soundboard during the live table is played
 * on each player's device too. The DM's board is kept in one database row per campaign
 * (campaign_live_sounds): background sounds that are on, with their volumes, and the
 * last one-shot effect. Players read the row and follow its live updates.
 *
 * The parts here need no browser or database, so they can be tested; the player's
 * hook is in useTableSounds.ts.
 */
import { SOUND_IDS } from "./soundboard";

export type Loops = Record<string, number>;
export type LiveSoundsRow = {
  campaign_id: string;
  loops: unknown;
  shot_id: string | null;
  shot_volume: number | null;
  shot_key: string | null;
};

const clampVol = (v: unknown) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));

/** Only known sounds, volumes 0-100, at most 16. */
export function cleanLoops(raw: unknown, known: Set<string> = SOUND_IDS): Loops {
  const out: Loops = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!known.has(id) || Object.keys(out).length >= 16) continue;
    out[id] = clampVol(v);
  }
  return out;
}

/** What to change so that `playing` (with `volumes`) becomes `target`. */
export function planLoops(playing: string[], volumes: Loops, target: Loops) {
  const start: [string, number][] = [];
  const volume: [string, number][] = [];
  const stop = playing.filter((id) => !(id in target));
  for (const [id, v] of Object.entries(target)) {
    if (!playing.includes(id)) start.push([id, v]);
    else if (volumes[id] !== v) volume.push([id, v]);
  }
  return { start, stop, volume };
}

export const sameLoops = (a: Loops, b: Loops) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] === a[k]);
};

const newKey = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`
  ).slice(0, 36);

// ---------------------------------------------------------------------------
// DM side: send the board to the table.

export type SoundPublisher = {
  /** Background sounds changed; sent after a short pause so sliders don't flood. */
  loops(loops: Loops): void;
  /** A one-shot effect was tapped; sent right away. */
  shot(id: string, volume: number): void;
  /** Send whatever is waiting now. */
  flush(): Promise<void>;
};

export type SendSounds = (
  patch: Partial<LiveSoundsRow> & { campaign_id: string },
) => PromiseLike<{ error?: unknown } | void>;

/** `send` writes a partial row (upsert on campaign_id). */
export function makePublisher(
  campaignId: string,
  send: SendSounds,
  opts: { delayMs?: number; onError?: (e: unknown) => void } = {},
): SoundPublisher {
  const delay = opts.delayMs ?? 250;
  let pending: Loops | null = null;
  let last: Loops | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const report = (r: { error?: unknown } | void) => {
    if (r && r.error) opts.onError?.(r.error);
  };
  const flush = async () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!pending) return;
    const loops = pending;
    pending = null;
    if (last && sameLoops(last, loops)) return;
    last = loops;
    report(await send({ campaign_id: campaignId, loops }));
  };
  return {
    loops(loops) {
      pending = { ...loops };
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void flush();
      }, delay);
    },
    shot(id, volume) {
      void Promise.resolve(
        send({
          campaign_id: campaignId,
          shot_id: id,
          shot_volume: clampVol(volume),
          shot_key: newKey(),
        }),
      ).then(report);
    },
    flush,
  };
}
