// "Learn to play": short lessons for people new to D&D, each with a practice roll
// against a training dummy. Pure rules here; the screen is LearnToPlay.tsx.

export type CheckResult = { total: number; success: boolean };
/** Ability check or saving throw: d20 + bonus, meet or beat the DC. */
export function resolveCheck(roll: number, bonus: number, dc: number): CheckResult {
  const total = roll + bonus;
  return { total, success: total >= dc };
}

export type AttackResult = { total: number; hit: boolean; crit: boolean; autoMiss: boolean };
/** Attack roll: a natural 20 always hits and is a critical hit; a natural 1 always misses. */
export function resolveAttack(roll: number, bonus: number, ac: number): AttackResult {
  const total = roll + bonus;
  if (roll === 20) return { total, hit: true, crit: true, autoMiss: false };
  if (roll === 1) return { total, hit: false, crit: false, autoMiss: true };
  return { total, hit: total >= ac, crit: false, autoMiss: false };
}

/** Damage: add the dice and the modifier. A critical hit rolls the dice twice (pass both sets). Never below 0. */
export function damageTotal(dice: number[], modifier: number): number {
  return Math.max(0, dice.reduce((a, b) => a + b, 0) + modifier);
}

/** Half damage, rounded down, as for a successful saving throw against a spell or trap. */
export function halfDamage(n: number): number {
  return Math.floor(n / 2);
}

export type AdvMode = "adv" | "dis";
/** Advantage keeps the higher of two d20s, disadvantage keeps the lower. */
export function pickWithMode(a: number, b: number, mode: AdvMode): number {
  return mode === "adv" ? Math.max(a, b) : Math.min(a, b);
}

export type QuizQuestion = { q: string; options: string[]; answer: number; why: string };

export type LessonId = "d20" | "attack" | "save" | "advantage" | "turn" | "quiz";
export type Lesson = { id: LessonId; icon: string; title: string; teach: string[] };

export const LESSONS: Lesson[] = [
  {
    id: "d20",
    icon: "🎲",
    title: "The d20 and ability checks",
    teach: [
      "Most things in D&D come down to one roll: a 20-sided die, called a d20.",
      "When you try something hard, the DM asks for a check. Roll the d20 and add your bonus from your sheet. If the total meets or beats the Difficulty Class (DC), you succeed.",
      "Practice: the door is stuck. You have +2 in Athletics and the DC is 12.",
    ],
  },
  {
    id: "attack",
    icon: "⚔️",
    title: "Attacking",
    teach: [
      "To hit a creature, roll a d20 and add your attack bonus. If the total meets or beats its Armor Class (AC), you hit and roll damage.",
      "A natural 20 always hits and is a critical hit: roll the damage dice twice. A natural 1 always misses.",
      "Practice: hit the training goblin. Your longsword is +5 to hit and does 1d8 + 3. The goblin has AC 15 and 7 hit points.",
    ],
  },
  {
    id: "save",
    icon: "🛡️",
    title: "Saving throws",
    teach: [
      "A saving throw is a roll to resist something bad, like a trap or a spell. It works like a check: d20 + your save bonus against a DC.",
      "Many spells and traps still do half damage when you succeed.",
      "Practice: a fire trap goes off. Make a Dexterity save with +2 against DC 13. The trap does 2d6 fire damage.",
    ],
  },
  {
    id: "advantage",
    icon: "🍀",
    title: "Advantage and disadvantage",
    teach: [
      "Sometimes luck is on your side. With advantage, roll two d20s and keep the higher one. With disadvantage, keep the lower one.",
      "You get advantage from things like attacking a foe who can't see you, and disadvantage from things like attacking in thick fog.",
      "Practice: roll with advantage, then with disadvantage, and see which die counts.",
    ],
  },
  {
    id: "turn",
    icon: "⏳",
    title: "Your turn in a fight",
    teach: [
      "In combat everyone rolls initiative, then takes turns from highest to lowest.",
      "On your turn you can move up to your speed and take one action (like Attack, Cast a Spell, Dash or Help). Some features also give you a bonus action, and you get one reaction per round, like an attack when a foe runs past you.",
      "When you drop to 0 hit points you don't die straight away: you make death saving throws. Three successes and you're stable; three failures and the character dies.",
    ],
  },
  {
    id: "quiz",
    icon: "🏅",
    title: "Quick quiz",
    teach: ["Four quick questions. You can try again as often as you like."],
  },
];

export const QUIZ: QuizQuestion[] = [
  {
    q: "The DC is 14. You roll 11 and your bonus is +3. Do you succeed?",
    options: ["Yes, 14 meets the DC", "No, you need more than 14"],
    answer: 0,
    why: "Meeting the DC is enough: 11 + 3 = 14.",
  },
  {
    q: "You roll a natural 1 on an attack. What happens?",
    options: ["It hits if your bonus is high enough", "It always misses"],
    answer: 1,
    why: "A natural 1 on an attack roll always misses.",
  },
  {
    q: "You have advantage and roll 4 and 17. Which counts?",
    options: ["4", "17", "Add them: 21"],
    answer: 1,
    why: "Advantage keeps the higher die.",
  },
  {
    q: "How many actions do you get on your turn?",
    options: ["One action, plus moving", "As many as you like", "Two actions"],
    answer: 0,
    why: "One action and your movement, plus a bonus action if a feature gives you one.",
  },
];

export function quizScore(answers: (number | null)[]): number {
  return QUIZ.reduce((n, q, i) => n + (answers[i] === q.answer ? 1 : 0), 0);
}

const KEY = "ember:learn:done";

export function readDone(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined"
    ? null
    : localStorage,
): LessonId[] {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((x): x is LessonId => LESSONS.some((l) => l.id === x))
      : [];
  } catch {
    return [];
  }
}

export function markDone(
  id: LessonId,
  storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage === "undefined"
    ? null
    : localStorage,
): LessonId[] {
  const next = Array.from(new Set([...readDone(storage), id]));
  try {
    storage?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: progress isn't kept */
  }
  return next;
}
