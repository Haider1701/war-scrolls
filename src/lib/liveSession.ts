import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp } from "@/lib/dbReady";

const db = supabase as any;

export type LiveSession = {
  id: string;
  campaign_id: string;
  started_by: string;
  title: string;
  started_at: string;
  paused_at: string | null;
  paused_ms: number;
  ended_at: string | null;
};

export type LiveAction = "start" | "pause" | "resume" | "end" | "rename";

const ms = (iso: string | null | undefined) => {
  if (!iso) return NaN;
  return new Date(iso).getTime();
};

/** How long the session has been played, breaks left out. */
export function elapsedMs(s: Pick<LiveSession, "started_at" | "paused_at" | "paused_ms" | "ended_at"> | null, now = Date.now()): number {
  if (!s) return 0;
  const start = ms(s.started_at);
  if (!Number.isFinite(start)) return 0;
  const end = s.ended_at ? ms(s.ended_at) : now;
  const breakNow = s.paused_at && !s.ended_at ? Math.max(0, now - ms(s.paused_at)) : 0;
  const total = (Number.isFinite(end) ? end : now) - start - Math.max(0, Number(s.paused_ms) || 0) - breakNow;
  return Math.max(0, total);
}

/** 0:05:09 style clock. Hours grow past 99 if they need to. */
export function formatClock(totalMs: number): string {
  const sec = Math.max(0, Math.floor(totalMs / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** "1 h 05 min" for short labels. */
export function formatShort(totalMs: number): string {
  const min = Math.max(0, Math.floor(totalMs / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")} min`;
}

export function isRunning(s: LiveSession | null | undefined): s is LiveSession {
  return !!s && !s.ended_at;
}

/** A session left open this long is treated as forgotten, not as being played. */
export const STALE_SESSION_MS = 12 * 60 * 60_000;

/**
 * Being played right now: open, not on a break, and not left open for half a day.
 * isRunning() still says whether the row is open (only one can be open per campaign).
 */
export function isLiveNow(s: LiveSession | null | undefined, now = Date.now()): s is LiveSession {
  return isRunning(s) && !s.paused_at && now - ms(s.started_at) < STALE_SESSION_MS;
}

export async function runningSession(campaignIds: string[]): Promise<{ session: LiveSession | null; error: "off" | "error" | null }> {
  if (!campaignIds.length) return { session: null, error: null };
  const { data, error } = await db
    .from("campaign_live_sessions")
    .select("*")
    .in("campaign_id", campaignIds)
    .is("ended_at", null)
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) return { session: null, error: isNotSetUp(error) ? "off" : "error" };
  return { session: (data?.[0] as LiveSession) ?? null, error: null };
}

export async function liveAction(campaignId: string, action: LiveAction, title?: string) {
  const { data, error } = await db.rpc("live_session_action", { _campaign_id: campaignId, _action: action, _title: title ?? null });
  if (error) return { session: null as LiveSession | null, error: isNotSetUp(error) ? "The live table isn't switched on yet. Ask for the database update." : friendlyError(error, "change the session") };
  return { session: data as LiveSession, error: null as string | null };
}

/** The running session of one of these campaigns, kept live. */
export function useLiveSession(campaignIds: string[]) {
  const [session, setSession] = useState<LiveSession | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "off" | "error">("loading");
  const key = campaignIds.join(",");
  const reload = useCallback(async () => {
    const ids = key ? key.split(",") : [];
    const r = await runningSession(ids);
    if (r.error) {
      setState(r.error);
      return;
    }
    setSession(r.session);
    setState("ready");
  }, [key]);

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (!ids.length) {
      setSession(null);
      setState("ready");
      return;
    }
    void reload();
    const chs = ids.slice(0, 5).map((id) =>
      supabase
        .channel(`live-session-${id}-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes" as any, { event: "*", schema: "public", table: "campaign_live_sessions", filter: `campaign_id=eq.${id}` }, () => void reload())
        .subscribe(),
    );
    // Live updates can drop on a phone in the background: look again now and then.
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, 30_000);
    const onFocus = () => void reload();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
      chs.forEach((ch) => void supabase.removeChannel(ch));
    };
  }, [key, reload]);

  return { session, setSession, state, reload };
}

/** A clock that ticks once a second while mounted. */
export function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(t);
  }, [stepMs]);
  return now;
}
