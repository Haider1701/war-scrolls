import { useEffect, useState } from "react";
import { usePlayerCombat } from "@/components/combat/PlayerCombatTab";
import { turnInfo } from "@/lib/initiative";
import {
  addMove,
  loadTurn,
  moveBudget,
  newTurn,
  saveTurn,
  syncTurn,
  toggleDash,
  toggleUse,
  type TurnPart,
  type TurnUse,
} from "@/lib/actionEconomy";
import { FootprintsIcon, RotateCwIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

const PARTS: { id: TurnPart; label: string; icon: string; hint: string }[] = [
  {
    id: "action",
    label: "Action",
    icon: "⚔️",
    hint: "Attack, cast a spell, Dash, Dodge, Help, Hide…",
  },
  {
    id: "bonus",
    label: "Bonus action",
    icon: "✨",
    hint: "Only if a feature or spell gives you one.",
  },
  {
    id: "reaction",
    label: "Reaction",
    icon: "🛡️",
    hint: "Opportunity attack, Shield… comes back at the start of your turn.",
  },
];

/**
 * This turn at a glance: action, bonus action, reaction and movement.
 * Clears itself when a fight's turn comes back to you, or by hand with "New turn".
 */
export function ActionEconomyCard({
  characterId,
  userId,
  speed,
  readOnly,
}: {
  characterId: string;
  userId: string;
  speed: number;
  readOnly: boolean;
}) {
  const [use, setUse] = useState<TurnUse>(() => loadTurn(characterId));
  const { session, combatants } = usePlayerCombat(userId, characterId);
  const info = session
    ? turnInfo(combatants, session.current_turn_index, { userId, characterId })
    : null;
  const myTurnKey =
    session && info?.myTurn && info.current
      ? `${session.id}:${session.round_number}:${info.current.id}`
      : null;

  useEffect(() => {
    setUse(loadTurn(characterId));
  }, [characterId]);
  useEffect(() => {
    setUse((u) => {
      const next = syncTurn(u, myTurnKey);
      if (next !== u) saveTurn(characterId, next);
      return next;
    });
  }, [myTurnKey, characterId]);

  function update(next: TurnUse) {
    if (readOnly) return;
    setUse(next);
    saveTurn(characterId, next);
  }

  const budget = moveBudget(speed, use.dashed);
  const left = Math.max(0, budget - use.moved);

  return (
    <section className="j-card space-y-2" aria-label="This turn">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
          This turn {info?.myTurn ? <span className="j-glow-text">· your turn now</span> : null}
        </div>
        <button
          type="button"
          className="j-btn-ghost !py-1 text-xs"
          disabled={readOnly}
          onClick={() => update(newTurn(myTurnKey))}
        >
          <RotateCwIcon aria-hidden="true" className="j-ico" /> New turn
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {PARTS.map((p) => {
          const used = use[p.id];
          return (
            <button
              key={p.id}
              type="button"
              disabled={readOnly}
              aria-pressed={used}
              title={p.hint}
              onClick={() => update(toggleUse(use, p.id))}
              className={`j-tap rounded border text-sm px-1 ${used ? "border-[var(--color-muted)] opacity-50 line-through" : "border-[var(--color-ember)] bg-[rgba(255,106,0,0.18)] j-glow-text"}`}
            >
              <span aria-hidden><Glyph g={p.icon} /></span> <GlyphLabel text={p.label} />
              <span className="sr-only">{used ? ", used" : ", ready"}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm">
          <FootprintsIcon aria-hidden="true" className="j-ico" /> Movement: <b>{left}</b> of {budget} ft left
        </span>
        <div className="flex-1" />
        {[5, 10, 30].map((f) => (
          <button
            key={f}
            type="button"
            className="j-tap j-btn-ghost !px-2 text-xs"
            disabled={readOnly || left <= 0}
            onClick={() => update(addMove(use, f, speed))}
            aria-label={`Move ${f} feet`}
          >
            +{f}
          </button>
        ))}
        <button
          type="button"
          className="j-tap j-btn-ghost !px-2 text-xs"
          disabled={readOnly || use.moved <= 0}
          onClick={() => update(addMove(use, -5, speed))}
          aria-label="Undo 5 feet"
        >
          −5
        </button>
        <button
          type="button"
          aria-pressed={use.dashed}
          className={`j-tap !px-2 text-xs rounded border ${use.dashed ? "border-[var(--color-ember)] j-glow-text" : "border-[rgba(255,106,0,0.25)]"}`}
          disabled={readOnly || (use.action && !use.dashed)}
          onClick={() => update(toggleDash(use, speed))}
          title="Dash uses your action and doubles your movement"
        >
          <FootprintsIcon aria-hidden="true" className="j-ico" /> Dash
        </button>
      </div>
      <div className="h-2 bg-black/60 rounded overflow-hidden" aria-hidden>
        <div
          className="h-full bg-[var(--color-ember)] transition-all"
          style={{ width: `${budget ? (left / budget) * 100 : 0}%` }}
        />
      </div>
    </section>
  );
}
