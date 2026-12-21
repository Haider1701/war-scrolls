import { BACKUP_APP, BACKUP_VERSION, type Backup } from "./characterBackup";
import { SAVE_LIST, SKILL_LIST, abilityMod } from "./types";

const SCORES = {
  strength: 16,
  dexterity: 10,
  constitution: 14,
  intelligence: 10,
  wisdom: 15,
  charisma: 12,
};
const PROF = 2;
const PROF_SAVES = ["Wisdom", "Charisma"];
const PROF_SKILLS = ["Athletics", "Intimidation", "Religion", "Insight"];

function sampleSkills() {
  const row = (name: string, kind: "save" | "skill", ability: string, prof: boolean) => ({
    name,
    kind,
    proficient: prof,
    modifier: abilityMod(SCORES[ability as keyof typeof SCORES] ?? 10) + (prof ? PROF : 0),
  });
  return [
    ...SAVE_LIST.map((s) => row(s.name, "save", s.ability, PROF_SAVES.includes(s.name))),
    ...SKILL_LIST.map((s) => row(s.name, "skill", s.ability, PROF_SKILLS.includes(s.name))),
  ];
}

/**
 * A ready-to-play sample: Sir Johnathen, a level 1 War Cleric. New players can
 * start from him to see how a filled-in journal looks, then edit or delete him.
 * Restored through the same safe path as a backup file.
 */
export const SAMPLE_CHARACTER: Backup = {
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  exported_at: "",
  character: {
    character_type: "player",
    name: "Sir Johnathen",
    subtitle: "Shield of the Dawn",
    class_level: "War Cleric 1",
    race: "Human",
    alignment: "Lawful Good",
    background: "Soldier",
    proficiency_bonus: 2,
    passive_perception: 12,
    hp_current: 10,
    hp_max: 10,
    armor_class: 18,
    speed: 30,
    initiative: 0,
    hit_dice: "1d8",
    languages: "Common, Dwarvish",
    armor_prof: "Light, medium and heavy armour, shields",
    weapons_prof: "Simple and martial weapons",
    tools_prof: "Dice set, land vehicles",
    character_quote: "Steel in one hand, faith in the other.",
    backstory:
      "Johnathen marched for ten years as a shield-bearer before a battle he should not have survived. He woke in a field temple with the morning sun on his face and a voice telling him the war was not over. Now he fights for the god of just battles, guarding those who cannot guard themselves.",
    features: [
      {
        title: "Spellcasting",
        description:
          "You prepare cleric spells each day using Wisdom. Your spell save DC is 12 and your spell attack bonus is +4.",
      },
      {
        title: "War Priest",
        description:
          "When you take the Attack action, you can make one more weapon attack as a bonus action. You can do this a number of times equal to your Wisdom modifier (2), and get them back on a long rest.",
      },
      {
        title: "Bonus proficiencies",
        description: "The War domain gives you martial weapons and heavy armour.",
      },
    ],
    goals: "Find the commander who left his company to die.",
    combat_notes: "Open with Bless on the front line. Use War Priest for an extra warhammer swing.",
  },
  ability_scores: { ...SCORES },
  skills: sampleSkills(),
  attacks: [
    {
      weapon_name: "Warhammer",
      attack_bonus: "+5",
      damage_dice: "1d8+3",
      damage_type: "Bludgeoning",
    },
    { weapon_name: "Javelin", attack_bonus: "+5", damage_dice: "1d6+3", damage_type: "Piercing" },
  ],
  spell_meta: {
    spellcasting_ability: "Wisdom",
    spell_save_dc: 12,
    spell_attack_bonus: 4,
    slot_counts: { "1": 2 },
    slots_used: {},
  },
  spells: [
    {
      spell_level: 0,
      name: "Sacred Flame",
      school: "Evocation",
      casting_time: "1 action",
      range: "60 feet",
      components: "V, S",
      duration: "Instant",
      description:
        "Holy fire falls on a creature you can see. It makes a Dexterity save or takes 1d8 radiant damage.",
      upcast_note: "",
    },
    {
      spell_level: 0,
      name: "Guidance",
      school: "Divination",
      casting_time: "1 action",
      range: "Touch",
      components: "V, S",
      duration: "Concentration, up to 1 minute",
      description: "A willing creature adds 1d4 to one ability check of its choice.",
      upcast_note: "",
    },
    {
      spell_level: 0,
      name: "Light",
      school: "Evocation",
      casting_time: "1 action",
      range: "Touch",
      components: "V, M",
      duration: "1 hour",
      description: "An object you touch shines bright light in a 20-foot radius.",
      upcast_note: "",
    },
    {
      spell_level: 1,
      name: "Bless",
      school: "Enchantment",
      casting_time: "1 action",
      range: "30 feet",
      components: "V, S, M",
      duration: "Concentration, up to 1 minute",
      description: "Up to three creatures add 1d4 to attack rolls and saving throws.",
      upcast_note: "One more creature per slot level above 1st.",
    },
    {
      spell_level: 1,
      name: "Cure Wounds",
      school: "Evocation",
      casting_time: "1 action",
      range: "Touch",
      components: "V, S",
      duration: "Instant",
      description: "A creature you touch regains 1d8 + your Wisdom modifier hit points.",
      upcast_note: "One more d8 per slot level above 1st.",
    },
    {
      spell_level: 1,
      name: "Divine Favor",
      school: "Evocation",
      casting_time: "1 bonus action",
      range: "Self",
      components: "V, S",
      duration: "Concentration, up to 1 minute",
      description: "Your weapon attacks deal an extra 1d4 radiant damage. (War domain spell.)",
      upcast_note: "",
    },
    {
      spell_level: 1,
      name: "Shield of Faith",
      school: "Abjuration",
      casting_time: "1 bonus action",
      range: "60 feet",
      components: "V, S, M",
      duration: "Concentration, up to 10 minutes",
      description: "A creature gets +2 to its Armour Class. (War domain spell.)",
      upcast_note: "",
    },
    {
      spell_level: 1,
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
  ],
  sessions: [],
  npcs: [
    {
      name: "Sister Maren",
      role: "Temple healer",
      description: "Found Johnathen on the battlefield and nursed him back to health.",
      disposition: "ally",
      emoji_icon: "🕯️",
      _id: null,
      _session_id: null,
    },
  ],
  equipment: [
    { name: "Chain mail", emoji_icon: "🛡️", quantity: 1, weight: 55 },
    { name: "Shield with holy symbol", emoji_icon: "☀️", quantity: 1, weight: 6 },
    { name: "Warhammer", emoji_icon: "🔨", quantity: 1, weight: 2 },
    { name: "Javelin", emoji_icon: "🗡️", quantity: 2, weight: 2 },
    { name: "Priest's pack", emoji_icon: "🎒", quantity: 1, weight: 24 },
  ],
  currency: { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 },
  traits: {
    personality: "Calm under pressure; jokes only when things look worst.",
    ideal: "Protection. The strong should shield the weak.",
    bond: "Every soldier from his old company, living or dead.",
    flaw: "Can't walk away from a fight he thinks is unjust.",
  },
  free_notes: {
    content:
      "This is a sample character. Edit anything you like, or delete him from the character list when you're ready to make your own.",
  },
  npc_relationships: [],
};
