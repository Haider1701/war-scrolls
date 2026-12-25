import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { hpTier } from "@/lib/party";
import { DicesIcon, HeartIcon, MenuIcon, ShieldIcon, TriangleAlertIcon } from "lucide-react";

const db = supabase as any;

type Row = {
  character_id: string;
  player_user_id: string;
  name: string;
  class_level: string;
  image_url: string | null;
  hp_current: number;
  hp_max: number;
  temp_hp: number;
  armor_class: number;
  status_conditions: string[] | null;
};

type Person = { user_id: string; display_name: string; character_name: string | null; is_dm: boolean };

const TIER_COLOR: Record<string, string> = { healthy: "#4caf6e", wounded: "#e0c040", bloodied: "#ff8a1e", critical: "#c43030", down: "#555" };

/** Only portraits an <img> can show safely. */
function safeImage(url: string | null | undefined) {
  const u = (url ?? "").trim();
  return /^https:\/\//i.test(u) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u) ? u : null;
}

/**
 * Who is at the table: each player's character with portrait, class and health.
 * Players see a health bar only (exact numbers stay with the DM unless the DM
 * turned them on), as party_view() decides.
 */
export function LiveParty({ campaignId, userId, isDm, online }: {
  campaignId: string;
  userId: string;
  isDm: boolean;
  /** Optional: user ids online now (from the chat lobby). */
  online?: Set<string>;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [exact, setExact] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [party, ppl, camp] = await Promise.all([
      isDm
        ? db.from("party_status").select("*").eq("campaign_id", campaignId).order("name")
        : db.rpc("party_view", { _campaign_id: campaignId }),
      db.rpc("campaign_chat_people", { _campaign_id: campaignId }),
      db.from("campaigns").select("show_party_hp").eq("id", campaignId).maybeSingle(),
    ]);
    if (!party.error) setRows((party.data ?? []) as Row[]);
    if (!ppl.error) setPeople((ppl.data ?? []) as Person[]);
    setExact(isDm || !!camp.data?.show_party_hp);
    setLoaded(true);
  }, [campaignId, isDm]);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void load();
    const soon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 300);
    };
    // Players get a ping with no HP in it; the DM watches the table itself.
    const ch = supabase
      .channel(`live-party-${campaignId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes" as any, isDm
        ? { event: "*", schema: "public", table: "party_status", filter: `campaign_id=eq.${campaignId}` }
        : { event: "*", schema: "public", table: "campaign_party_pings", filter: `campaign_id=eq.${campaignId}` }, soon)
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      window.clearInterval(poll);
      void supabase.removeChannel(ch);
    };
  }, [campaignId, isDm, load]);

  const playerName = (uid: string) => people.find((p) => p.user_id === uid)?.display_name ?? "Player";
  const dm = people.find((p) => p.is_dm);

  if (!loaded) return <div className="lt-empty">Gathering the party…</div>;

  return (
    <div className="space-y-2" aria-label="Party at the table">
      {dm && (
        <div className="lt-person">
          <div className="lt-avatar lt-avatar-dm" aria-hidden><DicesIcon aria-hidden="true" className="j-ico" /></div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{dm.display_name}</div>
            <div className="text-xs text-[var(--color-muted)]">Dungeon Master</div>
          </div>
          {online && <span className={`lt-dot ${online.has(dm.user_id) ? "is-on" : ""}`} aria-label={online.has(dm.user_id) ? "Online" : "Away"} />}
        </div>
      )}
      {!rows.length && (
        <div className="lt-empty">
          {isDm ? (
            <>
              <p className="not-italic font-semibold text-[var(--color-ink)]">No players at the table yet</p>
              <p className="mt-1">
                Share your campaign's join code from the DM dashboard. Players enter it under Campaigns in their
                journal's <MenuIcon aria-hidden="true" className="j-ico" /> menu, pick a character, then open the live table.
              </p>
            </>
          ) : (
            "No other players have joined with a character yet."
          )}
        </div>
      )}
      {rows.map((r) => {
        const img = safeImage(r.image_url);
        const pct = r.hp_max > 0 ? Math.max(0, Math.min(100, Math.round((r.hp_current / r.hp_max) * 100))) : 0;
        const tier = hpTier(r.hp_current, r.hp_max);
        const mine = r.player_user_id === userId;
        const conds = (r.status_conditions ?? []).filter(Boolean);
        return (
          <div key={r.character_id} className={`lt-person ${mine ? "is-me" : ""}`}>
            {img ? <img src={img} alt="" className="lt-avatar" /> : <div className="lt-avatar" aria-hidden>{(r.name || "?").slice(0, 1).toUpperCase()}</div>}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate font-semibold">{r.name || "Adventurer"}</span>
                {mine && <span className="lt-chip">You</span>}
              </div>
              <div className="text-xs text-[var(--color-muted)] truncate">
                {r.class_level || "Adventurer"} · {playerName(r.player_user_id)}
              </div>
              <div className="lt-hp" role="img" aria-label={exact || mine ? `Health ${r.hp_current} of ${r.hp_max}` : `Health ${tier}`}>
                <div className="lt-hp-fill" style={{ width: `${tier === "down" ? 0 : Math.max(4, pct)}%`, background: TIER_COLOR[tier] ?? "#4caf6e" }} />
              </div>
              <div className="flex flex-wrap gap-x-3 text-[11px] text-[var(--color-muted)] mt-0.5">
                {(exact || mine) ? <span><HeartIcon aria-hidden="true" className="j-ico" /> {r.hp_current}/{r.hp_max}{r.temp_hp ? ` +${r.temp_hp}` : ""}</span> : <span><HeartIcon aria-hidden="true" className="j-ico" /> {tier === "down" ? "Down" : tier[0].toUpperCase() + tier.slice(1)}</span>}
                {isDm && <span><ShieldIcon aria-hidden="true" className="j-ico" /> {r.armor_class}</span>}
                {conds.length > 0 && <span title={conds.join(", ")}><TriangleAlertIcon aria-hidden="true" className="j-ico" /> {conds.slice(0, 2).join(", ")}{conds.length > 2 ? ` +${conds.length - 2}` : ""}</span>}
              </div>
            </div>
            {online && <span className={`lt-dot ${online.has(r.player_user_id) ? "is-on" : ""}`} aria-label={online.has(r.player_user_id) ? "Online" : "Away"} />}
          </div>
        );
      })}
    </div>
  );
}
