/**
 * What a character has used this turn: action, bonus action, reaction and
 * movement. Kept on the device, per character, and cleared when a new turn starts.
 */
export type TurnUse = {
  action: boolean;
  bonus: boolean;
  reaction: boolean;
  /** Feet moved this turn. */
  moved: number;
  /** Dashed this turn: movement doubles. */
  dashed: boolean;
  /** The combat turn this belongs to (session:round:combatant), when known. */
  turnKey: string | null;
};

export const FRESH_TURN: TurnUse = {
  action: false,
  bonus: false,
  reaction: false,
  moved: 0,
  dashed: false,
  turnKey: null,
};

export type TurnPart = "action" | "bonus" | "reaction";

export function toggleUse(use: TurnUse, part: TurnPart): TurnUse {
  return { ...use, [part]: !use[part] };
}

/** Movement allowed this turn, in feet. */
export function moveBudget(speed: number, dashed: boolean): number {
  const s = Math.max(0, Math.floor(Number.isFinite(speed) ? speed : 0));
  return dashed ? s * 2 : s;
}

/** Move by `feet` (negative to undo). Stays between 0 and the budget. */
export function addMove(use: TurnUse, feet: number, speed: number): TurnUse {
  const budget = moveBudget(speed, use.dashed);
  const next = Math.max(0, Math.min(budget, use.moved + Math.round(feet || 0)));
  return { ...use, moved: next };
}

/** Dashing uses the action and doubles movement. Undoing it gives both back. */
export function toggleDash(use: TurnUse, speed: number): TurnUse {
  if (use.dashed) {
    const back = { ...use, dashed: false, action: false };
    return { ...back, moved: Math.min(back.moved, moveBudget(speed, false)) };
  }
  return { ...use, dashed: true, action: true };
}

/** A new turn: everything comes back, reaction included. */
export function newTurn(turnKey: string | null = null): TurnUse {
  return { ...FRESH_TURN, turnKey };
}

/** When the fight moves to a new turn of mine, start fresh; otherwise keep what's there. */
export function syncTurn(use: TurnUse, myTurnKey: string | null): TurnUse {
  if (!myTurnKey || use.turnKey === myTurnKey) return use;
  return newTurn(myTurnKey);
}

export function sanitizeTurn(raw: unknown): TurnUse {
  if (!raw || typeof raw !== "object") return { ...FRESH_TURN };
  const r = raw as Record<string, unknown>;
  const moved = Number(r.moved);
  return {
    action: r.action === true,
    bonus: r.bonus === true,
    reaction: r.reaction === true,
    moved: Number.isFinite(moved) && moved > 0 ? Math.min(10000, Math.round(moved)) : 0,
    dashed: r.dashed === true,
    turnKey: typeof r.turnKey === "string" ? r.turnKey.slice(0, 200) : null,
  };
}

const key = (characterId: string) => `ember:turn:${characterId}`;

export function loadTurn(characterId: string): TurnUse {
  try {
    return sanitizeTurn(JSON.parse(localStorage.getItem(key(characterId)) ?? "null"));
  } catch {
    return { ...FRESH_TURN };
  }
}

export function saveTurn(characterId: string, use: TurnUse): void {
  try {
    localStorage.setItem(key(characterId), JSON.stringify(use));
  } catch {
    /* storage full or blocked */
  }
}
