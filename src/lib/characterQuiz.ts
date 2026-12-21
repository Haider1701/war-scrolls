// "Help me choose": five friendly questions that point a new player at a class,
// then a race and background that suit it. Pure functions, easy to test.

import { CLASS_TEMPLATES, STARTER_CLASSES, type ClassTemplate } from "./characterRules";

export type QuizOption = {
  id: string;
  label: string;
  emoji: string;
  points: Partial<Record<string, number>>;
};
export type QuizQuestion = { id: string; question: string; options: QuizOption[] };

export const QUIZ: QuizQuestion[] = [
  {
    id: "fight",
    question: "When a fight starts, where do you want to be?",
    options: [
      {
        id: "front",
        emoji: "🛡️",
        label: "Right at the front, hitting hard",
        points: { Barbarian: 3, Fighter: 3, Paladin: 2 },
      },
      {
        id: "sneak",
        emoji: "🗡️",
        label: "Quick and sneaky, striking from the shadows",
        points: { Rogue: 3, Monk: 2, Ranger: 1 },
      },
      {
        id: "back",
        emoji: "🔥",
        label: "At the back, throwing magic",
        points: { Wizard: 3, Sorcerer: 3, Warlock: 2 },
      },
      {
        id: "help",
        emoji: "💚",
        label: "Helping and healing my friends",
        points: { Cleric: 3, Bard: 2, Druid: 2 },
      },
    ],
  },
  {
    id: "power",
    question: "Where does your power come from?",
    options: [
      {
        id: "training",
        emoji: "💪",
        label: "Training and muscle",
        points: { Fighter: 3, Barbarian: 2, Monk: 2, Rogue: 1 },
      },
      { id: "books", emoji: "📚", label: "Books and study", points: { Wizard: 4 } },
      {
        id: "faith",
        emoji: "☀️",
        label: "A god or a sacred oath",
        points: { Cleric: 3, Paladin: 3 },
      },
      { id: "nature", emoji: "🌲", label: "Nature and the wild", points: { Druid: 3, Ranger: 3 } },
      {
        id: "blood",
        emoji: "🩸",
        label: "Something in my blood, or a deal I made",
        points: { Sorcerer: 3, Warlock: 3 },
      },
      { id: "music", emoji: "🎶", label: "Music, words and charm", points: { Bard: 4 } },
    ],
  },
  {
    id: "outside",
    question: "What do you enjoy most outside of fights?",
    options: [
      {
        id: "talk",
        emoji: "💬",
        label: "Talking my way through things",
        points: { Bard: 2, Warlock: 1, Sorcerer: 1, Paladin: 1, Rogue: 1 },
      },
      {
        id: "explore",
        emoji: "🧭",
        label: "Exploring the wild",
        points: { Ranger: 2, Druid: 2, Barbarian: 1 },
      },
      {
        id: "puzzle",
        emoji: "🧩",
        label: "Solving puzzles and finding secrets",
        points: { Wizard: 2, Rogue: 1, Cleric: 1 },
      },
      {
        id: "locks",
        emoji: "🔓",
        label: "Sneaking around and picking locks",
        points: { Rogue: 3 },
      },
      {
        id: "protect",
        emoji: "🤝",
        label: "Protecting people",
        points: { Paladin: 2, Fighter: 1, Cleric: 1 },
      },
    ],
  },
  {
    id: "choices",
    question: "How many choices do you want on your turn?",
    options: [
      {
        id: "simple",
        emoji: "🎯",
        label: "Keep it simple: hit things",
        points: { Barbarian: 2, Fighter: 2, Monk: 1 },
      },
      {
        id: "some",
        emoji: "🃏",
        label: "A few tricks",
        points: { Rogue: 1, Ranger: 1, Paladin: 1, Warlock: 1, Monk: 1 },
      },
      {
        id: "lots",
        emoji: "📜",
        label: "Lots of spells to pick from",
        points: { Wizard: 2, Cleric: 1, Druid: 1, Bard: 1, Sorcerer: 1 },
      },
    ],
  },
  {
    id: "mood",
    question: "Pick a mood for your hero",
    options: [
      {
        id: "noble",
        emoji: "🦁",
        label: "Brave and noble",
        points: { Paladin: 2, Fighter: 1, Cleric: 1 },
      },
      { id: "wild", emoji: "🐺", label: "Wild and fierce", points: { Barbarian: 2, Druid: 1 } },
      {
        id: "dark",
        emoji: "🌘",
        label: "Dark and mysterious",
        points: { Warlock: 2, Rogue: 1, Sorcerer: 1 },
      },
      {
        id: "calm",
        emoji: "🍃",
        label: "Calm and wise",
        points: { Monk: 2, Wizard: 1, Cleric: 1 },
      },
      { id: "fun", emoji: "🎭", label: "Fun and full of jokes", points: { Bard: 2, Sorcerer: 1 } },
    ],
  },
];

export type QuizAnswers = Record<string, string>;

export type QuizResult = { template: ClassTemplate; score: number };

/** Classes ranked by how well they fit the answers, best first. Ties keep a fixed order. */
export function rankClasses(answers: QuizAnswers): QuizResult[] {
  const score: Record<string, number> = Object.fromEntries(STARTER_CLASSES.map((c) => [c, 0]));
  for (const q of QUIZ) {
    const opt = q.options.find((o) => o.id === answers[q.id]);
    if (!opt) continue;
    for (const [cls, pts] of Object.entries(opt.points)) if (cls in score) score[cls] += pts ?? 0;
  }
  return STARTER_CLASSES.map((c, i) => ({ c, i, s: score[c] }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ c, s }) => ({ template: CLASS_TEMPLATES[c], score: s }));
}

/** Top three picks, or none until every question has an answer. */
export function suggestClasses(answers: QuizAnswers): QuizResult[] {
  if (!QUIZ.every((q) => answers[q.id])) return [];
  return rankClasses(answers).slice(0, 3);
}
