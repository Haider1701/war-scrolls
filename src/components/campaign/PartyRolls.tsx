import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { useToast } from "@/components/Toast";
import { useDiceRoller, useRollMode, useShareRollsTo } from "@/components/DiceRoller";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { rollSummary, rollTitle, rollToast, type SharedRoll } from "@/lib/sharedRolls";
import { RollShareToggle } from "./RollShareToggle";
import { BellIcon, BellOffIcon, DicesIcon } from "lucide-react";

const db = supabase as any;
const TOAST_KEY = "ember:roll-toasts";
const FEED_SIZE = 60;

function readToastsOn() {
  try { return window.localStorage.getItem(TOAST_KEY) !== "off"; } catch { return true; }
}

/** Every new roll in these campaigns, delivered as it happens (RLS decides who sees what). */
function useRollStream(campaignIds: string[], onRoll: (r: SharedRoll) => void, onRemoved?: () => void) {
  const onRollRef = useRef(onRoll);
  onRollRef.current = onRoll;
  const onRemovedRef = useRef(onRemoved);
  onRemovedRef.current = onRemoved;
  const key = campaignIds.join(",");
  useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    let channel = supabase.channel(`rolls-${crypto.randomUUID()}`);
    for (const id of ids) {
      channel = channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "campaign_rolls", filter: `campaign_id=eq.${id}` },
        (payload: any) => { const row = payload.new as SharedRoll; if (row?.id && ids.includes(row.campaign_id)) onRollRef.current(row); });
    }
    if (onRemovedRef.current) {
      channel = channel.on("postgres_changes", { event: "DELETE", schema: "public", table: "campaign_rolls" }, () => onRemovedRef.current?.());
    }
    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [key]);
}

/** Pops up a short note when someone else in the campaign rolls. */
export function RollToastWatcher({ campaignIds, userId, paused = false }: { campaignIds: string[]; userId: string; paused?: boolean }) {
  const toast = useToast();
  useRollStream(campaignIds, (r) => {
    if (paused || r.roller_user_id === userId || !readToastsOn()) return;
    toast(rollToast(r));
  });
  return null;
}

function timeOf(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  // Rolls from another day also say which day.
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

/**
 * The party's dice rolls for one campaign, newest first, updating live.
 * Players see party rolls and their own; the DM sees every roll and can clear the log.
 */
export function PartyRollsFeed({ campaignId, userId, isDm }: { campaignId: string; userId: string; isDm: boolean }) {
  const [rows, setRows] = useState<SharedRoll[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [toastsOn, setToastsOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => { setToastsOn(readToastsOn()); }, []);

  const load = useCallback(async () => {
    const { data, error: e } = await db.from("campaign_rolls").select("*").eq("campaign_id", campaignId)
      .order("created_at", { ascending: false }).limit(FEED_SIZE);
    setLoaded(true);
    if (e) { setError(isNotSetUp(e) ? `Shared dice rolls: ${NOT_SET_UP}` : e.message); return; }
    setError("");
    setRows((data ?? []) as SharedRoll[]);
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);

  const reloadTimer = useRef<number | null>(null);
  useRollStream([campaignId], (r) => setRows((cur) => (cur.some((x) => x.id === r.id) ? cur : [r, ...cur].slice(0, FEED_SIZE))), () => {
    if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => void load(), 400);
  });
  useEffect(() => () => { if (reloadTimer.current) window.clearTimeout(reloadTimer.current); }, []);

  function toggleToasts() {
    const next = !toastsOn;
    setToastsOn(next);
    try { window.localStorage.setItem(TOAST_KEY, next ? "on" : "off"); } catch { /* private mode */ }
  }

  async function clearLog() {
    if (!window.confirm("Clear every roll in this campaign's log? This can't be undone.")) return;
    setBusy(true);
    const { error: e } = await db.from("campaign_rolls").delete().eq("campaign_id", campaignId);
    setBusy(false);
    if (e) { toast(e.message); return; }
    setRows([]);
    toast("Roll log cleared.");
  }

  return (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="j-h text-xl"><DicesIcon aria-hidden="true" className="j-ico" /> Party Rolls</h3>
          <p className="text-xs text-[var(--color-muted)]">
            {isDm ? "Every roll your players share, as it happens. DM-only rolls are marked." : "Rolls from your party, as they happen. Tap a skill, save or attack on your sheet to roll."}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="j-btn j-btn-ghost !py-1 text-xs" onClick={toggleToasts} aria-pressed={toastsOn}>
            {toastsOn ? <><BellIcon aria-hidden="true" className="j-ico" /> Pop-ups on</> : <><BellOffIcon aria-hidden="true" className="j-ico" /> Pop-ups off</>}
          </button>
          {isDm && <button type="button" className="j-btn j-btn-ghost !py-1 text-xs" disabled={busy || rows.length === 0} onClick={clearLog}>Clear log</button>}
        </div>
      </div>
      {!isDm && <RollShareToggle compact />}
      {isDm && <DmQuickRoll campaignId={campaignId} />}
      {error ? <div className="j-card text-sm text-[var(--color-muted)]">{error}</div>
        : !loaded ? <div className="j-card text-[var(--color-muted)] italic text-center py-6">Gathering the dice…</div>
        : rows.length === 0 ? <div className="j-card text-[var(--color-muted)] italic text-center py-6">No rolls yet this session.</div>
        : (
          <ul className="j-card divide-y divide-[rgba(255,106,0,0.15)]" aria-live="polite">
            {rows.map((r) => (
              <li key={r.id} className="py-2 text-sm flex items-baseline gap-3">
                <span className="text-[var(--color-muted)] tabular-nums text-xs w-16 shrink-0">{timeOf(r.created_at)}</span>
                <span className="flex-1 min-w-0">
                  <span className="text-[var(--color-flame)]">{r.roller_user_id === userId ? "You" : r.roller_name}</span>
                  <span className="text-[var(--color-muted)]"> · {rollTitle(r)}</span>
                  {r.visibility === "dm" && <span className="ml-2 text-[10px] uppercase tracking-widest text-[var(--color-muted)]">DM only</span>}
                  <span className="block text-xs text-[var(--color-muted)] truncate">{rollSummary(r)}{r.damage_breakdown ? ` (${r.damage_breakdown})` : ""}</span>
                </span>
                <span className={`j-h text-2xl tabular-nums ${r.crit === "hit" ? "j-glow-text" : r.crit === "miss" ? "text-[var(--color-blood)]" : ""}`}>
                  {r.total}
                </span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

/** A d20 and a formula box for the DM; the DM picks whether players see the roll. */
function DmQuickRoll({ campaignId }: { campaignId: string }) {
  useShareRollsTo({ campaignId, characterId: null });
  const roll = useDiceRoller();
  const { mode, setMode } = useRollMode();
  const [formula, setFormula] = useState("1d20");
  return (
    <div className="j-card !py-2 space-y-2">
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <button type="button" className="j-btn !py-1" onClick={() => void roll({ kind: "die", label: "d20", sides: 20 })}>Roll d20</button>
        <input className="j-input !w-36 !py-1" value={formula} onChange={(e) => setFormula(e.target.value)} aria-label="Dice formula"
          onKeyDown={(e) => { if (e.key === "Enter") void roll({ kind: "formula", label: formula.trim(), formula: formula.trim() }); }} />
        <button type="button" className="j-btn j-btn-ghost !py-1" onClick={() => void roll({ kind: "formula", label: formula.trim(), formula: formula.trim() })}>Roll</button>
        {(["normal", "adv", "dis"] as const).map((m) => (
          <button key={m} type="button" className={`j-btn !py-1 !px-2 ${mode === m ? "" : "j-btn-ghost"}`} onClick={() => setMode(m)}>
            {m === "normal" ? "Normal" : m === "adv" ? "Adv" : "Dis"}
          </button>
        ))}
      </div>
      <RollShareToggle compact />
    </div>
  );
}
