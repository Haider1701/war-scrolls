import { abilityMod } from "./types";

/** Skill/save modifier = ability mod + proficiency bonus when proficient. */
export const recalcSkillModifier = (score: number, proficient: boolean, prof: number) =>
  abilityMod(score) + (proficient ? prof : 0);

/** Spell save DC = 8 + prof + mod; spell attack = prof + mod. */
export const recalcSpellNumbers = (score: number, prof: number) => ({
  dc: 8 + prof + abilityMod(score),
  attack: prof + abilityMod(score),
});

/**
 * New skill/save modifier after a level up, keeping whatever the sheet had on
 * top of "ability mod + proficiency" (custom items, feats). A proficient row
 * that sits exactly one proficiency bonus above normal is treated as Expertise,
 * so it keeps double proficiency when the bonus goes up.
 */
export function levelUpSkillModifier(opts: {
  oldModifier: number;
  oldScore: number;
  newScore: number;
  proficient: boolean;
  oldProf: number;
  newProf: number;
}): number {
  const { oldModifier, oldScore, newScore, proficient, oldProf, newProf } = opts;
  const base = abilityMod(oldScore) + (proficient ? oldProf : 0);
  const extra = oldModifier - base;
  if (proficient && oldProf > 0 && extra === oldProf) return abilityMod(newScore) + 2 * newProf;
  return abilityMod(newScore) + (proficient ? newProf : 0) + extra;
}

/** Class level from a class string; a class written with no number counts as level 1. */
export function classLevelOrOne(className: string, level: number): number {
  if (!className) return 0;
  return level > 0 ? level : 1;
}

/** "Wizard 3" -> "Wizard 4"; "Wizard" -> "Wizard 2" (missing number = level 1). */
export function setClassLevel(s: string, newLevel: number): string {
  const m = s.match(/(\d+)\s*$/);
  if (!m) return `${s.trim()} ${newLevel}`.trim();
  return s.slice(0, m.index) + String(newLevel);
}
