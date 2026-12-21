import { describe, expect, it } from "vitest";
import { checkSheet, type SheetFacts } from "./sheetCheck";

const empty: SheetFacts = {
  character: {
    name: "",
    class_level: "",
    class_level_2: null,
    race: "",
    background: "",
    hp_max: 10,
    armor_class: 10,
    languages: "",
  },
  scores: null,
  proficientSaves: [],
  proficientSkills: [],
  attackCount: 0,
  spellCount: 0,
  spellAbility: "",
  equipmentCount: 0,
};

const done: SheetFacts = {
  character: {
    name: "Mira",
    class_level: "Cleric 1",
    class_level_2: null,
    race: "Hill Dwarf",
    background: "Acolyte",
    hp_max: 12,
    armor_class: 17,
    languages: "Common, Dwarvish",
  },
  scores: {
    strength: 14,
    dexterity: 12,
    constitution: 16,
    intelligence: 8,
    wisdom: 16,
    charisma: 10,
  },
  proficientSaves: ["Wisdom", "Charisma"],
  proficientSkills: ["Insight", "Religion", "Medicine", "Persuasion"],
  attackCount: 2,
  spellCount: 7,
  spellAbility: "Wisdom",
  equipmentCount: 6,
};

const ids = (f: SheetFacts) => checkSheet(f).map((g) => g.id);

describe("checkSheet", () => {
  it("a finished sheet has nothing missing", () => {
    expect(checkSheet(done)).toEqual([]);
  });
  it("an empty sheet lists the basics, in page order", () => {
    expect(ids(empty)).toEqual([
      "name",
      "class",
      "race",
      "background",
      "scores",
      "saves",
      "skills",
      "attacks",
      "languages",
      "gear",
    ]);
  });
  it("asks for the level when only a class is written", () => {
    expect(ids({ ...done, character: { ...done.character, class_level: "Cleric" } })).toContain(
      "level",
    );
  });
  it("names the class's saves", () => {
    const g = checkSheet({ ...done, proficientSaves: [] }).find((x) => x.id === "saves")!;
    expect(g.label).toContain("Wisdom and Charisma");
    expect(g.tab).toBe("stats");
  });
  it("spots the default 10 hit points and suggests the usual number", () => {
    const g = checkSheet({ ...done, character: { ...done.character, hp_max: 10 } }).find(
      (x) => x.id === "hp",
    )!;
    expect(g.label).toContain("about 11");
  });
  it("spots armor class left at 10 with a good Dexterity", () => {
    expect(ids({ ...done, character: { ...done.character, armor_class: 10 } })).toContain("ac");
    expect(
      ids({
        ...done,
        scores: { ...done.scores!, dexterity: 10 },
        character: { ...done.character, armor_class: 10 },
      }),
    ).not.toContain("ac");
  });
  it("asks casters for spells, but not a level 1 paladin", () => {
    expect(ids({ ...done, spellCount: 0, spellAbility: "" })).toEqual(["spell_ability", "spells"]);
    const paladin = {
      ...done,
      spellCount: 0,
      spellAbility: "",
      character: { ...done.character, class_level: "Paladin 1" },
    };
    expect(ids(paladin)).not.toContain("spells");
    expect(
      ids({ ...paladin, character: { ...paladin.character, class_level: "Paladin 2" } }),
    ).toContain("spells");
  });
  it("doesn't ask fighters for spells", () => {
    expect(
      ids({
        ...done,
        spellCount: 0,
        spellAbility: "",
        character: { ...done.character, class_level: "Fighter 1" },
      }),
    ).toEqual([]);
  });
});
