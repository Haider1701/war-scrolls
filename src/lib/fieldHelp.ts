// Plain-word help for every box on the character sheet, shown behind a small "?".
// Written for someone at their first game: what it is, and when you use it.

export type HelpEntry = { title: string; text: string; example?: string };

export const FIELD_HELP = {
  name: { title: "Name", text: "What everyone at the table calls your character." },
  subtitle: {
    title: "Subtitle",
    text: "A short title or nickname, just for flavour. It doesn't change any numbers.",
  },
  class_level: {
    title: "Class & level",
    text: "Your class is your job in the party (Fighter, Wizard, Rogue…). Your level is how experienced you are. Everyone starts at level 1 unless the DM says otherwise.",
    example: 'Write it like "Cleric 1" or "War Cleric 3".',
  },
  class_level_2: {
    title: "Second class",
    text: "Only if you mix two classes (called multiclassing). New players can leave this empty.",
  },
  race: {
    title: "Race",
    text: "Your character's people, like Human, Elf or Dwarf. It adds to some ability scores and gives small powers, like seeing in the dark.",
  },
  alignment: {
    title: "Alignment",
    text: "A rough guide to how your character behaves: good or evil, rule-follower or free spirit. It's for roleplay; it doesn't change any numbers.",
  },
  background: {
    title: "Background",
    text: "What your character did before adventuring, like Soldier or Acolyte. It gives you two trained skills, maybe a tool or language, and a little starting gold.",
  },
  scores: {
    title: "Ability scores",
    text: "Six numbers that say what your character is good at. 10 is average, 15 is very good, 8 is weak. The big +/- number is the modifier: that's what you actually add to dice rolls.",
  },
  standard_array: {
    title: "The standard set",
    text: "A fair, ready-made set of scores: 15, 14, 13, 12, 10 and 8. You put each one on a different ability. We put the best ones where your class needs them.",
  },
  score_methods: {
    title: "Ways to pick scores",
    text: "Standard set: use 15, 14, 13, 12, 10 and 8 once each. Point buy: every score 8 to 15, spending up to 27 points. Roll all 6: one tap rolls 4d6 six times and drops the lowest die, and you place each roll. Type my own: for real dice at the table, 3 to 18. After your race's bonus a new character's scores stop at 20.",
  },
  quick_stats: {
    title: "Quick stats",
    text: "Fill all six scores in one go. Roll all 6: the app rolls 4d6 six times and drops the lowest die each time; you get one set per character. Standard set: 15, 14, 13, 12, 10 and 8. Either way the best numbers go where your class needs them, your race's bonus is added, and you can swap any two. Only for levels 1 to 3, before score increases start.",
  },
  strength: {
    title: "Strength (STR)",
    text: "Muscle. Hitting with heavy weapons, lifting, climbing, jumping and grappling.",
  },
  dexterity: {
    title: "Dexterity (DEX)",
    text: "Speed and balance. Bows, light weapons, sneaking, dodging. It also helps your Armor Class and who goes first in a fight.",
  },
  constitution: {
    title: "Constitution (CON)",
    text: "Toughness. It adds to your hit points every level and helps you keep a spell going when you get hit.",
  },
  intelligence: {
    title: "Intelligence (INT)",
    text: "Memory and reasoning. Wizards cast spells with it. Also history, magic lore and investigating clues.",
  },
  wisdom: {
    title: "Wisdom (WIS)",
    text: "Awareness and good sense. Clerics, Druids and Rangers cast with it. Also noticing things, reading people and survival.",
  },
  charisma: {
    title: "Charisma (CHA)",
    text: "Force of personality. Bards, Sorcerers, Warlocks and Paladins cast with it. Also persuading, lying and performing.",
  },
  modifier: {
    title: "Modifier",
    text: "The number you add to a d20 roll. It comes from the score: 10–11 is +0, 12–13 is +1, 14–15 is +2, and so on. 8–9 is −1.",
  },
  hp: {
    title: "Hit points (HP)",
    text: "How much damage you can take. When it hits 0 you fall unconscious and start making death saves. The first number is what you have now, the second is your maximum.",
    example: "✨ Auto works out the usual maximum from your class, level and Constitution.",
  },
  ac: {
    title: "Armor Class (AC)",
    text: "How hard you are to hit. An enemy must roll this number or higher to hit you. Armor, a shield and Dexterity raise it.",
    example: "No armor is 10 + your DEX modifier.",
  },
  speed: {
    title: "Speed",
    text: "How far you can move on your turn, in feet. Most characters have 30. One square on a battle map is 5 feet.",
  },
  initiative: {
    title: "Initiative",
    text: "Decides turn order when a fight starts. Everyone rolls a d20 and adds this. It's usually your Dexterity modifier.",
  },
  proficiency: {
    title: "Proficiency bonus",
    text: "A bonus you add to anything you're trained in: your skills, saving throws, weapons and spells. It's +2 at levels 1–4 and grows as you level up.",
  },
  passive_perception: {
    title: "Passive Perception",
    text: "How much you notice without trying. The DM compares it against hidden things, like a trap or a sneaking enemy. It's 10 + your Perception bonus.",
  },
  hit_dice: {
    title: "Hit dice",
    text: "Dice you can spend on a short rest to heal. You get one per level. The size comes from your class, like d10 for a Fighter.",
  },
  saves: {
    title: "Saving throws",
    text: "A roll to resist something bad, like poison, a fireball or a spell on your mind. The DM says which ability to roll. A filled dot means you're trained in it and add your proficiency bonus.",
  },
  skills: {
    title: "Skills",
    text: "Things you can try outside a fight, like climbing (Athletics), sneaking (Stealth) or spotting something (Perception). Roll a d20 and add the number shown. A filled dot means you're trained and get your proficiency bonus.",
    example: "Tap the dot to mark a skill you're trained in.",
  },
  attacks: {
    title: "Attacks",
    text: "Your weapons and attack cantrips. On your turn, roll a d20 and add the attack bonus. If it equals or beats the enemy's AC, you hit and roll the damage.",
  },
  attack_bonus: {
    title: "Attack bonus",
    text: "What you add to a d20 when you attack. Usually your STR (or DEX for bows and light weapons) modifier plus your proficiency bonus.",
  },
  damage: {
    title: "Damage",
    text: 'The dice you roll when you hit, plus the same ability modifier. "1d8+3" means roll one eight-sided die and add 3.',
  },
  damage_type: {
    title: "Damage type",
    text: "Slashing, piercing, fire and so on. Some monsters resist or are weak to certain types.",
  },
  languages: {
    title: "Languages",
    text: "The languages you can speak, read and write. Almost everyone knows Common.",
  },
  armor_prof: {
    title: "Armor training",
    text: "The armor you can wear properly. Wearing armor you're not trained in makes you clumsy and stops you casting spells.",
  },
  weapons_prof: {
    title: "Weapon training",
    text: "Weapons you're trained with. You only add your proficiency bonus to attacks with these.",
  },
  tools_prof: {
    title: "Tools",
    text: "Tool kits you know how to use, like thieves' tools or a lute. You add your proficiency bonus when you use them.",
  },
  spell_ability: {
    title: "Spellcasting ability",
    text: "The ability your magic comes from. Wizards use Intelligence; Clerics, Druids and Rangers use Wisdom; Bards, Sorcerers, Warlocks and Paladins use Charisma.",
  },
  spell_dc: {
    title: "Spell save DC",
    text: "The number an enemy must roll to resist your spell. It's 8 + your proficiency bonus + your spellcasting modifier.",
  },
  spell_attack: {
    title: "Spell attack bonus",
    text: "What you add to a d20 when a spell asks you to make an attack, like Fire Bolt. It's your proficiency bonus + your spellcasting modifier.",
  },
  spell_slots: {
    title: "Spell slots",
    text: "How many levelled spells you can cast before a long rest. Casting a level 1 spell uses a level 1 slot. Cantrips (level 0) don't use slots, so you can cast them all day.",
  },
  cantrip: {
    title: "Cantrips",
    text: "Small spells you can cast as often as you like. They never use a spell slot.",
  },
  concentration: {
    title: "Concentration",
    text: "Some spells last only while you focus on them. You can focus on one at a time, and if you take damage you roll a Constitution save to keep it going.",
  },
  ritual: {
    title: "Ritual",
    text: "A spell you can cast slowly (10 extra minutes) without using a spell slot.",
  },
  features: {
    title: "Features",
    text: "Special things your class and background let you do, like a Fighter's Second Wind. Read them once; they're easy to forget.",
  },
  racial_traits: {
    title: "Racial traits",
    text: "Small powers from your race, like seeing in the dark or resisting poison.",
  },
  equipment: {
    title: "Equipment",
    text: "Everything you carry. Your class and background give you a starting kit.",
  },
  gold: { title: "Gold", text: "Your money. 1 gold piece (gp) = 10 silver = 100 copper." },
} satisfies Record<string, HelpEntry>;

export type HelpKey = keyof typeof FIELD_HELP;

/** What each skill is used for, in a few words. */
export const SKILL_HELP: Record<string, string> = {
  Acrobatics: "Balancing, tumbling, staying on your feet.",
  "Animal Handling": "Calming or controlling animals.",
  Arcana: "Knowing about magic and magical things.",
  Athletics: "Climbing, jumping, swimming, wrestling.",
  Deception: "Lying convincingly.",
  History: "Remembering past events, kingdoms and wars.",
  Insight: "Telling if someone is lying or what they want.",
  Intimidation: "Scaring someone into doing what you want.",
  Investigation: "Searching for clues and working things out.",
  Medicine: "Stabilizing the dying, spotting illness.",
  Nature: "Knowing plants, animals and weather.",
  Perception: "Spotting, hearing or noticing things.",
  Performance: "Music, dance, acting, storytelling.",
  Persuasion: "Convincing someone politely.",
  Religion: "Knowing gods, rites and holy symbols.",
  "Sleight of Hand": "Pickpocketing, hiding small things, tricks with your hands.",
  Stealth: "Moving quietly and hiding.",
  Survival: "Tracking, hunting, finding your way in the wild.",
};

export function helpFor(key: HelpKey): HelpEntry {
  return FIELD_HELP[key];
}
