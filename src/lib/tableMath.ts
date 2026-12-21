// Pure rules helpers for Table Mode. No React, no database, so they are easy to test.

export type HpState = { hp: number; temp: number; max: number };

export type DamageResult = HpState & {
  /** Damage that went past 0 HP. */
  overflow: number;
  /** Damage left after hitting 0 HP was at least the HP maximum (5e: instant death). */
  instantDeath: boolean;
  /** HP went from above 0 to 0 with this hit. */
  droppedToZero: boolean;
};

const clampInt = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** Temporary HP soaks damage first, then real HP. HP never goes below 0. */
export function applyDamage(state: HpState, amount: number): DamageResult {
  const dmg = clampInt(amount);
  const temp = clampInt(state.temp);
  const hp = clampInt(state.hp);
  const max = clampInt(state.max);
  const fromTemp = Math.min(temp, dmg);
  const rest = dmg - fromTemp;
  const newHp = Math.max(0, hp - rest);
  const overflow = Math.max(0, rest - hp);
  return {
    hp: newHp,
    temp: temp - fromTemp,
    max,
    overflow,
    instantDeath: hp > 0 && max > 0 && overflow >= max,
    droppedToZero: hp > 0 && newHp === 0,
  };
}

/** Healing can't go past the maximum and never touches temporary HP. */
export function applyHealing(state: HpState, amount: number): HpState {
  const heal = clampInt(amount);
  const max = clampInt(state.max);
  const hp = Math.min(max > 0 ? max : Number.MAX_SAFE_INTEGER, clampInt(state.hp) + heal);
  return { hp, temp: clampInt(state.temp), max };
}

/** Temporary HP doesn't stack: you keep whichever is higher. */
export function applyTempHp(current: number, gained: number): number {
  return Math.max(clampInt(current), clampInt(gained));
}

/** Constitution save to keep concentration: DC 10 or half the damage, whichever is higher (max 30). */
export function concentrationDC(damage: number): number {
  return Math.min(30, Math.max(10, Math.floor(clampInt(damage) / 2)));
}

export type DeathSaves = { successes: number; failures: number };
export type DeathSaveOutcome = "stable" | "dead" | "revived" | null;

/** One death saving throw from a d20 roll. Natural 20 = back up with 1 HP; natural 1 = two failures. */
export function rollDeathSave(
  saves: DeathSaves,
  d20: number,
): DeathSaves & { outcome: DeathSaveOutcome } {
  let { successes, failures } = saves;
  if (d20 >= 20) return { successes: 0, failures: 0, outcome: "revived" };
  if (d20 <= 1) failures += 2;
  else if (d20 >= 10) successes += 1;
  else failures += 1;
  successes = Math.min(3, successes);
  failures = Math.min(3, failures);
  const outcome: DeathSaveOutcome = failures >= 3 ? "dead" : successes >= 3 ? "stable" : null;
  return { successes, failures, outcome };
}

/** Taking damage while at 0 HP adds a failure (two on a critical hit). */
export function damageAtZero(
  saves: DeathSaves,
  crit = false,
): DeathSaves & { outcome: DeathSaveOutcome } {
  const failures = Math.min(3, saves.failures + (crit ? 2 : 1));
  return { successes: saves.successes, failures, outcome: failures >= 3 ? "dead" : null };
}

/** Spell slot pips: tapping a used pip frees it, tapping a free pip uses it. */
export function toggleSlot(used: number, max: number, pipIndex: number): number {
  const m = clampInt(max);
  const u = Math.min(m, clampInt(used));
  return pipIndex < u ? pipIndex : Math.min(m, pipIndex + 1);
}
