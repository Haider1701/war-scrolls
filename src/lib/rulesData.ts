/**
 * A short rules reference for the table, in plain words. Covers the rules
 * people look up most during play (5e basic rules). Conditions come from the
 * party screen's list so both stay the same.
 */
export type RuleEntry = { id: string; title: string; group: string; text: string; tags?: string[] };

export const RULES: RuleEntry[] = [
  // Actions in combat
  {
    id: "attack",
    group: "Actions",
    title: "Attack",
    text: "Make one melee or ranged attack (more if you have Extra Attack). Roll d20 + ability modifier + proficiency bonus against the target's AC.",
  },
  {
    id: "cast-a-spell",
    group: "Actions",
    title: "Cast a Spell",
    text: "Cast a spell with a casting time of 1 action. A spell cast as a bonus action means the only other spell you can cast that turn is a cantrip with a casting time of 1 action.",
  },
  {
    id: "dash",
    group: "Actions",
    title: "Dash",
    text: "Gain extra movement equal to your speed for this turn.",
  },
  {
    id: "disengage",
    group: "Actions",
    title: "Disengage",
    text: "Your movement doesn't provoke opportunity attacks for the rest of the turn.",
  },
  {
    id: "dodge",
    group: "Actions",
    title: "Dodge",
    text: "Until your next turn, attacks against you have disadvantage if you can see the attacker, and you make Dexterity saves with advantage. Lost if you're incapacitated or your speed drops to 0.",
  },
  {
    id: "help",
    group: "Actions",
    title: "Help",
    text: "Give an ally advantage on their next ability check for a task you help with, or on their next attack against a creature within 5 feet of you, before your next turn.",
  },
  {
    id: "hide",
    group: "Actions",
    title: "Hide",
    text: "Make a Dexterity (Stealth) check to hide. You can't hide from a creature that can see you clearly.",
  },
  {
    id: "ready",
    group: "Actions",
    title: "Ready",
    text: "Choose a trigger and an action. When the trigger happens before your next turn, you can use your reaction to act. A readied spell needs concentration until it's released.",
  },
  {
    id: "search",
    group: "Actions",
    title: "Search",
    text: "Look for something. The DM may ask for a Wisdom (Perception) or Intelligence (Investigation) check.",
  },
  {
    id: "use-object",
    group: "Actions",
    title: "Use an Object",
    text: "Interact with a second object or use one that needs your action, like drinking a potion (some tables allow potions as a bonus action).",
  },
  {
    id: "bonus-action",
    group: "Actions",
    title: "Bonus action",
    text: "You get one only when a feature, spell or ability says so. One per turn, and you choose when to take it during your turn.",
  },
  {
    id: "reaction",
    group: "Actions",
    title: "Reaction",
    text: "One per round, used in response to a trigger, even on someone else's turn. It comes back at the start of your turn.",
  },
  {
    id: "free-interaction",
    group: "Actions",
    title: "Object interaction",
    text: "Once on your turn you can handle one object for free as part of moving or acting: draw a sword, open a door, pick up a dropped item.",
  },
  // Combat rules
  {
    id: "opportunity",
    group: "Combat",
    title: "Opportunity attack",
    text: "When a hostile creature you can see moves out of your reach, you can use your reaction to make one melee attack against it. Teleporting or being moved without using movement doesn't provoke.",
  },
  {
    id: "advantage",
    group: "Combat",
    title: "Advantage and disadvantage",
    text: "Roll two d20s and take the higher (advantage) or lower (disadvantage). If you have both, they cancel out and you roll one d20, however many sources there are.",
  },
  {
    id: "cover",
    group: "Combat",
    title: "Cover",
    text: "Half cover: +2 to AC and Dexterity saves. Three-quarters cover: +5. Total cover: can't be targeted directly by an attack or spell.",
    tags: ["half cover", "three quarters"],
  },
  {
    id: "critical",
    group: "Combat",
    title: "Critical hit",
    text: "A natural 20 on an attack roll always hits and is a critical hit: roll all the attack's damage dice twice and add modifiers once. A natural 1 always misses.",
  },
  {
    id: "initiative",
    group: "Combat",
    title: "Initiative",
    text: "At the start of a fight everyone rolls d20 + Dexterity modifier. Turns go from highest to lowest each round. A round is about 6 seconds.",
  },
  {
    id: "surprise",
    group: "Combat",
    title: "Surprise",
    text: "A creature that didn't notice a threat at the start of combat is surprised: it can't move or take actions on its first turn, and can't take reactions until that turn ends.",
  },
  {
    id: "two-weapon",
    group: "Combat",
    title: "Two-weapon fighting",
    text: "When you attack with a light melee weapon in one hand, you can use a bonus action to attack with a different light melee weapon in the other. Don't add your ability modifier to the bonus attack's damage unless it's negative.",
  },
  {
    id: "grapple",
    group: "Combat",
    title: "Grappling",
    text: "Replace one attack: Strength (Athletics) against the target's Athletics or Acrobatics. On a win the target is grappled (speed 0). It escapes with an action and a contest. The target can be at most one size larger than you.",
  },
  {
    id: "shove",
    group: "Combat",
    title: "Shoving",
    text: "Replace one attack: Strength (Athletics) against the target's Athletics or Acrobatics. On a win, knock it prone or push it 5 feet away.",
  },
  {
    id: "ranged-close",
    group: "Combat",
    title: "Ranged attacks in close combat",
    text: "You have disadvantage on a ranged attack roll if a hostile creature that can see you and isn't incapacitated is within 5 feet of you. Shooting past normal range also gives disadvantage.",
  },
  {
    id: "unseen",
    group: "Combat",
    title: "Unseen attackers and targets",
    text: "Attacking a target you can't see gives disadvantage. If a target can't see you, you attack it with advantage.",
  },
  {
    id: "mounted",
    group: "Combat",
    title: "Mounted combat",
    text: "Mounting or dismounting costs half your speed. A controlled mount moves on your turn and can only Dash, Disengage or Dodge. An independent mount keeps its own initiative and acts as it likes.",
  },
  {
    id: "underwater",
    group: "Combat",
    title: "Underwater combat",
    text: "Melee weapon attacks have disadvantage unless you have a swim speed or use a dagger, javelin, shortsword, spear or trident. Ranged weapon attacks miss past normal range and have disadvantage within it, except crossbows, nets and thrown weapons like javelins.",
  },
  // Hit points and dying
  {
    id: "death-saves",
    group: "Hit points",
    title: "Death saving throws",
    text: "At 0 HP, roll a d20 at the start of each of your turns. 10 or higher is a success, below 10 a failure. Three successes and you're stable; three failures and you die. A natural 20 brings you back with 1 HP. A natural 1 counts as two failures. Taking damage at 0 HP is a failure (two on a critical).",
  },
  {
    id: "instant-death",
    group: "Hit points",
    title: "Instant death",
    text: "If damage drops you to 0 and the damage left over is at least your hit point maximum, you die outright.",
  },
  {
    id: "stabilize",
    group: "Hit points",
    title: "Stabilizing a creature",
    text: "Use an action to make a DC 10 Wisdom (Medicine) check on a creature at 0 HP. On a success it's stable: no more death saves, and it wakes with 1 HP after 1d4 hours.",
  },
  {
    id: "temp-hp",
    group: "Hit points",
    title: "Temporary hit points",
    text: "A buffer that's lost first. They don't stack: when you get new ones, choose to keep the old or take the new. Healing doesn't restore them.",
  },
  {
    id: "concentration",
    group: "Spells",
    title: "Concentration",
    text: "You can concentrate on one spell at a time. When you take damage, make a Constitution save with DC 10 or half the damage, whichever is higher. You also lose it when you're incapacitated or killed, or cast another concentration spell.",
  },
  {
    id: "components",
    group: "Spells",
    title: "Spell components",
    text: "V: you must speak. S: you need a free hand to gesture. M: you need the material, or a focus or component pouch in place of materials that have no cost.",
  },
  {
    id: "spell-save",
    group: "Spells",
    title: "Spell save DC and attack",
    text: "Save DC = 8 + proficiency bonus + spellcasting modifier. Spell attack bonus = proficiency bonus + spellcasting modifier.",
  },
  {
    id: "ritual",
    group: "Spells",
    title: "Ritual casting",
    text: "A spell with the ritual tag can be cast 10 minutes slower without using a spell slot, if your class allows rituals.",
  },
  {
    id: "upcast",
    group: "Spells",
    title: "Casting at higher levels",
    text: 'Casting a spell with a higher-level slot often makes it stronger; the spell\'s "At Higher Levels" text says how.',
  },
  // Resting and adventuring
  {
    id: "short-rest",
    group: "Resting",
    title: "Short rest",
    text: "At least 1 hour of light activity. Spend hit dice to heal: roll each one and add your Constitution modifier.",
  },
  {
    id: "long-rest",
    group: "Resting",
    title: "Long rest",
    text: "At least 8 hours, with no more than 2 hours of light activity. Get back all HP and up to half your total hit dice (at least one). Only one long rest per 24 hours. Lowers exhaustion by one level if you've had food and water.",
  },
  {
    id: "exhaustion",
    group: "Adventuring",
    title: "Exhaustion levels",
    text: "1: disadvantage on ability checks. 2: speed halved. 3: disadvantage on attacks and saves. 4: HP maximum halved. 5: speed 0. 6: death. Effects add up.",
  },
  {
    id: "vision",
    group: "Adventuring",
    title: "Light, darkness and darkvision",
    text: "Dim light makes an area lightly obscured: disadvantage on Perception checks that rely on sight. Darkness is heavily obscured: you're effectively blinded there. Darkvision lets you see in darkness within its range as if it were dim light, in shades of grey.",
  },
  {
    id: "travel-pace",
    group: "Adventuring",
    title: "Travel pace",
    text: "Fast: 4 miles an hour, 30 a day, −5 to passive Perception. Normal: 3 an hour, 24 a day. Slow: 2 an hour, 18 a day, able to use stealth. Difficult terrain halves the distance.",
  },
  {
    id: "forced-march",
    group: "Adventuring",
    title: "Forced march",
    text: "Each hour past 8 hours of travel in a day, each traveller makes a Constitution save, DC 10 + 1 per extra hour, or gains a level of exhaustion.",
  },
  {
    id: "food-water",
    group: "Adventuring",
    title: "Food and water",
    text: "A character needs 1 pound of food and 1 gallon of water a day (2 gallons in hot weather). Going without leads to exhaustion.",
  },
  {
    id: "jumping",
    group: "Adventuring",
    title: "Jumping",
    text: "Long jump: up to your Strength score in feet with a 10-foot run-up, half without. High jump: 3 + your Strength modifier in feet with a run-up, half without.",
  },
  {
    id: "falling",
    group: "Adventuring",
    title: "Falling",
    text: "1d6 bludgeoning damage per 10 feet fallen, up to 20d6. You land prone unless you avoid all the damage.",
  },
  {
    id: "suffocating",
    group: "Adventuring",
    title: "Holding your breath",
    text: "You can hold your breath for 1 + Constitution modifier minutes (at least 30 seconds). After that you last that many rounds, then drop to 0 HP.",
  },
  {
    id: "carrying",
    group: "Adventuring",
    title: "Carrying capacity",
    text: "You can carry 15 times your Strength score in pounds. You can push, drag or lift twice that, at a speed of 5 feet.",
  },
  {
    id: "passive",
    group: "Abilities",
    title: "Passive checks",
    text: "10 + all the modifiers that normally apply. Advantage adds 5, disadvantage takes away 5. Used for things like noticing hidden creatures without rolling.",
  },
  {
    id: "contests",
    group: "Abilities",
    title: "Contests",
    text: "Both sides roll the relevant checks; the higher total wins. On a tie, nothing changes.",
  },
  {
    id: "group-check",
    group: "Abilities",
    title: "Group checks",
    text: "Everyone in the group rolls. If at least half succeed, the whole group succeeds.",
  },
  {
    id: "inspiration",
    group: "Abilities",
    title: "Inspiration",
    text: "The DM can give inspiration for good roleplay. Spend it for advantage on one attack, save or ability check. You either have it or you don't.",
  },
];

export const RULE_GROUPS = Array.from(new Set(RULES.map((r) => r.group)));
