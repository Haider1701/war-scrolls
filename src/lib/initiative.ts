/** Turn order as players see it: who is acting, who is next, and when it's me. */
export type TurnRow = {
  id: string;
  name: string;
  is_defeated: boolean;
  player_user_id: string | null;
  character_id: string | null;
};

export type TurnInfo<T extends TurnRow> = {
  current: T | null;
  next: T | null;
  myTurn: boolean;
  meNext: boolean;
  /** How many turns until mine (0 = now), or null if I'm not in this fight. */
  turnsUntilMine: number | null;
};

export function turnInfo<T extends TurnRow>(
  rows: T[],
  currentIndex: number,
  me: { userId: string; characterId?: string | null },
): TurnInfo<T> {
  const empty = { current: null, next: null, myTurn: false, meNext: false, turnsUntilMine: null };
  if (!rows.length) return empty;
  const idx = Math.min(Math.max(0, currentIndex), rows.length - 1);
  const current = rows[idx];
  const isMe = (r: T) =>
    r.player_user_id === me.userId || (!!me.characterId && r.character_id === me.characterId);
  let next: T | null = null;
  for (let step = 1; step < rows.length; step++) {
    const r = rows[(idx + step) % rows.length];
    if (!r.is_defeated) {
      next = r;
      break;
    }
  }
  let turnsUntilMine: number | null = null;
  let alive = 0;
  for (let step = 0; step < rows.length; step++) {
    const r = rows[(idx + step) % rows.length];
    if (step > 0 && r.is_defeated) continue;
    if (isMe(r) && !r.is_defeated) {
      turnsUntilMine = alive;
      break;
    }
    alive++;
  }
  const myTurn = isMe(current) && !current.is_defeated;
  return { current, next, myTurn, meNext: !myTurn && !!next && isMe(next), turnsUntilMine };
}
