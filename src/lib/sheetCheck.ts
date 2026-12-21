// "What's still missing": a short list of the things a new player usually
// forgets to fill in, each pointing at the page where it goes. Pure, so it's easy to test.

import { abilityMod, parseLevel } from "./types";
import { computeAverageHP } from "./dnd-data";
import { ABILITY_KEYS, ABILITY_NAMES, findClassTemplate, type AbilityKey } from "./characterRules";

export type SheetFacts = {
  character: {
    name: string;
    class_level: string;
    class_level_2: string | null;
    race: string;
    background: string;
    hp_max: number;
    armor_class: number;
    languages: string;
  };
  scores: Partial<Record<AbilityKey, number>> | null;
  /** Proficient saves and skills, by name ("Wisdom", "Stealth"). */
  proficientSaves: string[];
  proficientSkills: string[];
  attackCount: number;
  spellCount: number;
  spellAbility: string;
  equipmentCount: number;
};

export type SheetGap = {
  id: string;
  label: string;
  tab: "cover" | "stats" | "spells" | "npcs";
  tabLabel: string;
};

const TAB_LABEL: Record<SheetGap["tab"], string> = {
  cover: "Cover",
  stats: "Stats",
  spells: "Spells",
  npcs: "NPCs & Gear",
};
const gap = (id: string, tab: SheetGap["tab"], label: string): SheetGap => ({
  id,
  tab,
  label,
  tabLabel: TAB_LABEL[tab],
});

export function checkSheet(f: SheetFacts): SheetGap[] {
  const c = f.character;
  const out: SheetGap[] = [];
  const t = findClassTemplate(c.class_level);
  const level = parseLevel(c.class_level);
  const scores = f.scores;

  if (!c.name.trim()) out.push(gap("name", "cover", "Give your character a name."));
  if (!c.class_level.trim())
    out.push(gap("class", "cover", 'Add your class and level, like "Fighter 1".'));
  else if (level <= 0)
    out.push(gap("level", "cover", 'Add your level after the class, like "Fighter 1".'));
  if (!c.race.trim()) out.push(gap("race", "cover", "Pick a race, like Human or Elf."));
  if (!c.background.trim())
    out.push(gap("background", "cover", "Pick a background, like Soldier or Acolyte."));

  const allTen = !scores || ABILITY_KEYS.every((k) => (scores[k] ?? 10) === 10);
  if (allTen)
    out.push(gap("scores", "stats", "Set your six ability scores. They're all still 10."));

  if (f.proficientSaves.length === 0) {
    const which = t
      ? ` A ${t.name} is trained in ${t.saves.map((s) => ABILITY_NAMES[s]).join(" and ")}.`
      : "";
    out.push(gap("saves", "stats", `Mark the saving throws you're trained in.${which}`));
  }
  if (f.proficientSkills.length < 2)
    out.push(
      gap(
        "skills",
        "stats",
        "Mark the skills you're trained in. Most characters have at least four.",
      ),
    );

  if (!allTen && level > 0 && scores) {
    const expected = computeAverageHP(c.class_level, c.class_level_2, scores.constitution ?? 10);
    if (c.hp_max <= 0 || (c.hp_max === 10 && expected !== 10)) {
      out.push(
        gap(
          "hp",
          "stats",
          `Set your maximum hit points. For your class and level it's usually about ${expected}.`,
        ),
      );
    }
    if (c.armor_class === 10 && abilityMod(scores.dexterity ?? 10) > 0) {
      out.push(
        gap(
          "ac",
          "stats",
          "Your Armor Class is still 10. Add your armor, or use 10 + your DEX modifier with none.",
        ),
      );
    }
  } else if (c.hp_max <= 0) {
    out.push(gap("hp", "stats", "Set your maximum hit points."));
  }

  if (f.attackCount === 0)
    out.push(
      gap(
        "attacks",
        "stats",
        "Add at least one weapon or attack, so you know what to roll in a fight.",
      ),
    );
  if (!c.languages.trim())
    out.push(
      gap("languages", "stats", "Add the languages you speak. Almost everyone knows Common."),
    );

  const castsNow = !!t?.casting && (t.casting.kind !== "half" || level >= 2);
  if (castsNow) {
    if (!f.spellAbility.trim())
      out.push(
        gap(
          "spell_ability",
          "spells",
          `Set your spellcasting ability. For a ${t!.name} it's ${ABILITY_NAMES[t!.casting!.ability]}.`,
        ),
      );
    if (f.spellCount === 0)
      out.push(
        gap(
          "spells",
          "spells",
          `Add your spells. A ${t!.name} starts with a few cantrips and 1st-level spells.`,
        ),
      );
  }

  if (f.equipmentCount === 0)
    out.push(gap("gear", "npcs", "Add your starting gear, like your armor, weapon and pack."));
  return out;
}
