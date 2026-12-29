/**
 * Player side of table sounds (see soundSync.ts): plays what the DM plays.
 * Browsers only allow sound after a tap on the page, so a player turns table sound on
 * once; after that the first tap on the page turns it back on.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { SOUND_IDS, SoundEngine } from "./soundboard";
import { newAudioContext } from "./audioSession";
import {
  cleanLoops,
  makeRowFollower,
  planLoops,
  type LiveSoundsRow,
  type Loops,
  type SendSounds,
} from "./soundSync";

const db = supabase as any;

/** How often a player's device reads the DM's board while the live table is in view. */
const CATCH_UP_MS = 4000;

/** Broadcast topic that tells the table "the DM's board changed, read it again". */
const pingTopic = (campaignId: string) => `table-sounds-ping-${campaignId}`;

/**
 * Tells the table the DM's board changed. A broadcast has to use the same topic as the
 * players' listeners, and the client hands back the same channel object for a topic it
 * already has. So the DM's device never keeps a second subscribed channel on that topic
 * (that broke its own listener, and the listener's clean-up then killed the sender):
 * if this device is listening already, the ping goes out on that channel; otherwise a
 * throwaway channel sends it over HTTP and is removed again.
 */
function pingTable(campaignId: string) {
  const topic = pingTopic(campaignId);
  const client = supabase as any;
  const existing = (client.getChannels?.() ?? []).find((c: any) => c?.topic === `realtime:${topic}`);
  // The ping carries nothing: players read the row themselves, through row security,
  // so a ping from anyone else can only make them read it once more.
  if (existing) {
    void Promise.resolve(existing.send({ type: "broadcast", event: "changed", payload: {} })).catch(() => {});
    return;
  }
  const ch = client.channel(topic);
  const sent = typeof ch.httpSend === "function"
    ? ch.httpSend("changed", {})
    : ch.send({ type: "broadcast", event: "changed", payload: {} });
  void Promise.resolve(sent)
    .catch(() => {})
    .finally(() => {
      // A listener may have picked this channel up and subscribed while the ping was in
      // flight; then it's theirs now and stays.
      if (ch.state && ch.state !== "closed") return;
      void Promise.resolve(client.removeChannel(ch)).catch(() => {});
    });
}

/**
 * One ping listener per campaign on this device, shared by everyone who wants it.
 * The topic has to be the same one the DM sends on, and the client hands back the
 * channel it already has for a topic. A second listener (the table opened again
 * before the old one finished closing) then added its callback to a channel that was
 * already subscribed, which throws and took the whole page down.
 */
const pingListeners = new Map<string, { ch: any; fns: Set<() => void> }>();
function listenForPings(campaignId: string, fn: () => void): () => void {
  const topic = pingTopic(campaignId);
  let entry = pingListeners.get(topic);
  if (!entry) {
    const fns = new Set<() => void>();
    const client = supabase as any;
    // A throwaway sender channel from pingTable() may still hold the topic: clear it first.
    const stale = (client.getChannels?.() ?? []).find((c: any) => c?.topic === `realtime:${topic}`);
    if (stale) void Promise.resolve(client.removeChannel(stale)).catch(() => {});
    let ch: any;
    try {
      ch = client
        .channel(topic)
        .on("broadcast", { event: "changed" }, () => fns.forEach((f) => f()))
        .subscribe();
    } catch (e) {
      // Live pings are a nicety: the regular read of the row still picks changes up.
      console.warn("Table sounds ping listener failed", e);
      return () => {};
    }
    entry = { ch, fns };
    pingListeners.set(topic, entry);
  }
  entry.fns.add(fn);
  const mine = entry;
  return () => {
    mine.fns.delete(fn);
    if (mine.fns.size || pingListeners.get(topic) !== mine) return;
    pingListeners.delete(topic);
    void Promise.resolve(supabase.removeChannel(mine.ch)).catch(() => {});
  };
}

/** Writes the DM's board for the table (row security lets only the DM team write). */
export const sendTableSounds: SendSounds = async (patch) => {
  const res = await db.from("campaign_live_sounds").upsert(patch, { onConflict: "campaign_id" });
  if (!res?.error) pingTable(patch.campaign_id);
  return res;
};

const PREF_KEY = "ember.tableSound";
const readPref = (): "on" | "off" | null => {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === "on" || v === "off" ? v : null;
  } catch {
    return null;
  }
};
const writePref = (v: "on" | "off") => {
  try {
    localStorage.setItem(PREF_KEY, v);
  } catch {
    /* private mode */
  }
};

export type TableSounds = {
  /** Sound is on for this device. */
  on: boolean;
  /** The browser has no way to play sound. */
  unsupported: boolean;
  /** Background sounds the DM has on now. */
  dmLoops: string[];
  /** Something was played by the DM while sound was off here. */
  missed: boolean;
  volume: number;
  setVolume(v: number): void;
  turnOn(): void;
  turnOff(): void;
};

/** Follows the DM's board for one campaign. Call turnOn() from a tap. */
export function useTableSounds(campaignId: string): TableSounds {
  const [row, setRow] = useState<LiveSoundsRow | null>(null);
  const [on, setOn] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [missed, setMissed] = useState(false);
  const [volume, setVol] = useState(70);
  const engine = useRef<SoundEngine | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const volumes = useRef<Loops>({});
  const lastShot = useRef<string | null | undefined>(undefined);
  const onRef = useRef(false);
  onRef.current = on;
  const volRef = useRef(volume);
  volRef.current = volume;

  // Read the row now and follow changes. Live updates come two ways (the database's
  // change feed, and a "changed" ping that the DM's device sends); each one makes the
  // player read the row again. The row is also read every few seconds while the page is
  // in view, so a missed live update only delays a sound instead of losing it.
  useEffect(() => {
    let alive = true;
    const follower = makeRowFollower({
      read: async () => {
        const { data, error } = await db
          .from("campaign_live_sounds")
          .select("campaign_id, loops, shot_id, shot_volume, shot_key")
          .eq("campaign_id", campaignId)
          .maybeSingle();
        if (error) throw error;
        return (data as LiveSoundsRow | null) ?? null;
      },
      apply: (data) => {
        if (!alive) return;
        // A sound played before you came in isn't played again.
        if (lastShot.current === undefined) lastShot.current = data?.shot_key ?? null;
        setRow(data);
      },
      intervalMs: CATCH_UP_MS,
      isVisible: () => typeof document === "undefined" || document.visibilityState === "visible",
    });
    follower.check();
    follower.start();

    const changes = supabase
      .channel(`live-sounds-${campaignId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "campaign_live_sounds",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => follower.check(),
      )
      .subscribe((status: string, err?: unknown) => {
        if (status === "SUBSCRIBED") follower.check();
        else if (status !== "CLOSED")
          console.warn(`Table sounds live updates: ${status}`, err ?? "");
      });
    const stopPing = listenForPings(campaignId, () => follower.check());

    const back = () => {
      if (document.visibilityState === "visible") follower.check();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("online", back);
    return () => {
      alive = false;
      follower.stop();
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("online", back);
      void supabase.removeChannel(changes);
      stopPing();
    };
  }, [campaignId]);

  const dmLoops = cleanLoops(row?.loops);

  // Background sounds follow the DM.
  const loopsKey = JSON.stringify(dmLoops);
  useEffect(() => {
    const e = engine.current;
    if (!e || !on) return;
    const target = cleanLoops(row?.loops);
    const plan = planLoops(e.playing, volumes.current, target);
    plan.stop.forEach((id) => e.stop(id));
    plan.start.forEach(([id, v]) => e.start(id, v));
    plan.volume.forEach(([id, v]) => e.setVolume(id, v));
    volumes.current = target;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loopsKey, on]);

  // One-shot effects play once, when they come in.
  useEffect(() => {
    if (!row || lastShot.current === undefined) return;
    const key = row.shot_key ?? null;
    if (key === lastShot.current) return;
    lastShot.current = key;
    if (!key || !row.shot_id || !SOUND_IDS.has(row.shot_id)) return;
    if (onRef.current && engine.current) engine.current.play(row.shot_id, row.shot_volume ?? 80);
    else setMissed(true);
  }, [row]);

  useEffect(() => {
    if (!on && Object.keys(dmLoops).length) setMissed(true);
  }, [loopsKey, on]); // eslint-disable-line react-hooks/exhaustive-deps

  const turnOn = useCallback(() => {
    if (!engine.current) {
      const c = newAudioContext();
      if (!c) {
        setUnsupported(true);
        return;
      }
      ctx.current = c;
      engine.current = new SoundEngine(c);
      volumes.current = {};
    }
    engine.current.setMaster(volRef.current);
    void ctx.current?.resume?.();
    writePref("on");
    setMissed(false);
    setOn(true);
  }, []);

  const turnOff = useCallback(() => {
    engine.current?.stopAll();
    volumes.current = {};
    writePref("off");
    setOn(false);
  }, []);

  const setVolume = useCallback((v: number) => {
    setVol(v);
    engine.current?.setMaster(v);
  }, []);

  // Turned on last time: the first tap anywhere on the page turns it back on.
  useEffect(() => {
    if (on || readPref() !== "on") return;
    const go = (e: Event) => {
      // A tap on the sound switch itself is handled by the switch.
      if ((e.target as Element | null)?.closest?.("[data-table-sound]")) return;
      if (!onRef.current) turnOn();
    };
    document.addEventListener("pointerdown", go, { capture: true });
    document.addEventListener("keydown", go, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", go, { capture: true });
      document.removeEventListener("keydown", go, { capture: true });
    };
  }, [turnOn, on]);

  // Leaving the live table: stop and free the device's audio.
  useEffect(
    () => () => {
      engine.current?.stopAll();
      engine.current = null;
      void ctx.current?.close?.().catch(() => {});
      ctx.current = null;
    },
    [],
  );

  return {
    on,
    unsupported,
    dmLoops: Object.keys(dmLoops),
    missed,
    volume,
    setVolume,
    turnOn,
    turnOff,
  };
}
