// D&D 5e starter rules for new players: the 12 core classes, the common races and
// backgrounds, a few good first spells, and spell slot tables. Used by the
// question builder and by "fill it in for me" in the create wizard.
// Descriptions are short and in plain words on purpose.

export type AbilityKey =
  | "strength"
  | "dexterity"
  | "constitution"
  | "intelligence"
  | "wisdom"
  | "charisma";
export const ABILITY_KEYS: AbilityKey[] = [
  "strength",
  "dexterity",
  "constitution",
  "intelligence",
  "wisdom",
  "charisma",
];
export const ABILITY_NAMES: Record<AbilityKey, string> = {
  strength: "Strength",
  dexterity: "Dexterity",
  constitution: "Constitution",
  intelligence: "Intelligence",
  wisdom: "Wisdom",
  charisma: "Charisma",
};
export const ABILITY_SHORT: Record<AbilityKey, string> = {
  strength: "STR",
  dexterity: "DEX",
  constitution: "CON",
  intelligence: "INT",
  wisdom: "WIS",
  charisma: "CHA",
};

/** The standard array: the six scores every new character can use instead of rolling. */
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

export const ALL_SKILLS = [
  "Acrobatics",
  "Animal Handling",
  "Arcana",
  "Athletics",
  "Deception",
  "History",
  "Insight",
  "Intimidation",
  "Investigation",
  "Medicine",
  "Nature",
  "Perception",
  "Performance",
  "Persuasion",
  "Religion",
  "Sleight of Hand",
  "Stealth",
  "Survival",
] as const;

export type SpellRef = {
  level: number;
  name: string;
  school: string;
  casting_time: string;
  range: string;
  components: string;
  duration: string;
  description: string;
  upcast_note?: string;
};

export type GearItem = { name: string; emoji: string; quantity: number; weight: number };

/** "str" / "dex" use that score, "finesse" uses whichever of the two is higher. */
export type AttackRef = {
  weapon: string;
  ability: "str" | "dex" | "finesse";
  dice: string;
  type: string;
};

export type ArmorRule =
  | { kind: "armor"; base: number; dexCap: number | null; shield: boolean; bonus?: number }
  | { kind: "unarmored"; plus: AbilityKey | null; shield?: boolean };

export type CasterKind = "full" | "half" | "pact";

export type ClassTemplate = {
  name: string;
  emoji: string;
  blurb: string;
  hitDie: number;
  /** Abilities from most to least important; the standard array is placed in this order. */
  priority: AbilityKey[];
  saves: AbilityKey[];
  skillCount: number;
  /** Empty means "any skill". */
  skillOptions: string[];
  recommendedSkills: string[];
  armor: string;
  weapons: string;
  tools: string;
  equipment: GearItem[];
  attacks: AttackRef[];
  ac: ArmorRule;
  casting?: { ability: AbilityKey; kind: CasterKind; cantrips: SpellRef[]; spells: SpellRef[] };
  features: { title: string; description: string }[];
  race: string;
  background: string;
};

// ---------------------------------------------------------------------------
// Spells (a few strong, easy first picks per class)
// ---------------------------------------------------------------------------
const S = {
  sacredFlame: {
    level: 0,
    name: "Sacred Flame",
    school: "Evocation",
    casting_time: "1 action",
    range: "60 feet",
    components: "V, S",
    duration: "Instant",
    description:
      "Holy fire falls on a creature you can see. It makes a Dexterity save or takes 1d8 radiant damage.",
  },
  guidance: {
    level: 0,
    name: "Guidance",
    school: "Divination",
    casting_time: "1 action",
    range: "Touch",
    components: "V, S",
    duration: "Concentration, up to 1 minute",
    description: "A willing creature adds 1d4 to one ability check of its choice.",
  },
  thaumaturgy: {
    level: 0,
    name: "Thaumaturgy",
    school: "Transmutation",
    casting_time: "1 action",
    range: "30 feet",
    components: "V",
    duration: "Up to 1 minute",
    description:
      "Small signs of power: your voice booms, flames flicker, the ground trembles, doors fly open.",
  },
  viciousMockery: {
    level: 0,
    name: "Vicious Mockery",
    school: "Enchantment",
    casting_time: "1 action",
    range: "60 feet",
    components: "V",
    duration: "Instant",
    description:
      "You insult a creature with magic. It makes a Wisdom save or takes 1d4 psychic damage and has disadvantage on its next attack.",
  },
  minorIllusion: {
    level: 0,
    name: "Minor Illusion",
    school: "Illusion",
    casting_time: "1 action",
    range: "30 feet",
    components: "S, M",
    duration: "1 minute",
    description: "You make a sound or a small still image appear. Great for distractions.",
  },
  produceFlame: {
    level: 0,
    name: "Produce Flame",
    school: "Conjuration",
    casting_time: "1 action",
    range: "Self",
    components: "V, S",
    duration: "10 minutes",
    description:
      "A flame sits in your hand and gives light. You can throw it 30 feet for 1d8 fire damage.",
  },
  fireBolt: {
    level: 0,
    name: "Fire Bolt",
    school: "Evocation",
    casting_time: "1 action",
    range: "120 feet",
    components: "V, S",
    duration: "Instant",
    description:
      "You throw a bolt of fire. Make a spell attack; on a hit it deals 1d10 fire damage.",
  },
  mageHand: {
    level: 0,
    name: "Mage Hand",
    school: "Conjuration",
    casting_time: "1 action",
    range: "30 feet",
    components: "V, S",
    duration: "1 minute",
    description: "A ghostly hand appears and can carry or use small objects up to 10 pounds.",
  },
  light: {
    level: 0,
    name: "Light",
    school: "Evocation",
    casting_time: "1 action",
    range: "Touch",
    components: "V, M",
    duration: "1 hour",
    description: "An object you touch shines bright light in a 20-foot radius.",
  },
  prestidigitation: {
    level: 0,
    name: "Prestidigitation",
    school: "Transmutation",
    casting_time: "1 action",
    range: "10 feet",
    components: "V, S",
    duration: "Up to 1 hour",
    description:
      "Small magic tricks: clean or warm something, make a spark, a smell or a tiny mark.",
  },
  eldritchBlast: {
    level: 0,
    name: "Eldritch Blast",
    school: "Evocation",
    casting_time: "1 action",
    range: "120 feet",
    components: "V, S",
    duration: "Instant",
    description:
      "A beam of crackling energy. Make a spell attack; on a hit it deals 1d10 force damage. You get more beams at levels 5, 11 and 17.",
  },
  bless: {
    level: 1,
    name: "Bless",
    school: "Enchantment",
    casting_time: "1 action",
    range: "30 feet",
    components: "V, S, M",
    duration: "Concentration, up to 1 minute",
    description: "Up to three creatures add 1d4 to attack rolls and saving throws.",
    upcast_note: "One more creature per slot level above 1st.",
  },
  cureWounds: {
    level: 1,
    name: "Cure Wounds",
    school: "Evocation",
    casting_time: "1 action",
    range: "Touch",
    components: "V, S",
    duration: "Instant",
    description: "A creature you touch gets back 1d8 + your spellcasting modifier hit points.",
    upcast_note: "One more d8 per slot level above 1st.",
  },
  healingWord: {
    level: 1,
    name: "Healing Word",
    school: "Evocation",
    casting_time: "1 bonus action",
    range: "60 feet",
    components: "V",
    duration: "Instant",
    description:
      "A creature you can see gets back 1d4 + your spellcasting modifier hit points. Good for getting a fallen friend back up.",
    upcast_note: "One more d4 per slot level above 1st.",
  },
  guidingBolt: {
    level: 1,
    name: "Guiding Bolt",
    school: "Evocation",
    casting_time: "1 action",
    range: "120 feet",
    components: "V, S",
    duration: "1 round",
    description:
      "A bolt of light deals 4d6 radiant damage on a hit, and the next attack against the target has advantage.",
    upcast_note: "One more d6 per slot level above 1st.",
  },
  shieldOfFaith: {
    level: 1,
    name: "Shield of Faith",
    school: "Abjuration",
    casting_time: "1 bonus action",
    range: "60 feet",
    components: "V, S, M",
    duration: "Concentration, up to 10 minutes",
    description: "A creature gets +2 to its Armor Class.",
  },
  dissonantWhispers: {
    level: 1,
    name: "Dissonant Whispers",
    school: "Enchantment",
    casting_time: "1 action",
    range: "60 feet",
    components: "V",
    duration: "Instant",
    description:
      "A creature makes a Wisdom save or takes 3d6 psychic damage and runs away from you.",
    upcast_note: "One more d6 per slot level above 1st.",
  },
  faerieFire: {
    level: 1,
    name: "Faerie Fire",
    school: "Evocation",
    casting_time: "1 action",
    range: "60 feet",
    components: "V",
    duration: "Concentration, up to 1 minute",
    description:
      "Creatures in a 20-foot cube glow if they fail a Dexterity save. Attacks against them have advantage.",
  },
  charmPerson: {
    level: 1,
    name: "Charm Person",
    school: "Enchantment",
    casting_time: "1 action",
    range: "30 feet",
    components: "V, S",
    duration: "1 hour",
    description: "A humanoid makes a Wisdom save or sees you as a friend for an hour.",
  },
  entangle: {
    level: 1,
    name: "Entangle",
    school: "Conjuration",
    casting_time: "1 action",
    range: "90 feet",
    components: "V, S",
    duration: "Concentration, up to 1 minute",
    description:
      "Grasping plants fill a 20-foot square. Creatures there make a Strength save or are held in place.",
  },
  thunderwave: {
    level: 1,
    name: "Thunderwave",
    school: "Evocation",
    casting_time: "1 action",
    range: "Self (15-foot cube)",
    components: "V, S",
    duration: "Instant",
    description:
      "A wave of force: 2d8 thunder damage and a 10-foot push on a failed Constitution save.",
    upcast_note: "One more d8 per slot level above 1st.",
  },
  magicMissile: {
    level: 1,
    name: "Magic Missile",
    school: "Evocation",
    casting_time: "1 action",
    range: "120 feet",
    components: "V, S",
    duration: "Instant",
    description: "Three glowing darts that never miss. Each deals 1d4 + 1 force damage.",
    upcast_note: "One more dart per slot level above 1st.",
  },
  shield: {
    level: 1,
    name: "Shield",
    school: "Abjuration",
    casting_time: "1 reaction",
    range: "Self",
    components: "V, S",
    duration: "1 round",
    description:
      "When you are hit, you get +5 to your Armor Class until your next turn, which can turn the hit into a miss.",
  },
  sleep: {
    level: 1,
    name: "Sleep",
    school: "Enchantment",
    casting_time: "1 action",
    range: "90 feet",
    components: "V, S, M",
    duration: "1 minute",
    description:
      "Roll 5d8: creatures with that many hit points in total fall asleep, weakest first.",
    upcast_note: "Two more d8 per slot level above 1st.",
  },
  mageArmor: {
    level: 1,
    name: "Mage Armor",
    school: "Abjuration",
    casting_time: "1 action",
    range: "Touch",
    components: "V, S, M",
    duration: "8 hours",
    description: "Someone not wearing armor gets an Armor Class of 13 + their Dexterity modifier.",
  },
  hex: {
    level: 1,
    name: "Hex",
    school: "Enchantment",
    casting_time: "1 bonus action",
    range: "90 feet",
    components: "V, S, M",
    duration: "Concentration, up to 1 hour",
    description: "Curse a creature: your attacks deal an extra 1d6 necrotic damage to it.",
  },
  armorOfAgathys: {
    level: 1,
    name: "Armor of Agathys",
    school: "Abjuration",
    casting_time: "1 action",
    range: "Self",
    components: "V, S, M",
    duration: "1 hour",
    description:
      "You get 5 temporary hit points. A creature that hits you in melee takes 5 cold damage.",
    upcast_note: "Five more of each per slot level above 1st.",
  },
  huntersMark: {
    level: 1,
    name: "Hunter's Mark",
    school: "Divination",
    casting_time: "1 bonus action",
    range: "90 feet",
    components: "V",
    duration: "Concentration, up to 1 hour",
    description:
      "Mark a creature: your weapon attacks deal an extra 1d6 damage to it, and you are better at tracking it.",
  },
  divineFavor: {
    level: 1,
    name: "Divine Favor",
    school: "Evocation",
    casting_time: "1 bonus action",
    range: "Self",
    components: "V, S",
    duration: "Concentration, up to 1 minute",
    description: "Your weapon attacks deal an extra 1d4 radiant damage.",
  },
} satisfies Record<string, SpellRef>;

// ---------------------------------------------------------------------------
// Gear
// ---------------------------------------------------------------------------
const G = (name: string, emoji: string, weight: number, quantity = 1): GearItem => ({
  name,
  emoji,
  quantity,
  weight,
});
const explorersPack = G("Explorer's pack", "🎒", 59);
const dungeoneersPack = G("Dungeoneer's pack", "🎒", 61);
const priestsPack = G("Priest's pack", "🎒", 24);
const scholarsPack = G("Scholar's pack", "🎒", 10);
const burglarsPack = G("Burglar's pack", "🎒", 44);
const diplomatsPack = G("Diplomat's pack", "🎒", 36);

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------
export const CLASS_TEMPLATES: Record<string, ClassTemplate> = {
  Barbarian: {
    name: "Barbarian",
    emoji: "🪓",
    hitDie: 12,
    blurb: "A fierce warrior who flies into a rage. Lots of hit points, simple to play.",
    priority: ["strength", "constitution", "dexterity", "wisdom", "charisma", "intelligence"],
    saves: ["strength", "constitution"],
    skillCount: 2,
    skillOptions: [
      "Animal Handling",
      "Athletics",
      "Intimidation",
      "Nature",
      "Perception",
      "Survival",
    ],
    recommendedSkills: ["Athletics", "Perception", "Intimidation", "Survival"],
    armor: "Light and medium armor, shields",
    weapons: "Simple and martial weapons",
    tools: "",
    equipment: [
      G("Greataxe", "🪓", 7),
      G("Handaxe", "🪓", 2, 2),
      explorersPack,
      G("Javelin", "🗡️", 2, 4),
    ],
    attacks: [
      { weapon: "Greataxe", ability: "str", dice: "1d12", type: "Slashing" },
      { weapon: "Handaxe (thrown 20/60 ft)", ability: "str", dice: "1d6", type: "Slashing" },
    ],
    ac: { kind: "unarmored", plus: "constitution" },
    features: [
      {
        title: "Rage",
        description:
          "On your turn, as a bonus action, you rage for 1 minute: +2 damage with Strength attacks, and you take half damage from bludgeoning, piercing and slashing. 2 rages per long rest at level 1.",
      },
      {
        title: "Unarmored Defense",
        description:
          "With no armor on, your Armor Class is 10 + your Dexterity modifier + your Constitution modifier. A shield still adds +2.",
      },
    ],
    race: "Half-Orc",
    background: "Outlander",
  },
  Bard: {
    name: "Bard",
    emoji: "🎻",
    hitDie: 8,
    blurb:
      "A charming performer whose music is magic. Helps friends, talks a lot, and has a spell for most problems.",
    priority: ["charisma", "dexterity", "constitution", "wisdom", "intelligence", "strength"],
    saves: ["dexterity", "charisma"],
    skillCount: 3,
    skillOptions: [],
    recommendedSkills: ["Persuasion", "Performance", "Deception", "Insight", "Perception"],
    armor: "Light armor",
    weapons: "Simple weapons, hand crossbows, longswords, rapiers, shortswords",
    tools: "Three musical instruments",
    equipment: [
      G("Rapier", "🤺", 2),
      diplomatsPack,
      G("Lute", "🪕", 2),
      G("Leather armor", "🦺", 10),
      G("Dagger", "🗡️", 1),
    ],
    attacks: [
      { weapon: "Rapier", ability: "finesse", dice: "1d8", type: "Piercing" },
      { weapon: "Dagger", ability: "finesse", dice: "1d4", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 11, dexCap: null, shield: false },
    casting: {
      ability: "charisma",
      kind: "full",
      cantrips: [S.viciousMockery, S.minorIllusion],
      spells: [S.healingWord, S.dissonantWhispers, S.faerieFire, S.charmPerson],
    },
    features: [
      {
        title: "Spellcasting",
        description:
          "You cast bard spells using Charisma. You know a set list of spells and use spell slots to cast them.",
      },
      {
        title: "Bardic Inspiration",
        description:
          "As a bonus action, give a friend a d6 they can add to one roll in the next 10 minutes. Uses equal to your Charisma modifier, back on a long rest.",
      },
    ],
    race: "Half-Elf",
    background: "Entertainer",
  },
  Cleric: {
    name: "Cleric",
    emoji: "✨",
    hitDie: 8,
    blurb:
      "A priest with real power from their god. Heals the party, wears good armor and can still fight.",
    priority: ["wisdom", "constitution", "strength", "dexterity", "charisma", "intelligence"],
    saves: ["wisdom", "charisma"],
    skillCount: 2,
    skillOptions: ["History", "Insight", "Medicine", "Persuasion", "Religion"],
    recommendedSkills: ["Insight", "Medicine", "Persuasion", "Religion"],
    armor: "Light and medium armor, shields",
    weapons: "Simple weapons",
    tools: "",
    equipment: [
      G("Mace", "🔨", 4),
      G("Scale mail", "🛡️", 45),
      G("Light crossbow", "🏹", 5),
      G("Crossbow bolts", "➶", 0.075, 20),
      priestsPack,
      G("Shield", "🛡️", 6),
      G("Holy symbol", "☀️", 1),
    ],
    attacks: [
      { weapon: "Mace", ability: "str", dice: "1d6", type: "Bludgeoning" },
      { weapon: "Light crossbow (80/320 ft)", ability: "dex", dice: "1d8", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 14, dexCap: 2, shield: true },
    casting: {
      ability: "wisdom",
      kind: "full",
      cantrips: [S.sacredFlame, S.guidance, S.thaumaturgy],
      spells: [S.bless, S.cureWounds, S.healingWord, S.guidingBolt],
    },
    features: [
      {
        title: "Spellcasting",
        description:
          "You cast cleric spells using Wisdom. Each day after a long rest you choose which cleric spells you have ready.",
      },
      {
        title: "Divine Domain",
        description:
          "Choose the part of your god's power you follow, such as Life (better healing) or War (extra attacks). Ask your DM which ones are allowed.",
      },
    ],
    race: "Hill Dwarf",
    background: "Acolyte",
  },
  Druid: {
    name: "Druid",
    emoji: "🌿",
    hitDie: 8,
    blurb: "A keeper of the wild who uses nature's magic, and later turns into animals.",
    priority: ["wisdom", "constitution", "dexterity", "intelligence", "charisma", "strength"],
    saves: ["intelligence", "wisdom"],
    skillCount: 2,
    skillOptions: [
      "Arcana",
      "Animal Handling",
      "Insight",
      "Medicine",
      "Nature",
      "Perception",
      "Religion",
      "Survival",
    ],
    recommendedSkills: ["Perception", "Nature", "Animal Handling", "Survival"],
    armor: "Light and medium armor, shields (druids won't wear metal)",
    weapons:
      "Clubs, daggers, darts, javelins, maces, quarterstaffs, scimitars, sickles, slings, spears",
    tools: "Herbalism kit",
    equipment: [
      G("Wooden shield", "🛡️", 6),
      G("Scimitar", "🗡️", 3),
      G("Leather armor", "🦺", 10),
      explorersPack,
      G("Druidic focus", "🌱", 1),
    ],
    attacks: [{ weapon: "Scimitar", ability: "finesse", dice: "1d6", type: "Slashing" }],
    ac: { kind: "armor", base: 11, dexCap: null, shield: true },
    casting: {
      ability: "wisdom",
      kind: "full",
      cantrips: [S.produceFlame, S.guidance],
      spells: [S.cureWounds, S.entangle, S.faerieFire, S.thunderwave],
    },
    features: [
      {
        title: "Druidic",
        description:
          "You know Druidic, the secret language of druids, and can leave hidden messages in it.",
      },
      {
        title: "Spellcasting",
        description:
          "You cast druid spells using Wisdom. Each day after a long rest you choose which druid spells you have ready.",
      },
    ],
    race: "Wood Elf",
    background: "Hermit",
  },
  Fighter: {
    name: "Fighter",
    emoji: "⚔️",
    hitDie: 10,
    blurb:
      "A trained warrior who is great with any weapon and armor. The easiest class to start with.",
    priority: ["strength", "constitution", "dexterity", "wisdom", "charisma", "intelligence"],
    saves: ["strength", "constitution"],
    skillCount: 2,
    skillOptions: [
      "Acrobatics",
      "Animal Handling",
      "Athletics",
      "History",
      "Insight",
      "Intimidation",
      "Perception",
      "Survival",
    ],
    recommendedSkills: ["Athletics", "Perception", "Intimidation", "Survival"],
    armor: "All armor, shields",
    weapons: "Simple and martial weapons",
    tools: "",
    equipment: [
      G("Chain mail", "🛡️", 55),
      G("Longsword", "⚔️", 3),
      G("Shield", "🛡️", 6),
      G("Light crossbow", "🏹", 5),
      G("Crossbow bolts", "➶", 0.075, 20),
      dungeoneersPack,
    ],
    attacks: [
      { weapon: "Longsword", ability: "str", dice: "1d8", type: "Slashing" },
      { weapon: "Light crossbow (80/320 ft)", ability: "dex", dice: "1d8", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 16, dexCap: 0, shield: true, bonus: 1 },
    features: [
      {
        title: "Fighting Style: Defense",
        description:
          "While you wear armor you get +1 to your Armor Class (already added). You can pick a different style if you like.",
      },
      {
        title: "Second Wind",
        description:
          "Once per short rest, as a bonus action, you get back 1d10 + your fighter level hit points.",
      },
    ],
    race: "Human",
    background: "Soldier",
  },
  Monk: {
    name: "Monk",
    emoji: "🥋",
    hitDie: 8,
    blurb: "A quick martial artist who fights with fists and feet, no armor needed.",
    priority: ["dexterity", "wisdom", "constitution", "strength", "intelligence", "charisma"],
    saves: ["strength", "dexterity"],
    skillCount: 2,
    skillOptions: ["Acrobatics", "Athletics", "History", "Insight", "Religion", "Stealth"],
    recommendedSkills: ["Acrobatics", "Stealth", "Insight", "Athletics"],
    armor: "None",
    weapons: "Simple weapons, shortswords",
    tools: "One musical instrument or set of artisan's tools",
    equipment: [G("Shortsword", "🗡️", 2), dungeoneersPack, G("Dart", "🎯", 0.25, 10)],
    attacks: [
      { weapon: "Unarmed strike", ability: "dex", dice: "1d4", type: "Bludgeoning" },
      { weapon: "Shortsword", ability: "dex", dice: "1d6", type: "Piercing" },
      { weapon: "Dart (20/60 ft)", ability: "dex", dice: "1d4", type: "Piercing" },
    ],
    ac: { kind: "unarmored", plus: "wisdom" },
    features: [
      {
        title: "Unarmored Defense",
        description:
          "With no armor and no shield, your Armor Class is 10 + your Dexterity modifier + your Wisdom modifier.",
      },
      {
        title: "Martial Arts",
        description:
          "Your punches deal 1d4 and can use Dexterity. When you attack with a punch or monk weapon, you can make one more punch as a bonus action.",
      },
    ],
    race: "Wood Elf",
    background: "Hermit",
  },
  Paladin: {
    name: "Paladin",
    emoji: "🛡️",
    hitDie: 10,
    blurb: "A holy knight bound by an oath. Heavy armor, strong hits, and healing hands.",
    priority: ["strength", "charisma", "constitution", "wisdom", "dexterity", "intelligence"],
    saves: ["wisdom", "charisma"],
    skillCount: 2,
    skillOptions: ["Athletics", "Insight", "Intimidation", "Medicine", "Persuasion", "Religion"],
    recommendedSkills: ["Athletics", "Persuasion", "Insight", "Intimidation"],
    armor: "All armor, shields",
    weapons: "Simple and martial weapons",
    tools: "",
    equipment: [
      G("Longsword", "⚔️", 3),
      G("Shield", "🛡️", 6),
      G("Javelin", "🗡️", 2, 5),
      priestsPack,
      G("Chain mail", "🛡️", 55),
      G("Holy symbol", "☀️", 1),
    ],
    attacks: [
      { weapon: "Longsword", ability: "str", dice: "1d8", type: "Slashing" },
      { weapon: "Javelin (30/120 ft)", ability: "str", dice: "1d6", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 16, dexCap: 0, shield: true },
    casting: {
      ability: "charisma",
      kind: "half",
      cantrips: [],
      spells: [S.bless, S.cureWounds, S.shieldOfFaith, S.divineFavor],
    },
    features: [
      {
        title: "Divine Sense",
        description:
          "As an action, sense celestials, fiends and undead within 60 feet. Uses: 1 + your Charisma modifier per long rest.",
      },
      {
        title: "Lay on Hands",
        description:
          "You have a pool of healing equal to 5 × your paladin level. Touch a creature to give it hit points from the pool. It refills on a long rest.",
      },
    ],
    race: "Half-Elf",
    background: "Noble",
  },
  Ranger: {
    name: "Ranger",
    emoji: "🏹",
    hitDie: 10,
    blurb: "A hunter and tracker of the wild, great with a bow and at finding the way.",
    priority: ["dexterity", "wisdom", "constitution", "strength", "intelligence", "charisma"],
    saves: ["strength", "dexterity"],
    skillCount: 3,
    skillOptions: [
      "Animal Handling",
      "Athletics",
      "Insight",
      "Investigation",
      "Nature",
      "Perception",
      "Stealth",
      "Survival",
    ],
    recommendedSkills: ["Perception", "Stealth", "Survival", "Nature"],
    armor: "Light and medium armor, shields",
    weapons: "Simple and martial weapons",
    tools: "",
    equipment: [
      G("Scale mail", "🛡️", 45),
      G("Shortsword", "🗡️", 2, 2),
      explorersPack,
      G("Longbow", "🏹", 2),
      G("Arrows", "➶", 0.05, 20),
    ],
    attacks: [
      { weapon: "Longbow (150/600 ft)", ability: "dex", dice: "1d8", type: "Piercing" },
      { weapon: "Shortsword", ability: "finesse", dice: "1d6", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 14, dexCap: 2, shield: false },
    casting: {
      ability: "wisdom",
      kind: "half",
      cantrips: [],
      spells: [S.huntersMark, S.cureWounds],
    },
    features: [
      {
        title: "Favored Enemy",
        description:
          "Pick a kind of creature you have studied (for example beasts or undead). You are better at tracking and remembering facts about them.",
      },
      {
        title: "Natural Explorer",
        description:
          "Pick a favorite terrain such as forest or mountains. There you travel well, don't get lost and find food easily.",
      },
    ],
    race: "Wood Elf",
    background: "Outlander",
  },
  Rogue: {
    name: "Rogue",
    emoji: "🗝️",
    hitDie: 8,
    blurb:
      "A sneaky expert. Hits hard with a surprise attack, picks locks, and is skilled at lots of things.",
    priority: ["dexterity", "constitution", "charisma", "wisdom", "intelligence", "strength"],
    saves: ["dexterity", "intelligence"],
    skillCount: 4,
    skillOptions: [
      "Acrobatics",
      "Athletics",
      "Deception",
      "Insight",
      "Intimidation",
      "Investigation",
      "Perception",
      "Performance",
      "Persuasion",
      "Sleight of Hand",
      "Stealth",
    ],
    recommendedSkills: [
      "Stealth",
      "Perception",
      "Acrobatics",
      "Deception",
      "Investigation",
      "Sleight of Hand",
    ],
    armor: "Light armor",
    weapons: "Simple weapons, hand crossbows, longswords, rapiers, shortswords",
    tools: "Thieves' tools",
    equipment: [
      G("Rapier", "🤺", 2),
      G("Shortbow", "🏹", 2),
      G("Arrows", "➶", 0.05, 20),
      burglarsPack,
      G("Leather armor", "🦺", 10),
      G("Dagger", "🗡️", 1, 2),
      G("Thieves' tools", "🗝️", 1),
    ],
    attacks: [
      { weapon: "Rapier", ability: "finesse", dice: "1d8", type: "Piercing" },
      { weapon: "Shortbow (80/320 ft)", ability: "dex", dice: "1d6", type: "Piercing" },
      { weapon: "Dagger", ability: "finesse", dice: "1d4", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 11, dexCap: null, shield: false },
    features: [
      {
        title: "Sneak Attack",
        description:
          "Once per turn, deal an extra 1d6 damage when you hit with a finesse or ranged weapon and you have advantage, or a friend is next to your target.",
      },
      {
        title: "Expertise",
        description:
          "Pick two of your skills (or one skill and thieves' tools). You add double your proficiency bonus to them.",
      },
      { title: "Thieves' Cant", description: "You know the secret slang and signs of thieves." },
    ],
    race: "Lightfoot Halfling",
    background: "Criminal",
  },
  Sorcerer: {
    name: "Sorcerer",
    emoji: "🔥",
    hitDie: 6,
    blurb:
      "Magic is in your blood. Fewer spells than a wizard, but you can bend them in powerful ways.",
    priority: ["charisma", "constitution", "dexterity", "wisdom", "intelligence", "strength"],
    saves: ["constitution", "charisma"],
    skillCount: 2,
    skillOptions: ["Arcana", "Deception", "Insight", "Intimidation", "Persuasion", "Religion"],
    recommendedSkills: ["Arcana", "Persuasion", "Insight", "Deception"],
    armor: "None",
    weapons: "Daggers, darts, slings, quarterstaffs, light crossbows",
    tools: "",
    equipment: [
      G("Light crossbow", "🏹", 5),
      G("Crossbow bolts", "➶", 0.075, 20),
      G("Component pouch", "👝", 2),
      dungeoneersPack,
      G("Dagger", "🗡️", 1, 2),
    ],
    attacks: [
      { weapon: "Light crossbow (80/320 ft)", ability: "dex", dice: "1d8", type: "Piercing" },
      { weapon: "Dagger", ability: "finesse", dice: "1d4", type: "Piercing" },
    ],
    ac: { kind: "unarmored", plus: null },
    casting: {
      ability: "charisma",
      kind: "full",
      cantrips: [S.fireBolt, S.light, S.prestidigitation, S.mageHand],
      spells: [S.magicMissile, S.shield],
    },
    features: [
      {
        title: "Spellcasting",
        description:
          "You cast sorcerer spells using Charisma. You know a set list of spells and use spell slots to cast them.",
      },
      {
        title: "Sorcerous Origin",
        description:
          "Choose where your magic comes from, such as a dragon ancestor or wild, unstable magic. Ask your DM which ones are allowed.",
      },
    ],
    race: "Tiefling",
    background: "Folk Hero",
  },
  Warlock: {
    name: "Warlock",
    emoji: "🕯️",
    hitDie: 8,
    blurb:
      "You made a deal with a powerful being. Few spells, but they come back on a short rest, and Eldritch Blast is great.",
    priority: ["charisma", "constitution", "dexterity", "wisdom", "intelligence", "strength"],
    saves: ["wisdom", "charisma"],
    skillCount: 2,
    skillOptions: [
      "Arcana",
      "Deception",
      "History",
      "Intimidation",
      "Investigation",
      "Nature",
      "Religion",
    ],
    recommendedSkills: ["Deception", "Arcana", "Intimidation", "Investigation"],
    armor: "Light armor",
    weapons: "Simple weapons",
    tools: "",
    equipment: [
      G("Light crossbow", "🏹", 5),
      G("Crossbow bolts", "➶", 0.075, 20),
      G("Component pouch", "👝", 2),
      scholarsPack,
      G("Leather armor", "🦺", 10),
      G("Dagger", "🗡️", 1, 2),
    ],
    attacks: [
      { weapon: "Light crossbow (80/320 ft)", ability: "dex", dice: "1d8", type: "Piercing" },
      { weapon: "Dagger", ability: "finesse", dice: "1d4", type: "Piercing" },
    ],
    ac: { kind: "armor", base: 11, dexCap: null, shield: false },
    casting: {
      ability: "charisma",
      kind: "pact",
      cantrips: [S.eldritchBlast, S.minorIllusion],
      spells: [S.hex, S.armorOfAgathys],
    },
    features: [
      {
        title: "Otherworldly Patron",
        description:
          "Choose who gave you your power, such as a fiend, an archfey or a great old one. Ask your DM which ones are allowed.",
      },
      {
        title: "Pact Magic",
        description:
          "You cast warlock spells using Charisma. You have few spell slots, but all of them come back after a short rest.",
      },
    ],
    race: "Tiefling",
    background: "Charlatan",
  },
  Wizard: {
    name: "Wizard",
    emoji: "📘",
    hitDie: 6,
    blurb:
      "A scholar of magic with the biggest list of spells. Fragile, but very powerful and clever.",
    priority: ["intelligence", "constitution", "dexterity", "wisdom", "charisma", "strength"],
    saves: ["intelligence", "wisdom"],
    skillCount: 2,
    skillOptions: ["Arcana", "History", "Insight", "Investigation", "Medicine", "Religion"],
    recommendedSkills: ["Arcana", "Investigation", "History", "Insight"],
    armor: "None",
    weapons: "Daggers, darts, slings, quarterstaffs, light crossbows",
    tools: "",
    equipment: [
      G("Quarterstaff", "🦯", 4),
      G("Component pouch", "👝", 2),
      scholarsPack,
      G("Spellbook", "📘", 3),
    ],
    attacks: [{ weapon: "Quarterstaff", ability: "str", dice: "1d6", type: "Bludgeoning" }],
    ac: { kind: "unarmored", plus: null },
    casting: {
      ability: "intelligence",
      kind: "full",
      cantrips: [S.fireBolt, S.mageHand, S.light],
      spells: [S.magicMissile, S.shield, S.sleep, S.mageArmor],
    },
    features: [
      {
        title: "Spellcasting",
        description:
          "You cast wizard spells using Intelligence. Your spells are written in your spellbook; each day you choose which ones you have ready.",
      },
      {
        title: "Arcane Recovery",
        description:
          "Once a day, after a short rest, you get back some used spell slots (total levels up to half your wizard level, rounded up).",
      },
    ],
    race: "High Elf",
    background: "Sage",
  },
};

export const STARTER_CLASSES = Object.keys(CLASS_TEMPLATES);

// ---------------------------------------------------------------------------
// Races
// ---------------------------------------------------------------------------
export type RaceTemplate = {
  name: string;
  speed: number;
  /** Fixed bonuses. Half-Elf also gets `flexible` +1s placed on the class's best other scores. */
  bonuses: Partial<Record<AbilityKey, number>>;
  flexible?: number;
  languages: string;
  skills?: string[];
  extraSkills?: number;
  traits: string;
  hpPerLevel?: number;
  /** Extra weapon or armor training. */
  weapons?: string;
  armor?: string;
};

const DARK =
  "Darkvision: you see in dim light within 60 feet as if it were bright, and in darkness as if it were dim.";
export const RACE_TEMPLATES: Record<string, RaceTemplate> = {
  Human: {
    name: "Human",
    speed: 30,
    bonuses: {
      strength: 1,
      dexterity: 1,
      constitution: 1,
      intelligence: 1,
      wisdom: 1,
      charisma: 1,
    },
    languages: "Common, one more of your choice",
    traits: "Humans are adaptable: +1 to every ability score.",
  },
  Elf: {
    name: "Elf",
    speed: 30,
    bonuses: { dexterity: 2 },
    languages: "Common, Elvish",
    skills: ["Perception"],
    traits: `${DARK} Keen Senses: you are trained in Perception. Fey Ancestry: magic can't put you to sleep. Trance: 4 hours of meditation is your rest.`,
  },
  "High Elf": {
    name: "High Elf",
    speed: 30,
    bonuses: { dexterity: 2, intelligence: 1 },
    languages: "Common, Elvish, one more of your choice",
    skills: ["Perception"],
    weapons: "Longsword, shortsword, shortbow, longbow",
    traits: `${DARK} Keen Senses: trained in Perception. Fey Ancestry: magic can't put you to sleep. Cantrip: you know one wizard cantrip.`,
  },
  "Wood Elf": {
    name: "Wood Elf",
    speed: 35,
    bonuses: { dexterity: 2, wisdom: 1 },
    languages: "Common, Elvish",
    skills: ["Perception"],
    weapons: "Longsword, shortsword, shortbow, longbow",
    traits: `${DARK} Keen Senses: trained in Perception. Fleet of Foot: speed 35. Mask of the Wild: you can hide in light rain, leaves or mist.`,
  },
  Drow: {
    name: "Drow",
    speed: 30,
    bonuses: { dexterity: 2, charisma: 1 },
    languages: "Common, Elvish",
    skills: ["Perception"],
    weapons: "Rapier, shortsword, hand crossbow",
    traits:
      "Superior Darkvision (120 feet). Sunlight Sensitivity: disadvantage on attacks and sight checks in direct sunlight. Drow Magic: you know Dancing Lights.",
  },
  "Half-Elf": {
    name: "Half-Elf",
    speed: 30,
    bonuses: { charisma: 2 },
    flexible: 2,
    languages: "Common, Elvish, one more of your choice",
    extraSkills: 2,
    traits: `${DARK} Fey Ancestry: magic can't put you to sleep. Skill Versatility: you are trained in two extra skills.`,
  },
  Dwarf: {
    name: "Dwarf",
    speed: 25,
    bonuses: { constitution: 2 },
    languages: "Common, Dwarvish",
    weapons: "Battleaxe, handaxe, light hammer, warhammer",
    traits: `${DARK} Dwarven Resilience: advantage on saves against poison, and resistance to poison damage. Heavy armor doesn't slow you down.`,
  },
  "Hill Dwarf": {
    name: "Hill Dwarf",
    speed: 25,
    bonuses: { constitution: 2, wisdom: 1 },
    languages: "Common, Dwarvish",
    hpPerLevel: 1,
    weapons: "Battleaxe, handaxe, light hammer, warhammer",
    traits: `${DARK} Dwarven Resilience: advantage on saves against poison, resistance to poison damage. Dwarven Toughness: +1 hit point per level (already added).`,
  },
  "Mountain Dwarf": {
    name: "Mountain Dwarf",
    speed: 25,
    bonuses: { constitution: 2, strength: 2 },
    languages: "Common, Dwarvish",
    armor: "Light and medium armor",
    weapons: "Battleaxe, handaxe, light hammer, warhammer",
    traits: `${DARK} Dwarven Resilience: advantage on saves against poison, resistance to poison damage. Trained in light and medium armor.`,
  },
  Halfling: {
    name: "Halfling",
    speed: 25,
    bonuses: { dexterity: 2 },
    languages: "Common, Halfling",
    traits:
      "Lucky: when you roll a 1 on an attack, check or save, roll again. Brave: advantage on saves against being frightened. Nimble: you can move through bigger creatures' spaces.",
  },
  "Lightfoot Halfling": {
    name: "Lightfoot Halfling",
    speed: 25,
    bonuses: { dexterity: 2, charisma: 1 },
    languages: "Common, Halfling",
    traits:
      "Lucky: reroll a 1 on attacks, checks and saves. Brave: advantage against being frightened. Naturally Stealthy: you can hide behind a creature bigger than you.",
  },
  "Stout Halfling": {
    name: "Stout Halfling",
    speed: 25,
    bonuses: { dexterity: 2, constitution: 1 },
    languages: "Common, Halfling",
    traits:
      "Lucky: reroll a 1 on attacks, checks and saves. Brave: advantage against being frightened. Stout Resilience: advantage on saves against poison, resistance to poison damage.",
  },
  Gnome: {
    name: "Gnome",
    speed: 25,
    bonuses: { intelligence: 2 },
    languages: "Common, Gnomish",
    traits: `${DARK} Gnome Cunning: advantage on Intelligence, Wisdom and Charisma saves against magic.`,
  },
  "Rock Gnome": {
    name: "Rock Gnome",
    speed: 25,
    bonuses: { intelligence: 2, constitution: 1 },
    languages: "Common, Gnomish",
    traits: `${DARK} Gnome Cunning: advantage on mental saves against magic. Tinker: you can build tiny clockwork toys.`,
  },
  "Forest Gnome": {
    name: "Forest Gnome",
    speed: 25,
    bonuses: { intelligence: 2, dexterity: 1 },
    languages: "Common, Gnomish",
    traits: `${DARK} Gnome Cunning: advantage on mental saves against magic. You know Minor Illusion and can talk to small animals.`,
  },
  "Half-Orc": {
    name: "Half-Orc",
    speed: 30,
    bonuses: { strength: 2, constitution: 1 },
    languages: "Common, Orc",
    skills: ["Intimidation"],
    traits: `${DARK} Menacing: trained in Intimidation. Relentless Endurance: once per long rest, drop to 1 hit point instead of 0. Savage Attacks: extra damage die on a critical hit with a weapon.`,
  },
  Tiefling: {
    name: "Tiefling",
    speed: 30,
    bonuses: { charisma: 2, intelligence: 1 },
    languages: "Common, Infernal",
    traits: `${DARK} Hellish Resistance: resistance to fire damage. Infernal Legacy: you know the Thaumaturgy cantrip.`,
  },
  Dragonborn: {
    name: "Dragonborn",
    speed: 30,
    bonuses: { strength: 2, charisma: 1 },
    languages: "Common, Draconic",
    traits:
      "Draconic Ancestry: choose a dragon color. Breath Weapon: once per short rest, breathe energy for 2d6 damage (Dexterity or Constitution save for half). Resistance to that damage type.",
  },
};

// ---------------------------------------------------------------------------
// Backgrounds
// ---------------------------------------------------------------------------
export type BackgroundTemplate = {
  name: string;
  skills: string[];
  tools: string;
  languages: number;
  gold: number;
  feature: string;
};
export const BACKGROUND_TEMPLATES: Record<string, BackgroundTemplate> = {
  Acolyte: {
    name: "Acolyte",
    skills: ["Insight", "Religion"],
    tools: "",
    languages: 2,
    gold: 15,
    feature:
      "Shelter of the Faithful: temples of your faith give you and your friends free healing and a place to stay.",
  },
  Charlatan: {
    name: "Charlatan",
    skills: ["Deception", "Sleight of Hand"],
    tools: "Disguise kit, forgery kit",
    languages: 0,
    gold: 15,
    feature: "False Identity: you have a second identity with papers and contacts.",
  },
  Criminal: {
    name: "Criminal",
    skills: ["Deception", "Stealth"],
    tools: "Thieves' tools, one gaming set",
    languages: 0,
    gold: 15,
    feature: "Criminal Contact: you know someone who links you to a network of criminals.",
  },
  Entertainer: {
    name: "Entertainer",
    skills: ["Acrobatics", "Performance"],
    tools: "Disguise kit, one musical instrument",
    languages: 0,
    gold: 15,
    feature:
      "By Popular Demand: you can always find a place to perform and get free food and a bed for it.",
  },
  "Folk Hero": {
    name: "Folk Hero",
    skills: ["Animal Handling", "Survival"],
    tools: "One set of artisan's tools, land vehicles",
    languages: 0,
    gold: 10,
    feature: "Rustic Hospitality: common folk will hide and help you.",
  },
  "Guild Artisan": {
    name: "Guild Artisan",
    skills: ["Insight", "Persuasion"],
    tools: "One set of artisan's tools",
    languages: 1,
    gold: 15,
    feature: "Guild Membership: your guild gives you food, a bed and help when needed.",
  },
  Hermit: {
    name: "Hermit",
    skills: ["Medicine", "Religion"],
    tools: "Herbalism kit",
    languages: 1,
    gold: 5,
    feature: "Discovery: in your time alone you learned a great secret. Work it out with your DM.",
  },
  Noble: {
    name: "Noble",
    skills: ["History", "Persuasion"],
    tools: "One gaming set",
    languages: 1,
    gold: 25,
    feature: "Position of Privilege: people treat you well and high society welcomes you.",
  },
  Outlander: {
    name: "Outlander",
    skills: ["Athletics", "Survival"],
    tools: "One musical instrument",
    languages: 1,
    gold: 10,
    feature:
      "Wanderer: you never get lost in the wild and can find food and water for up to five people.",
  },
  Sage: {
    name: "Sage",
    skills: ["Arcana", "History"],
    tools: "",
    languages: 2,
    gold: 10,
    feature: "Researcher: if you don't know something, you usually know where to find it.",
  },
  Sailor: {
    name: "Sailor",
    skills: ["Athletics", "Perception"],
    tools: "Navigator's tools, water vehicles",
    languages: 0,
    gold: 10,
    feature: "Ship's Passage: you can get free passage on a ship for you and your friends.",
  },
  Soldier: {
    name: "Soldier",
    skills: ["Athletics", "Intimidation"],
    tools: "One gaming set, land vehicles",
    languages: 0,
    gold: 10,
    feature: "Military Rank: soldiers of your old army still respect your rank.",
  },
  Urchin: {
    name: "Urchin",
    skills: ["Sleight of Hand", "Stealth"],
    tools: "Disguise kit, thieves' tools",
    languages: 0,
    gold: 10,
    feature: "City Secrets: you know the hidden paths through cities and move twice as fast there.",
  },
};

// ---------------------------------------------------------------------------
// Spell slots
// ---------------------------------------------------------------------------
const FULL_SLOTS: number[][] = [
  [],
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
const HALF_SLOTS: number[][] = [
  [],
  [],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];

/** Spell slots for a class at a level, as the sheet stores them: {"1": 2, "2": 1}. */
export function slotsFor(kind: CasterKind, level: number): Record<string, number> {
  const lvl = Math.max(1, Math.min(20, Math.floor(level) || 1));
  if (kind === "pact") {
    const count = lvl === 1 ? 1 : lvl <= 10 ? 2 : lvl <= 16 ? 3 : 4;
    const slotLevel = Math.min(5, Math.ceil(lvl / 2));
    return { [String(slotLevel)]: count };
  }
  const row = (kind === "full" ? FULL_SLOTS : HALF_SLOTS)[lvl];
  const out: Record<string, number> = {};
  row.forEach((n, i) => {
    out[String(i + 1)] = n;
  });
  return out;
}

/** Find the starter template for a class name typed in any case ("war cleric" → Cleric). */
export function findClassTemplate(text: string | null | undefined): ClassTemplate | null {
  if (!text) return null;
  const t = String(text).toLowerCase();
  const name = STARTER_CLASSES.find((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(t));
  return name ? CLASS_TEMPLATES[name] : null;
}

export function findRaceTemplate(text: string | null | undefined): RaceTemplate | null {
  if (!text) return null;
  const t = String(text).trim().toLowerCase();
  const exact = Object.keys(RACE_TEMPLATES).find((r) => r.toLowerCase() === t);
  if (exact) return RACE_TEMPLATES[exact];
  // "Human (Variant)" or "high elf wizard": longest name that appears wins.
  const hit = Object.keys(RACE_TEMPLATES)
    .sort((a, b) => b.length - a.length)
    .find((r) => t.includes(r.toLowerCase()));
  return hit ? RACE_TEMPLATES[hit] : null;
}

export function findBackgroundTemplate(text: string | null | undefined): BackgroundTemplate | null {
  if (!text) return null;
  const t = String(text).trim().toLowerCase();
  const hit = Object.keys(BACKGROUND_TEMPLATES).find((b) => b.toLowerCase() === t);
  return hit ? BACKGROUND_TEMPLATES[hit] : null;
}
