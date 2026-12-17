// Pure helpers for the DM toolkit: quick NPCs, prep templates, encounter budgets,
// custom monsters and the session timer. No database calls, so they are easy to test.

type Rand = () => number;
const pick = <T>(list: readonly T[], rand: Rand): T =>
  list[Math.min(list.length - 1, Math.floor(rand() * list.length))];

// ---------------------------------------------------------------------------
// Quick NPC generator (works offline, no AI needed)
// ---------------------------------------------------------------------------
export const NPC_PARTS = {
  ancestry: [
    "Human",
    "Elf",
    "Dwarf",
    "Halfling",
    "Gnome",
    "Half-Orc",
    "Tiefling",
    "Dragonborn",
    "Half-Elf",
    "Goliath",
  ],
  first: [
    "Aldric",
    "Bree",
    "Cassian",
    "Dorna",
    "Edrin",
    "Fenna",
    "Gorrim",
    "Hale",
    "Isolde",
    "Jory",
    "Kestra",
    "Lio",
    "Maren",
    "Nils",
    "Orla",
    "Pip",
    "Quill",
    "Rhosyn",
    "Soren",
    "Tamsin",
    "Ulric",
    "Vesna",
    "Wren",
    "Yorick",
    "Zara",
  ],
  last: [
    "Ashdown",
    "Blackbriar",
    "Cobble",
    "Dunmere",
    "Emberly",
    "Foxglove",
    "Greaves",
    "Hollowell",
    "Ironside",
    "Kettle",
    "Larkspur",
    "Mossfeather",
    "Nettle",
    "Oakhart",
    "Pennywhistle",
    "Quarry",
    "Rook",
    "Stillwater",
    "Thorne",
    "Underhill",
  ],
  job: [
    "innkeeper",
    "blacksmith",
    "guard captain",
    "street urchin",
    "priest",
    "merchant",
    "farmer",
    "scholar",
    "smuggler",
    "noble's servant",
    "herbalist",
    "bard",
    "ferryman",
    "tax collector",
    "retired adventurer",
    "fortune teller",
    "baker",
    "gravedigger",
    "cartographer",
    "stablehand",
  ],
  look: [
    "a scar across one eyebrow",
    "ink-stained fingers",
    "a very loud laugh",
    "mismatched boots",
    "a pet crow on one shoulder",
    "silver rings on every finger",
    "a missing front tooth",
    "freckles everywhere",
    "an eyepatch with a painted eye",
    "flour on their sleeves",
    "a nervous twitch",
    "braids tied with copper wire",
  ],
  manner: [
    "speaks in whispers",
    "answers questions with questions",
    "is overly polite",
    "constantly eats",
    "hums when thinking",
    "never makes eye contact",
    "talks about the weather a lot",
    "laughs at their own jokes",
    "is suspicious of everyone",
    "uses big words wrongly",
    "calls everyone 'friend'",
    "taps the table while talking",
  ],
  want: [
    "to pay off a debt",
    "to find a missing sibling",
    "to be left alone",
    "to get rich quick",
    "revenge on a local noble",
    "to leave town forever",
    "to prove they're brave",
    "a rare ingredient",
    "to protect their family",
    "to be remembered",
    "news from the capital",
    "to win a bet",
  ],
  secret: [
    "is a spy for a rival town",
    "owes money to thieves",
    "saw something they shouldn't have",
    "is secretly royalty",
    "stole what they own",
    "is cursed",
    "worships a forbidden god",
    "is not who they say they are",
    "knows where a treasure is hidden",
    "is in love with someone forbidden",
    "has a twin nobody knows about",
    "is hiding a fugitive",
  ],
} as const;

export type QuickNpc = {
  name: string;
  ancestry: string;
  job: string;
  look: string;
  manner: string;
  want: string;
  secret: string;
};

export function generateNpc(rand: Rand = Math.random): QuickNpc {
  return {
    name: `${pick(NPC_PARTS.first, rand)} ${pick(NPC_PARTS.last, rand)}`,
    ancestry: pick(NPC_PARTS.ancestry, rand),
    job: pick(NPC_PARTS.job, rand),
    look: pick(NPC_PARTS.look, rand),
    manner: pick(NPC_PARTS.manner, rand),
    want: pick(NPC_PARTS.want, rand),
    secret: pick(NPC_PARTS.secret, rand),
  };
}

/** The NPC as a lore page body (the secret goes last so it is easy to cut before sharing). */
export function npcToText(n: QuickNpc): string {
  return [
    `${n.ancestry} ${n.job}.`,
    `Looks: ${n.look}.`,
    `Manner: ${n.manner}.`,
    `Wants: ${n.want}.`,
    `Secret (DM only): ${n.secret}.`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Session prep templates
// ---------------------------------------------------------------------------
export const PREP_TEMPLATES: { name: string; items: string[] }[] = [
  {
    name: "Every session",
    items: [
      "Read last session's recap",
      "Check each player's goals and bonds",
      "Prepare a strong opening scene",
      "Pick 2-3 NPC names in advance",
      "Prepare one combat and one social scene",
      "Plan a cliffhanger to end on",
      "Set up music and sounds",
    ],
  },
  {
    name: "Dungeon night",
    items: [
      "Draw or load the dungeon map",
      "Place traps and their DCs",
      "Stock rooms with monsters",
      "Hide treasure and one magic item",
      "Write one room description that stands out",
      "Decide what happens if the party rests",
    ],
  },
  {
    name: "Town and roleplay",
    items: [
      "List the shops and their prices",
      "Prepare three rumours",
      "Write the voices of the key NPCs",
      "Decide who wants what from the party",
      "Plan a random street event",
    ],
  },
  {
    name: "Big boss fight",
    items: [
      "Check the encounter difficulty",
      "Give the boss lair actions",
      "Plan how the arena changes mid-fight",
      "Decide when the boss retreats",
      "Prepare the reward and what comes after",
    ],
  },
];

// ---------------------------------------------------------------------------
// Encounter budget
// ---------------------------------------------------------------------------
export const CR_XP: Record<string, number> = {
  "0": 10,
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  "1": 200,
  "2": 450,
  "3": 700,
  "4": 1100,
  "5": 1800,
  "6": 2300,
  "7": 2900,
  "8": 3900,
  "9": 5000,
  "10": 5900,
  "11": 7200,
  "12": 8400,
  "13": 10000,
  "14": 11500,
  "15": 13000,
  "16": 15000,
  "17": 18000,
  "18": 20000,
  "19": 22000,
  "20": 25000,
  "21": 33000,
  "22": 41000,
  "23": 50000,
  "24": 62000,
  "25": 75000,
  "26": 90000,
  "27": 105000,
  "28": 120000,
  "29": 135000,
  "30": 155000,
};
/** Lowest to highest. (Object.keys puts "1/8", "1/4", "1/2" after "30", so sort by value.) */
export const CR_LIST = Object.keys(CR_XP).sort((a, b) => crNumber(a) - crNumber(b));
function crNumber(cr: string): number {
  const [n, d] = cr.split("/").map(Number);
  return d ? n / d : n;
}
export const crToXp = (cr: string) => CR_XP[cr] ?? 0;

const LEVEL_NAMES = ["Easy", "Medium", "Hard", "Deadly"] as const;

/** Where the encounter sits and how much adjusted XP is left before the next step up. */
export function encounterBudget(adjustedXp: number, thresholds: [number, number, number, number]) {
  const steps = LEVEL_NAMES.map((name, i) => ({ name, xp: thresholds[i] }));
  const next = steps.find((s) => adjustedXp < s.xp) ?? null;
  const max = Math.max(1, thresholds[3]);
  return {
    steps,
    next: next ? { name: next.name, xpLeft: next.xp - adjustedXp } : null,
    percent: Math.min(100, Math.round((adjustedXp / max) * 100)),
  };
}

// ---------------------------------------------------------------------------
// Custom monsters
// ---------------------------------------------------------------------------
export type Abilities6 = {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
};
export const ABILITY_KEYS: (keyof Abilities6)[] = ["str", "dex", "con", "int", "wis", "cha"];
export const SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"] as const;

export function sanitizeAbilities(raw: unknown): Abilities6 {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = {} as Abilities6;
  for (const k of ABILITY_KEYS) {
    const raw = src[k];
    const v = raw === null || raw === undefined || raw === "" ? NaN : Math.trunc(Number(raw));
    out[k] = Number.isFinite(v) ? Math.max(1, Math.min(30, v)) : 10;
  }
  return out;
}

export type CustomMonster = {
  id: string;
  name: string;
  size: string;
  creature_type: string;
  challenge_rating: string;
  armor_class: number;
  hit_points: number;
  speed: number;
  abilities: unknown;
  traits: string;
  actions: string;
  notes: string;
};

/** Paragraphs like "Bite. Melee attack…" into name/description pairs, one per line. */
export function splitBlocks(text: string): { name: string; desc: string }[] {
  return text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([^.:]{1,60})[.:]\s*(.*)$/);
      return m ? { name: m[1].trim(), desc: m[2].trim() } : { name: "", desc: line };
    });
}

// ---------------------------------------------------------------------------
// Session timer
// ---------------------------------------------------------------------------
export type TimerState = {
  startedAt: number | null;
  pausedTotal: number;
  pausedAt: number | null;
  lastBreakAt: number | null;
  breakEvery: number;
};
export const NEW_TIMER: TimerState = {
  startedAt: null,
  pausedTotal: 0,
  pausedAt: null,
  lastBreakAt: null,
  breakEvery: 90,
};

export function sanitizeTimer(raw: unknown): TimerState {
  if (!raw || typeof raw !== "object") return { ...NEW_TIMER };
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const every = num(r.breakEvery);
  return {
    startedAt: num(r.startedAt),
    pausedTotal: num(r.pausedTotal) ?? 0,
    pausedAt: num(r.pausedAt),
    lastBreakAt: num(r.lastBreakAt),
    breakEvery: every && every >= 15 && every <= 360 ? Math.round(every) : 90,
  };
}

/** Play time so far in ms, not counting pauses. */
export function elapsed(t: TimerState, now: number): number {
  if (t.startedAt === null) return 0;
  const end = t.pausedAt ?? now;
  return Math.max(0, end - t.startedAt - t.pausedTotal);
}

/** Play time since the last break (or the start) in ms. */
export function sinceBreak(t: TimerState, now: number): number {
  if (t.startedAt === null) return 0;
  const total = elapsed(t, now);
  return t.lastBreakAt === null ? total : Math.max(0, total - t.lastBreakAt);
}

export const breakDue = (t: TimerState, now: number) =>
  t.startedAt !== null && t.pausedAt === null && sinceBreak(t, now) >= t.breakEvery * 60000;

export function startTimer(t: TimerState, now: number): TimerState {
  if (t.startedAt === null)
    return { ...t, startedAt: now, pausedTotal: 0, pausedAt: null, lastBreakAt: null };
  if (t.pausedAt !== null)
    return { ...t, pausedTotal: t.pausedTotal + (now - t.pausedAt), pausedAt: null };
  return t;
}
export const pauseTimer = (t: TimerState, now: number): TimerState =>
  t.startedAt !== null && t.pausedAt === null ? { ...t, pausedAt: now } : t;
export const markBreak = (t: TimerState, now: number): TimerState => ({
  ...t,
  lastBreakAt: elapsed(t, now),
});
export const resetTimer = (t: TimerState): TimerState => ({
  ...NEW_TIMER,
  breakEvery: t.breakEvery,
});

export function formatDuration(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
