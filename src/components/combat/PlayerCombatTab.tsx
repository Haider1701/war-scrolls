import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type { CombatSession } from "@/lib/combatTypes";
import { turnInfo } from "@/lib/initiative";
import { BellIcon, FlameIcon, SwordsIcon } from "lucide-react";

const db = supabase as any;

/** What a player is allowed to see about a combatant (see player_combat_view in the database). */
type PlayerCombatant = {
  id: string;
  name: string;
  combatant_type: string;
  character_id: string | null;
  player_user_id: string | null;
  initiative_roll: number;
  is_defeated: boolean;
  turn_order: number;
  status_conditions: string[];
  hp_current: number | null;
  hp_max: number | null;
  hp_temp: number | null;
  ac: number | null;
  health: "Healthy" | "Bloodied" | "Down" | null;
};

function healthOf(hp: number, max: number, defeated: boolean): PlayerCombatant["health"] {
  if (defeated || hp <= 0) return "Down";
  if (max > 0 && hp * 2 <= max) return "Bloodied";
  return "Healthy";
}

/** The active fight in this character's campaigns, kept live. Shared by the Combat tab and the turn banner. */
export function usePlayerCombat(userId: string, characterId: string) {
  const [session, setSession] = useState<CombatSession | null>(null);
  const [combatants, setCombatants] = useState<PlayerCombatant[]>([]);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data: memberships } = await db.from("campaign_members").select("campaign_id").eq("player_user_id", userId).eq("character_id", characterId);
    const ids = (memberships ?? []).map((m: any) => m.campaign_id);
    if (!ids.length) { setSession(null); setCombatants([]); return; }
    const { data: sessions } = await db.from("combat_sessions").select("*").in("campaign_id", ids).eq("is_active", true).order("created_at", { ascending: false }).limit(1);
    const active = (sessions?.[0] as CombatSession) ?? null;
    setSession(active); setCampaignId(active?.campaign_id ?? null);
    if (!active) { setCombatants([]); return; }
    // The database hides monster HP, AC and DM notes from players.
    const view = await db.rpc("player_combat_view", { _session_id: active.id });
    if (!view.error) { setError(""); setCombatants((view.data ?? []) as PlayerCombatant[]); return; }
    if (view.error.code !== "PGRST202") { setError("Couldn't load the fight. It will retry on the next change."); return; }
    // Database not updated yet: read rows directly, but only show monsters' health bands.
    const { data } = await db.from("combat_combatants").select("id,name,combatant_type,character_id,player_user_id,initiative_roll,is_defeated,turn_order,status_conditions,hp_current,hp_max,hp_temp,ac").eq("combat_session_id", active.id).order("turn_order");
    setCombatants(((data ?? []) as any[]).map((c) => {
      const show = c.combatant_type === "player" || (active as any).show_monster_hp;
      return { ...c, health: healthOf(c.hp_current, c.hp_max, c.is_defeated), hp_current: show ? c.hp_current : null, hp_max: show ? c.hp_max : null, hp_temp: show ? c.hp_temp : null, ac: show ? c.ac : null };
    }));
  }, [userId, characterId]);

  // Many changes can arrive together (a new turn touches every row), so reload at most every 300 ms.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleLoad = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void load(); }, 300);
  }, [load]);

  useEffect(() => { void load(); }, [load]);
  // Listen even before a fight exists, so a new fight shows up at once.
  // The database only sends rows this player is allowed to read.
  useEffect(() => {
    const ch = supabase.channel(`combat-player-${campaignId ?? "none"}-${crypto.randomUUID()}`)
      .on("postgres_changes", campaignId
        ? { event: "*", schema: "public", table: "combat_sessions", filter: `campaign_id=eq.${campaignId}` }
        : { event: "*", schema: "public", table: "combat_sessions" }, scheduleLoad)
      .subscribe();
    return () => { supabase.removeChannel(ch); if (timer.current) clearTimeout(timer.current); };
  }, [campaignId, scheduleLoad]);

  return { session, combatants, error };
}

export function PlayerCombatTab({ userId, characterId }: { userId: string; characterId: string }) {
  const { session, combatants, error } = usePlayerCombat(userId, characterId);
  if (!session) return <div className="py-12 text-center italic text-[var(--color-muted)]">No active combat. When your DM starts a fight, it shows up here.</div>;
  const { current, next, myTurn, meNext, turnsUntilMine } = turnInfo(combatants, session.current_turn_index, { userId, characterId });
  return <div className="space-y-3 j-fade">
    <div className="flex items-end"><div><div className="text-[10px] uppercase text-[var(--color-muted)]">Active combat</div><h2 className="j-h text-xl">{session.name}</h2></div><div className="flex-1"/><span className="j-card !py-1 !px-3">Round {session.round_number}</span></div>
    {current && <div className={`rounded-lg px-4 py-2 text-center ${myTurn ? "j-turn-banner" : "j-card"}`}>{myTurn ? <><SwordsIcon aria-hidden="true" className="j-ico" /> Your turn</> : <><b>{current.name}</b> is acting</>}</div>}
    {next && !myTurn && <div className="text-center text-xs text-[var(--color-muted)]">{meNext ? <span className="j-glow-text"><BellIcon aria-hidden="true" className="j-ico" /> You're up next. Get ready!</span> : <>Next: <b>{next.name}</b>{turnsUntilMine !== null && turnsUntilMine > 1 ? ` · your turn in ${turnsUntilMine} turns` : ""}</>}</div>}
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    <div className="space-y-2">{combatants.map((c, index) => <div key={c.id} className={`j-combat-row ${current?.id === c.id ? "is-current" : ""} ${c.is_defeated ? "is-defeated" : ""}`}>
      <span className="w-8 text-center j-glow-text text-lg">{c.initiative_roll || "—"}</span>
      <span className="flex-1 min-w-0"><span className="j-combat-name block truncate">{index + 1}. {c.name}</span>
        <span className="text-[10px] text-[var(--color-muted)]">{c.hp_max !== null ? <>AC {c.ac} · HP {c.hp_current}/{c.hp_max}{c.hp_temp ? ` +${c.hp_temp}` : ""}</> : <span className={c.health === "Bloodied" ? "text-[var(--color-blood)]" : ""}>{c.health ?? "Unknown"}</span>}</span>
        {c.status_conditions.length > 0 && <span className="flex flex-wrap gap-1 mt-1">{c.status_conditions.map((x) => <span className="j-cond-pill" key={x}>{x}</span>)}</span>}
      </span>{current?.id === c.id && <span className="text-lg"><FlameIcon aria-hidden="true" className="j-ico" /></span>}</div>)}</div>
  </div>;
}
