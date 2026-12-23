import { useEffect, useRef } from "react";
import { usePlayerCombat } from "./PlayerCombatTab";
import { turnInfo } from "@/lib/initiative";
import { BellIcon, ShieldIcon, SwordsIcon } from "lucide-react";

/**
 * Live initiative for players: a slim bar on every journal page during a fight,
 * showing who is acting and warning when you're next. Buzzes the phone on your turn.
 */
export function PlayerTurnBanner({ userId, characterId, onOpen }: { userId: string; characterId: string; onOpen: () => void }) {
  const { session, combatants } = usePlayerCombat(userId, characterId);
  const info = session ? turnInfo(combatants, session.current_turn_index, { userId, characterId }) : null;
  const lastBuzz = useRef<string>("");
  const turnKey = session && info?.current ? `${session.id}:${session.round_number}:${info.current.id}` : "";

  useEffect(() => {
    if (!info?.myTurn || !turnKey || lastBuzz.current === turnKey) return;
    lastBuzz.current = turnKey;
    try { if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([120, 60, 120]); } catch { /* not supported */ }
  }, [info?.myTurn, turnKey]);

  if (!session || !info?.current) return null;
  const { current, next, myTurn, meNext } = info;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full text-left rounded-lg px-3 py-2 text-sm flex items-center gap-2 ${myTurn ? "j-turn-banner" : "j-card !py-2"}`}
      aria-live="polite"
      aria-label={myTurn ? "It's your turn in combat. Open the fight." : `Combat: ${current.name} is acting. Open the fight.`}
    >
      <span aria-hidden>{myTurn ? <SwordsIcon aria-hidden="true" className="j-ico" /> : meNext ? <BellIcon aria-hidden="true" className="j-ico" /> : <ShieldIcon aria-hidden="true" className="j-ico" />}</span>
      <span className="flex-1 min-w-0 truncate">
        {myTurn ? <b>Your turn!</b> : <><b>{current.name}</b> is acting</>}
        {!myTurn && next && <span className="text-[var(--color-muted)]"> · {meNext ? <span className="j-glow-text">you're next</span> : <>next: {next.name}</>}</span>}
      </span>
      <span className="text-[10px] uppercase text-[var(--color-muted)] shrink-0">Round {session.round_number}</span>
    </button>
  );
}
