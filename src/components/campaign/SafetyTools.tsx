import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { isMissingTable } from "./WhisperThread";
import { BanIcon, CloudFogIcon, OctagonXIcon, PauseIcon, ThumbsUpIcon, XIcon } from "lucide-react";

const db = supabase as any;

type Signal = { id: string; kind: "x" | "pause" | "ok"; created_at: string };
type Line = { id: string; kind: "line" | "veil"; topic: string };

const RECENT_MS = 10 * 60 * 1000;

const SIGNAL_TEXT: Record<Signal["kind"], string> = {
  x: "Someone tapped the X-card. Move the story away from what just happened, no questions asked.",
  pause: "Someone asked for a short pause.",
  ok: "Someone says all is well. Carry on.",
};

/** The newest signal from the last 10 minutes, kept live. */
function useSafetySignals(campaignId: string) {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    const since = new Date(Date.now() - RECENT_MS).toISOString();
    const { data, error } = await db
      .from("campaign_safety_signals")
      .select("*")
      .eq("campaign_id", campaignId)
      .gte("created_at", since)
      .order("created_at", { ascending: false });
    if (error) {
      if (isMissingTable(error)) setMissing(true);
      return;
    }
    setSignals(data ?? []);
  }, [campaignId]);
  useEffect(() => {
    void load();
    const ch = db
      .channel(`safety-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_safety_signals",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    const t = window.setInterval(() => void load(), 60_000);
    return () => {
      db.removeChannel(ch);
      window.clearInterval(t);
    };
  }, [campaignId, load]);
  return { signals, missing, reload: load };
}

/** A red banner when someone sent a signal in the last 10 minutes. The DM can clear it. */
export function SafetyAlert({ campaignId, isDm }: { campaignId: string; isDm: boolean }) {
  const { signals, missing, reload } = useSafetySignals(campaignId);
  const latest = signals[0];
  if (missing || !latest) return null;
  async function clear() {
    await db.from("campaign_safety_signals").delete().eq("campaign_id", campaignId);
    await reload();
  }
  const tone = latest.kind === "ok" ? "border-[#4caf6e]" : "border-[var(--color-blood)]";
  return (
    <div role="alert" className={`j-card border-2 ${tone} flex items-center gap-2`}>
      <span className="text-2xl" aria-hidden="true">
        {latest.kind === "x" ? <OctagonXIcon aria-hidden="true" className="j-ico" /> : latest.kind === "pause" ? <PauseIcon aria-hidden="true" className="j-ico" /> : <ThumbsUpIcon aria-hidden="true" className="j-ico" />}
      </span>
      <p className="flex-1 text-sm">
        {SIGNAL_TEXT[latest.kind]}{" "}
        <span className="text-[var(--color-muted)] text-xs">
          {new Date(latest.created_at).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}
        </span>
      </p>
      {isDm && (
        <button
          type="button"
          className="j-btn-ghost min-h-[44px] px-3 text-sm"
          onClick={() => void clear()}
        >
          Clear
        </button>
      )}
    </div>
  );
}

/** Anonymous buttons anyone at the table can press. */
export function SafetyButtons({ campaignId, compact }: { campaignId: string; compact?: boolean }) {
  const [sent, setSent] = useState<string | null>(null);
  async function send(kind: Signal["kind"]) {
    const { error } = await db.rpc("send_safety_signal", { _campaign_id: campaignId, _kind: kind });
    setSent(error ? "That didn't send. Try again." : "Sent. Nobody sees who sent it.");
    window.setTimeout(() => setSent(null), 4000);
  }
  return (
    <div className="space-y-1">
      <div className={`flex gap-2 ${compact ? "" : "flex-wrap"}`}>
        <button
          type="button"
          className="j-btn min-h-[44px] flex-1"
          style={{ borderColor: "var(--color-blood)" }}
          onClick={() => void send("x")}
        >
          <OctagonXIcon aria-hidden="true" className="j-ico" /> X-card
        </button>
        <button
          type="button"
          className="j-btn-ghost min-h-[44px] flex-1"
          onClick={() => void send("pause")}
        >
          <PauseIcon aria-hidden="true" className="j-ico" /> Pause
        </button>
        {!compact && (
          <button
            type="button"
            className="j-btn-ghost min-h-[44px] flex-1"
            onClick={() => void send("ok")}
          >
            <ThumbsUpIcon aria-hidden="true" className="j-ico" /> All good
          </button>
        )}
      </div>
      {sent && (
        <p role="status" className="text-xs text-[var(--color-muted)]">
          {sent}
        </p>
      )}
    </div>
  );
}

/** Safety tools for the Campaign Hub: the buttons, live alert, and lines & veils. */
export function SafetyTools({ campaignId, isDm }: { campaignId: string; isDm: boolean }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState({ kind: "line" as Line["kind"], topic: "" });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("campaign_safety_lines")
      .select("id,kind,topic")
      .eq("campaign_id", campaignId)
      .order("topic");
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    setLines(data ?? []);
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`safety-lines-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_safety_lines",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      db.removeChannel(ch);
    };
  }, [campaignId, load]);

  if (missing)
    return (
      <p className="j-card text-sm italic text-[var(--color-muted)]">
        Safety tools appear once the database update is applied.
      </p>
    );

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.topic.trim()) return;
    setError(null);
    const { error: err } = await db.rpc("add_safety_line", {
      _campaign_id: campaignId,
      _kind: form.kind,
      _topic: form.topic.trim().slice(0, 120),
    });
    if (err) {
      setError(
        /100 topics/.test(err.message ?? "")
          ? "This list is full (100 topics)."
          : "That didn't save. Try again.",
      );
      return;
    }
    setForm({ ...form, topic: "" });
    await load();
  }

  async function remove(l: Line) {
    await db.from("campaign_safety_lines").delete().eq("id", l.id);
    await load();
  }

  const list = (kind: Line["kind"]) => lines.filter((l) => l.kind === kind);

  return (
    <div className="space-y-4">
      <SafetyAlert campaignId={campaignId} isDm={isDm} />
      <section className="j-card space-y-2" aria-label="Safety buttons">
        <h3 className="j-h text-xl"><OctagonXIcon aria-hidden="true" className="j-ico" /> Safety tools</h3>
        <p className="text-xs text-[var(--color-muted)]">
          Anyone can press these at any time. Nobody, not even the DM, sees who pressed them.
        </p>
        <SafetyButtons campaignId={campaignId} />
      </section>
      <section className="j-card space-y-3" aria-label="Lines and veils">
        <h3 className="j-h text-xl">Lines & veils</h3>
        <p className="text-xs text-[var(--color-muted)]">
          <b>Lines</b> never come up in the game. <b>Veils</b> can happen, but off screen. Added
          without names.
        </p>
        {(["line", "veil"] as const).map((k) => (
          <div key={k}>
            <h4 className="text-sm font-semibold">{k === "line" ? <><BanIcon aria-hidden="true" className="j-ico" /> Lines</> : <><CloudFogIcon aria-hidden="true" className="j-ico" /> Veils</>}</h4>
            {list(k).length === 0 && (
              <p className="text-xs italic text-[var(--color-muted)]">None yet.</p>
            )}
            <ul className="flex flex-wrap gap-2 mt-1">
              {list(k).map((l) => (
                <li key={l.id} className="j-cond-pill flex items-center gap-1">
                  {l.topic}
                  {isDm && (
                    <button
                      type="button"
                      className="ml-1 opacity-70 min-w-[24px]"
                      aria-label={`Remove ${l.topic}`}
                      onClick={() => void remove(l)}
                    >
                      <XIcon aria-hidden="true" className="j-ico" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <form className="flex flex-wrap gap-2" onSubmit={add}>
          <select
            className="j-input min-h-[44px]"
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value as Line["kind"] })}
            aria-label="Line or veil"
          >
            <option value="line">Line</option>
            <option value="veil">Veil</option>
          </select>
          <input aria-label="Topic (e.g. spiders, harm to children)"
            className="j-input flex-1 min-h-[44px]"
            maxLength={120}
            placeholder="Topic (e.g. spiders, harm to children)"
            value={form.topic}
            onChange={(e) => setForm({ ...form, topic: e.target.value })}
          />
          <button type="submit" className="j-btn min-h-[44px]" disabled={!form.topic.trim()}>
            Add
          </button>
        </form>
        {error && (
          <p role="alert" className="text-sm text-[var(--color-blood)]">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
