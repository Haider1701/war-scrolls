import { describe, expect, test } from "vitest";
import {
  armorClass,
  buildAutoFill,
  cleanSkillPicks,
  defaultSkillPicks,
  fixedSkills,
  raceBonuses,
  skillRows,
  standardArrayFor,
  wizardBackup,
} from "./autoFill";
import {
  CLASS_TEMPLATES,
  RACE_TEMPLATES,
  BACKGROUND_TEMPLATES,
  findClassTemplate,
  findRaceTemplate,
  slotsFor,
  STARTER_CLASSES,
} from "./characterRules";
import { parseBackup } from "./characterBackup";

describe("standard array", () => {
  test("goes into the class's most important scores first", () => {
    const s = standardArrayFor(CLASS_TEMPLATES.Wizard);
    expect(s.intelligence).toBe(15);
    expect(s.constitution).toBe(14);
    expect(s.strength).toBe(8);
    expect(Object.values(s).sort((a, b) => b - a)).toEqual([15, 14, 13, 12, 10, 8]);
  });
  test("every class uses each score once", () => {
    for (const c of STARTER_CLASSES) {
      expect(new Set(CLASS_TEMPLATES[c].priority).size).toBe(6);
    }
  });
});

describe("race bonuses", () => {
  test("half-elf puts its free +1s on the class's best other scores", () => {
    expect(raceBonuses(RACE_TEMPLATES["Half-Elf"], CLASS_TEMPLATES.Paladin)).toEqual({
      charisma: 2,
      strength: 1,
      constitution: 1,
    });
  });
  test("human gets +1 everywhere", () => {
    expect(Object.values(raceBonuses(RACE_TEMPLATES.Human, CLASS_TEMPLATES.Fighter))).toEqual([
      1, 1, 1, 1, 1, 1,
    ]);
  });
  test("finds races typed loosely", () => {
    expect(findRaceTemplate("Human (Variant)")?.name).toBe("Human");
    expect(findRaceTemplate("high elf")?.name).toBe("High Elf");
    expect(findRaceTemplate("Goliath")).toBeNull();
  });
});

describe("skills", () => {
  test("never picks a skill the background already gives", () => {
    const t = CLASS_TEMPLATES.Fighter;
    const fixed = fixedSkills(null, BACKGROUND_TEMPLATES.Soldier); // Athletics, Intimidation
    const picks = defaultSkillPicks(t, null, fixed);
    expect(picks).toHaveLength(2);
    expect(picks).not.toContain("Athletics");
    expect(picks.every((s) => t.skillOptions.includes(s))).toBe(true);
  });
  test("half-elf gets two extra picks from any skill", () => {
    const t = CLASS_TEMPLATES.Paladin;
    const picks = defaultSkillPicks(t, RACE_TEMPLATES["Half-Elf"], []);
    expect(picks).toHaveLength(4);
  });
  test("cleaning drops skills outside the class list and extras", () => {
    const t = CLASS_TEMPLATES.Wizard;
    expect(
      cleanSkillPicks(t, null, ["Arcana"], ["Arcana", "Stealth", "History", "Medicine", "Insight"]),
    ).toEqual(["History", "Medicine"]);
  });
  test("bard can pick from every skill", () => {
    const picks = cleanSkillPicks(
      CLASS_TEMPLATES.Bard,
      null,
      [],
      ["Stealth", "Athletics", "Arcana", "Nature"],
    );
    expect(picks).toEqual(["Stealth", "Athletics", "Arcana"]);
  });
});

describe("armor class", () => {
  test("fighter in chain mail with a shield and Defense is 19", () => {
    expect(armorClass(CLASS_TEMPLATES.Fighter, standardArrayFor(CLASS_TEMPLATES.Fighter))).toBe(19);
  });
  test("barbarian adds Constitution with no armor", () => {
    // DEX 13 (+1), CON 14 (+2)
    expect(armorClass(CLASS_TEMPLATES.Barbarian, standardArrayFor(CLASS_TEMPLATES.Barbarian))).toBe(
      13,
    );
  });
  test("medium armor caps Dexterity at +2", () => {
    const s = { ...standardArrayFor(CLASS_TEMPLATES.Ranger), dexterity: 18 };
    expect(armorClass(CLASS_TEMPLATES.Ranger, s)).toBe(16);
  });
});

describe("spell slots", () => {
  test("full casters", () => {
    expect(slotsFor("full", 1)).toEqual({ "1": 2 });
    expect(slotsFor("full", 5)).toEqual({ "1": 4, "2": 3, "3": 2 });
    expect(slotsFor("full", 20)).toEqual({
      "1": 4,
      "2": 3,
      "3": 3,
      "4": 3,
      "5": 3,
      "6": 2,
      "7": 2,
      "8": 1,
      "9": 1,
    });
  });
  test("half casters start at 2", () => {
    expect(slotsFor("half", 1)).toEqual({});
    expect(slotsFor("half", 2)).toEqual({ "1": 2 });
    expect(slotsFor("half", 5)).toEqual({ "1": 4, "2": 2 });
  });
  test("warlocks", () => {
    expect(slotsFor("pact", 1)).toEqual({ "1": 1 });
    expect(slotsFor("pact", 5)).toEqual({ "3": 2 });
    expect(slotsFor("pact", 11)).toEqual({ "5": 3 });
  });
});

describe("buildAutoFill", () => {
  test("level 1 hill dwarf cleric", () => {
    const f = buildAutoFill({ classLevel: "Cleric 1", race: "Hill Dwarf", background: "Acolyte" })!;
    expect(f.scores.wisdom).toBe(16);
    expect(f.scores.constitution).toBe(16);
    expect(f.hpMax).toBe(8 + 3 + 1);
    expect(f.ac).toBe(14 + 1 + 2); // scale mail + DEX 12 (+1) + shield
    expect(f.speed).toBe(25);
    expect(f.saves).toEqual(["wisdom", "charisma"]);
    expect(f.skills).toEqual(expect.arrayContaining(["Insight", "Religion"]));
    expect(f.skills).toHaveLength(4);
    expect(f.spellMeta).toMatchObject({
      spellcasting_ability: "Wisdom",
      spell_save_dc: 13,
      spell_attack_bonus: 5,
      slot_counts: { "1": 2 },
    });
    expect(f.spells.filter((s) => s.level === 0)).toHaveLength(3);
    expect(f.gold).toBe(15);
    expect(f.notes).toEqual([]);
  });
  test("attack bonus and damage use the right score", () => {
    const f = buildAutoFill({
      classLevel: "Rogue 1",
      race: "Lightfoot Halfling",
      background: "Criminal",
    })!;
    // DEX 15 + 2 = 17 (+3), prof +2
    const rapier = f.attacks.find((a) => a.weapon_name === "Rapier")!;
    expect(rapier.attack_bonus).toBe("+5");
    expect(rapier.damage_dice).toBe("1d8+3");
  });
  test("a level 1 paladin has no spells yet and says why", () => {
    const f = buildAutoFill({ classLevel: "Paladin 1", race: "Human", background: "Noble" })!;
    expect(f.spellMeta).toBeNull();
    expect(f.notes.join(" ")).toContain("level 2");
  });
  test("higher levels get more HP, proficiency and a note about spells", () => {
    const f = buildAutoFill({ classLevel: "Wizard 5", race: "High Elf", background: "Sage" })!;
    expect(f.prof).toBe(3);
    expect(f.hitDice).toBe("5d6");
    expect(f.spellMeta?.slot_counts).toEqual({ "1": 4, "2": 3, "3": 2 });
    expect(f.notes.join(" ")).toContain("higher-level");
  });
  test("unknown race and background are reported, not guessed", () => {
    const f = buildAutoFill({ classLevel: "Fighter 1", race: "Goliath", background: "Pirate" })!;
    expect(f.notes).toHaveLength(2);
    expect(f.speed).toBe(30);
  });
  test("a class without a starter template gives nothing", () => {
    expect(buildAutoFill({ classLevel: "Blood Hunter 1", race: "", background: "" })).toBeNull();
    expect(findClassTemplate("war cleric 3")?.name).toBe("Cleric");
  });
  test("typed scores are kept, racial bonuses added", () => {
    const base = {
      strength: 8,
      dexterity: 14,
      constitution: 14,
      intelligence: 10,
      wisdom: 12,
      charisma: 15,
    };
    const f = buildAutoFill({
      classLevel: "Warlock 1",
      race: "Tiefling",
      background: "Charlatan",
      baseScores: base,
    })!;
    expect(f.scores.charisma).toBe(17);
    expect(f.scores.intelligence).toBe(11);
  });
  test("every class and race combination builds", () => {
    for (const c of STARTER_CLASSES)
      for (const r of Object.keys(RACE_TEMPLATES)) {
        const f = buildAutoFill({ classLevel: `${c} 1`, race: r, background: "Sage" });
        expect(f).not.toBeNull();
        expect(f!.hpMax).toBeGreaterThan(0);
        expect(f!.attacks.length).toBeGreaterThan(0);
      }
  });
});

describe("wizardBackup", () => {
  const basics = {
    name: " Mira ",
    subtitle: "",
    classLevel: "Cleric 1",
    classLevel2: "",
    race: "Hill Dwarf",
    alignment: "",
    background: "Acolyte",
    backstory: "",
    aiGenerated: false,
  };
  test("makes a backup that passes the restore checks", () => {
    const f = buildAutoFill({ classLevel: "Cleric 1", race: "Hill Dwarf", background: "Acolyte" })!;
    const b = wizardBackup(basics, f.scores, f);
    const again = parseBackup(JSON.stringify(b));
    expect(again.character.name).toBe("Mira");
    expect(again.character.hp_max).toBe(12);
    expect(again.skills).toHaveLength(24);
    expect(again.skills.filter((s) => s.proficient)).toHaveLength(6);
    expect(again.spells.length).toBe(7);
    expect(again.equipment.length).toBeGreaterThan(3);
    expect(again.currency?.gp).toBe(15);
  });
  test("without auto-fill it keeps only the basics and the scores", () => {
    const scores = {
      strength: 10,
      dexterity: 12,
      constitution: 10,
      intelligence: 10,
      wisdom: 14,
      charisma: 10,
    };
    const b = wizardBackup(basics, scores, null);
    expect(b.skills).toEqual([]);
    expect(b.character.passive_perception).toBe(12);
    expect(b.character.hp_max).toBeUndefined();
  });
  test("skill rows add proficiency only when trained", () => {
    const s = standardArrayFor(CLASS_TEMPLATES.Wizard);
    const rows = skillRows(s, 2, ["intelligence"], ["Arcana"]);
    expect(rows.find((r) => r.name === "Arcana")?.modifier).toBe(4);
    expect(rows.find((r) => r.name === "Intelligence" && r.kind === "save")?.modifier).toBe(4);
    expect(rows.find((r) => r.name === "History")?.modifier).toBe(2);
  });
});
