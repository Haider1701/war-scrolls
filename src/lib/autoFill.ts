// "Fill it in for me": turn a class, race and background into a ready sheet —
// scores, saving throws, skills, HP, AC, gear, attacks and starting spells.
// Pure functions; the wizard saves the result through the backup restore path.

import { buildBackup, type Backup } from "./characterBackup";
import { computeAverageHP } from "./dnd-data";
import {
  ABILITY_KEYS,
  ABILITY_NAMES,
  ALL_SKILLS,
  STANDARD_ARRAY,
  findBackgroundTemplate,
  findClassTemplate,
  findRaceTemplate,
  slotsFor,
  type AbilityKey,
  type BackgroundTemplate,
  type ClassTemplate,
  type GearItem,
  type RaceTemplate,
  type SpellRef,
} from "./characterRules";
import { SAVE_LIST, SKILL_LIST, abilityMod, fmtMod, parseLevel, profBonusForLevel } from "./types";

export type Scores = Record<AbilityKey, number>;

export const DEFAULT_SCORES: Scores = {
  strength: 10,
  dexterity: 10,
  constitution: 10,
  intelligence: 10,
  wisdom: 10,
  charisma: 10,
};

/** Place the standard array (15, 14, 13, 12, 10, 8) in the class's order of importance. */
export function standardArrayFor(t: ClassTemplate): Scores {
  const out = { ...DEFAULT_SCORES };
  t.priority.forEach((k, i) => {
    out[k] = STANDARD_ARRAY[i];
  });
  return out;
}

/** Racial bonuses for this race. Half-Elf's two free +1s go to the class's best other scores. */
export function raceBonuses(race: RaceTemplate | null, t: ClassTemplate | null): Partial<Scores> {
  if (!race) return {};
  const out: Partial<Scores> = { ...race.bonuses };
  if (race.flexible) {
    const order = t?.priority ?? ABILITY_KEYS;
    order
      .filter((k) => !(k in race.bonuses))
      .slice(0, race.flexible)
      .forEach((k) => {
        out[k] = (out[k] ?? 0) + 1;
      });
  }
  return out;
}

export function addBonuses(scores: Scores, bonus: Partial<Scores>): Scores {
  const out = { ...scores };
  for (const k of ABILITY_KEYS) out[k] = Math.min(20, (out[k] ?? 10) + (bonus[k] ?? 0));
  return out;
}

/** Skills a character gets for free from their background and race. */
export function fixedSkills(race: RaceTemplate | null, bg: BackgroundTemplate | null): string[] {
  return Array.from(new Set([...(bg?.skills ?? []), ...(race?.skills ?? [])]));
}

/** How many skills the player picks, and from which list. Half-Elf adds two from any skill. */
export function skillChoice(t: ClassTemplate, race: RaceTemplate | null) {
  return {
    count: t.skillCount + (race?.extraSkills ?? 0),
    classCount: t.skillCount,
    options: t.skillOptions.length ? t.skillOptions : [...ALL_SKILLS],
    anyCount: race?.extraSkills ?? 0,
  };
}

/** Good default picks: the class's recommended skills first, never one the character already has. */
export function defaultSkillPicks(
  t: ClassTemplate,
  race: RaceTemplate | null,
  fixed: string[],
): string[] {
  const { classCount, options, anyCount } = skillChoice(t, race);
  const have = new Set(fixed);
  const picks: string[] = [];
  const take = (list: readonly string[], n: number) => {
    for (const s of list) {
      if (picks.length >= n) break;
      if (!have.has(s) && !picks.includes(s)) picks.push(s);
    }
  };
  const classList = [...t.recommendedSkills.filter((s) => options.includes(s)), ...options];
  take(classList, classCount);
  take([...t.recommendedSkills, ...ALL_SKILLS], classCount + anyCount);
  return picks;
}

/** Keep only picks the player is allowed, up to the limit. */
export function cleanSkillPicks(
  t: ClassTemplate,
  race: RaceTemplate | null,
  fixed: string[],
  picks: string[],
): string[] {
  const { classCount, options, anyCount } = skillChoice(t, race);
  const have = new Set(fixed);
  const fromClass = picks.filter((s) => options.includes(s) && !have.has(s)).slice(0, classCount);
  const rest = picks
    .filter(
      (s) =>
        (ALL_SKILLS as readonly string[]).includes(s) && !have.has(s) && !fromClass.includes(s),
    )
    .slice(0, anyCount);
  return Array.from(new Set([...fromClass, ...rest]));
}

export function armorClass(t: ClassTemplate, scores: Scores): number {
  const dex = abilityMod(scores.dexterity);
  const ac = t.ac;
  if (ac.kind === "armor") {
    const dexPart = ac.dexCap === null ? dex : Math.min(dex, ac.dexCap);
    return ac.base + dexPart + (ac.shield ? 2 : 0) + (ac.bonus ?? 0);
  }
  return 10 + dex + (ac.plus ? abilityMod(scores[ac.plus]) : 0) + (ac.shield ? 2 : 0);
}

export type FilledAttack = {
  weapon_name: string;
  attack_bonus: string;
  damage_dice: string;
  damage_type: string;
};

export function attacksFor(t: ClassTemplate, scores: Scores, prof: number): FilledAttack[] {
  const str = abilityMod(scores.strength);
  const dex = abilityMod(scores.dexterity);
  return t.attacks.map((a) => {
    const mod = a.ability === "str" ? str : a.ability === "dex" ? dex : Math.max(str, dex);
    return {
      weapon_name: a.weapon,
      attack_bonus: fmtMod(mod + prof),
      damage_dice: mod === 0 ? a.dice : `${a.dice}${fmtMod(mod)}`,
      damage_type: a.type,
    };
  });
}

export type AutoFillInput = {
  classLevel: string;
  /** Optional second class for multiclassing, like "Fighter 2". */
  classLevel2?: string | null;
  race: string;
  background: string;
  /** Scores before racial bonuses. Leave out to use the standard array. */
  baseScores?: Scores | null;
  skillPicks?: string[] | null;
};

export type AutoFillResult = {
  template: ClassTemplate;
  race: RaceTemplate | null;
  background: BackgroundTemplate | null;
  level: number;
  baseScores: Scores;
  bonuses: Partial<Scores>;
  scores: Scores;
  prof: number;
  saves: AbilityKey[];
  fixedSkills: string[];
  skillPicks: string[];
  skills: string[];
  hpMax: number;
  ac: number;
  speed: number;
  initiative: number;
  hitDice: string;
  passivePerception: number;
  languages: string;
  armorProf: string;
  weaponsProf: string;
  toolsProf: string;
  equipment: GearItem[];
  attacks: FilledAttack[];
  spellMeta: {
    spellcasting_ability: string;
    spell_save_dc: number;
    spell_attack_bonus: number;
    slot_counts: Record<string, number>;
    slots_used: Record<string, number>;
  } | null;
  spells: SpellRef[];
  features: { title: string; description: string }[];
  racialTraits: string;
  gold: number;
  /** Plain notes about what was not filled in, to show the player. */
  notes: string[];
};

const joinNonEmpty = (parts: (string | undefined)[], sep = "; ") =>
  parts.filter((p) => p && p.trim()).join(sep);

/** Everything the sheet needs for this class, race and background. Null if the class has no starter template. */
export function buildAutoFill(input: AutoFillInput): AutoFillResult | null {
  const t = findClassTemplate(input.classLevel);
  if (!t) return null;
  const race = findRaceTemplate(input.race);
  const bg = findBackgroundTemplate(input.background);
  const level = Math.max(1, Math.min(20, parseLevel(input.classLevel) || 1));
  const second = (input.classLevel2 ?? "").trim();
  const level2 = second ? Math.max(0, parseLevel(second) || 0) : 0;
  const prof = profBonusForLevel(Math.min(20, level + level2));

  const baseScores = input.baseScores
    ? { ...DEFAULT_SCORES, ...input.baseScores }
    : standardArrayFor(t);
  const bonuses = raceBonuses(race, t);
  const scores = addBonuses(baseScores, bonuses);

  const fixed = fixedSkills(race, bg);
  const skillPicks = input.skillPicks
    ? cleanSkillPicks(t, race, fixed, input.skillPicks)
    : defaultSkillPicks(t, race, fixed);
  const skills = Array.from(new Set([...fixed, ...skillPicks]));

  const con = scores.constitution;
  const hpMax = Math.max(
    1,
    computeAverageHP(`${t.name} ${level}`, second || null, con) +
      (race?.hpPerLevel ?? 0) * (level + level2),
  );
  const wis = abilityMod(scores.wisdom);

  const notes: string[] = [];
  if (!race && input.race.trim())
    notes.push(
      `I don't have bonuses for "${input.race.trim()}" yet, so add its ability bonuses and traits yourself.`,
    );
  if (second)
    notes.push(
      `Only your ${t.name} side is filled in. Add what your second class gives you yourself; hit points already count both.`,
    );
  if (!bg && input.background.trim())
    notes.push(
      `I don't know the "${input.background.trim()}" background, so add its two skills and gear yourself.`,
    );

  let spellMeta: AutoFillResult["spellMeta"] = null;
  let spells: SpellRef[] = [];
  if (t.casting) {
    const c = t.casting;
    const castsNow = c.kind !== "half" || level >= 2;
    if (castsNow) {
      const mod = abilityMod(scores[c.ability]);
      const slots = slotsFor(c.kind, level);
      spellMeta = {
        spellcasting_ability: ABILITY_NAMES[c.ability],
        spell_save_dc: 8 + prof + mod,
        spell_attack_bonus: prof + mod,
        slot_counts: slots,
        slots_used: {},
      };
      spells = [...c.cantrips, ...c.spells];
      if (level >= 3)
        notes.push(
          "Only cantrips and 1st-level spells are filled in. Add your higher-level spells on the Spells page.",
        );
    } else {
      notes.push(`${t.name}s start casting spells at level 2.`);
    }
  }

  const bgLang = bg?.languages ? `${bg.languages === 1 ? "one" : "two"} more of your choice` : "";
  const languages = joinNonEmpty([race?.languages ?? "Common", bgLang], ", ");

  const features = [...t.features];
  if (bg) features.push({ title: `${bg.name}: background`, description: bg.feature });

  return {
    template: t,
    race,
    background: bg,
    level,
    baseScores,
    bonuses,
    scores,
    prof,
    saves: [...t.saves],
    fixedSkills: fixed,
    skillPicks,
    skills,
    hpMax,
    ac: armorClass(t, scores),
    speed: race?.speed ?? 30,
    initiative: abilityMod(scores.dexterity),
    hitDice: `${level}d${t.hitDie}`,
    passivePerception: 10 + wis + (skills.includes("Perception") ? prof : 0),
    languages,
    armorProf: joinNonEmpty([t.armor === "None" ? "" : t.armor, race?.armor]),
    weaponsProf: joinNonEmpty([t.weapons, race?.weapons]),
    toolsProf: joinNonEmpty([t.tools, bg?.tools]),
    equipment: t.equipment.map((g) => ({ ...g })),
    attacks: attacksFor(t, scores, prof),
    spellMeta,
    spells,
    features,
    racialTraits: race?.traits ?? "",
    gold: bg?.gold ?? 10,
    notes,
  };
}

/** Saving throw and skill rows for the sheet, with modifiers worked out. */
export function skillRows(scores: Scores, prof: number, saves: AbilityKey[], skills: string[]) {
  const row = (name: string, kind: "save" | "skill", ability: AbilityKey, proficient: boolean) => ({
    name,
    kind,
    proficient,
    modifier: abilityMod(scores[ability]) + (proficient ? prof : 0),
  });
  return [
    ...SAVE_LIST.map((s) =>
      row(s.name, "save", s.ability as AbilityKey, saves.includes(s.ability as AbilityKey)),
    ),
    ...SKILL_LIST.map((s) =>
      row(s.name, "skill", s.ability as AbilityKey, skills.includes(s.name)),
    ),
  ];
}

export type WizardBasics = {
  name: string;
  subtitle: string;
  classLevel: string;
  classLevel2: string;
  race: string;
  alignment: string;
  background: string;
  backstory: string;
  aiGenerated: boolean;
};

/**
 * A full new character as a backup object, so it is saved through the same checked
 * restore path as backups and the sample character. `fill` null keeps the plain
 * sheet (only the scores the player typed).
 */
export function wizardBackup(b: WizardBasics, scores: Scores, fill: AutoFillResult | null): Backup {
  const level = Math.max(1, parseLevel(b.classLevel) || 1);
  const prof = fill?.prof ?? profBonusForLevel(level);
  const character: Record<string, unknown> = {
    character_type: "player",
    name: b.name.trim(),
    subtitle: b.subtitle,
    class_level: b.classLevel,
    class_level_2: b.classLevel2.trim() || null,
    race: b.race,
    alignment: b.alignment,
    background: b.background,
    backstory: b.backstory,
    proficiency_bonus: prof,
    passive_perception: 10 + abilityMod(scores.wisdom),
  };
  if (fill) {
    Object.assign(character, {
      passive_perception: fill.passivePerception,
      hp_max: fill.hpMax,
      hp_current: fill.hpMax,
      armor_class: fill.ac,
      speed: fill.speed,
      initiative: fill.initiative,
      hit_dice: fill.hitDice,
      languages: fill.languages,
      armor_prof: fill.armorProf,
      weapons_prof: fill.weaponsProf,
      tools_prof: fill.toolsProf,
      features: fill.features,
      racial_traits: fill.racialTraits,
    });
  }
  const backup = buildBackup({
    character,
    ability_scores: { ...scores },
    spell_meta: fill?.spellMeta ?? {},
    currency: { cp: 0, sp: 0, ep: 0, gp: fill?.gold ?? 0, pp: 0 },
    traits: {},
    free_notes: {},
    skills: fill ? skillRows(scores, fill.prof, fill.saves, fill.skills) : [],
    attacks: fill?.attacks ?? [],
    spells: (fill?.spells ?? []).map((s) => ({
      ...s,
      spell_level: s.level,
      upcast_note: s.upcast_note ?? "",
    })),
    equipment: (fill?.equipment ?? []).map((g) => ({
      name: g.name,
      emoji_icon: g.emoji,
      quantity: g.quantity,
      weight: g.weight,
    })),
  });
  // buildBackup only copies known columns; ai_generated isn't a backup column, so the wizard sets it after.
  return backup;
}
