// Pure helpers for the DM tools: in-world calendar and random tables.

export type WorldCalendar = {
  year: number;
  month: number;
  day: number;
  era: string;
  months: string[];
};

export const DAYS_PER_MONTH = 30;
export const DEFAULT_MONTHS = [
  "Deepwinter",
  "Thawing",
  "Seedfall",
  "Rainmoon",
  "Bloomtide",
  "Highsun",
  "Emberheat",
  "Harvest",
  "Leaffall",
  "Mistmoon",
  "Frostfall",
  "Longnight",
];
export const DEFAULT_CALENDAR: WorldCalendar = {
  year: 1,
  month: 1,
  day: 1,
  era: "",
  months: DEFAULT_MONTHS,
};

const int = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/** Clean whatever is stored so a bad value can't break the page. */
export function sanitizeCalendar(raw: unknown): WorldCalendar {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { ...DEFAULT_CALENDAR, months: [...DEFAULT_MONTHS] };
  const o = raw as Record<string, unknown>;
  const months =
    Array.isArray(o.months) && o.months.length === 12
      ? o.months.map(
          (m, i) =>
            String(m ?? "")
              .trim()
              .slice(0, 24) || DEFAULT_MONTHS[i],
        )
      : [...DEFAULT_MONTHS];
  return {
    year: int(o.year, -99999, 99999, 1),
    month: int(o.month, 1, 12, 1),
    day: int(o.day, 1, DAYS_PER_MONTH, 1),
    era: String(o.era ?? "")
      .trim()
      .slice(0, 16),
    months,
  };
}

/** Move the date forward (or back with a negative number). 12 months of 30 days. */
export function advanceCalendar(cal: WorldCalendar, days: number): WorldCalendar {
  const d = Math.trunc(Number(days) || 0);
  const perYear = 12 * DAYS_PER_MONTH;
  let index = (cal.month - 1) * DAYS_PER_MONTH + (cal.day - 1) + d;
  let year = cal.year + Math.floor(index / perYear);
  index = ((index % perYear) + perYear) % perYear;
  year = Math.max(-99999, Math.min(99999, year));
  return {
    ...cal,
    year,
    month: Math.floor(index / DAYS_PER_MONTH) + 1,
    day: (index % DAYS_PER_MONTH) + 1,
  };
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"],
    v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

export function formatCalendar(cal: WorldCalendar): string {
  return `${ordinal(cal.day)} of ${cal.months[cal.month - 1]}, year ${cal.year}${cal.era ? ` ${cal.era}` : ""}`;
}

/** Split a pasted list into table entries: one per line, blanks dropped, at most 100 of 200 characters. */
export function parseEntries(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 100);
}

/** Pick one entry. `rand` is injectable for tests. */
export function rollOnTable(
  entries: string[],
  rand: () => number = Math.random,
): { index: number; entry: string } | null {
  if (!entries.length) return null;
  const index = Math.min(entries.length - 1, Math.floor(rand() * entries.length));
  return { index, entry: entries[index] };
}

export const BUILT_IN_TABLES: { name: string; entries: string[] }[] = [
  {
    name: "Tavern names",
    entries: [
      "The Drowsy Wyvern",
      "The Copper Kettle",
      "The Three-Legged Hound",
      "The Lantern & Lute",
      "The Sleeping Giant",
      "The Salted Eel",
      "The Crooked Crown",
      "The Hearth of Ash",
      "The Merry Mimic",
      "The Wandering Boot",
    ],
  },
  {
    name: "Townsfolk names",
    entries: [
      "Brannoc Thistle",
      "Ilsa Marrow",
      "Odo Fenwick",
      "Sefa Quill",
      "Garrick Holloway",
      "Mirelle Dunn",
      "Tobin Ashgrove",
      "Yara Vell",
      "Pell Underbough",
      "Hesper Crane",
    ],
  },
  {
    name: "Weather",
    entries: [
      "Clear and crisp",
      "Light drizzle",
      "Heavy rain, roads turn to mud",
      "Thick fog until midday",
      "Strong winds",
      "Sweltering heat",
      "Thunderstorm by nightfall",
      "Light snow",
      "Overcast and still",
      "Hail for an hour",
    ],
  },
  {
    name: "Trinkets",
    entries: [
      "A key that fits no lock in town",
      "A tin whistle that only plays one note",
      "A pressed flower in wax paper",
      "A coin from a kingdom no one remembers",
      "A glass eye that seems warm",
      "A map with one road scratched out",
      "A tiny wooden owl with a hollow belly",
      "A ring of braided hair",
      "A letter sealed with black wax",
      "A thimble full of sand",
    ],
  },
  {
    name: "Rumours",
    entries: [
      "The miller's son came back from the woods speaking a strange language.",
      "Someone is buying every candle in town.",
      "The old bridge toll-keeper hasn't been seen in a week.",
      "A merchant swears the river ran backwards last night.",
      "The temple bell rang at midnight with no one in the tower.",
      "Wolves were seen walking on two legs near the north farms.",
      "A noble is quietly hiring sellswords.",
      "The well water tastes of copper since the storm.",
      "A caravan arrived with no drivers.",
      "The local witch is offering a reward.",
    ],
  },
  {
    name: "Road encounters",
    entries: [
      "A broken cart and a nervous trader",
      "A patrol asking for papers",
      "A lost child who knows too much",
      "Bandits pretending to be pilgrims",
      "A wounded messenger",
      "A wandering minstrel with news",
      "A shrine with a fresh offering",
      "Tracks of something very large",
      "A hermit who wants to trade",
      "An abandoned campfire, still warm",
    ],
  },
  {
    name: "Loot (small)",
    entries: [
      "3d6 copper and a bone die",
      "A silver locket with a portrait",
      "2d4 gold pieces wrapped in a note",
      "A potion of healing",
      "A fine dagger with a chipped gem",
      "A pouch of rare spices worth 15 gp",
      "A scroll with one cantrip",
      "An ornate key",
      "A pearl worth 50 gp",
      "A map to a nearby cache",
    ],
  },
  {
    name: "Plot hooks",
    entries: [
      "A dying courier begs the party to finish a delivery.",
      "A child offers a stolen treasure map for a meal.",
      "The mayor's daughter has run off to join a cult.",
      "A ghost asks the party to find who killed it.",
      "A bounty notice shows one of the party's faces.",
      "A merchant needs guards for a cursed cargo.",
      "Strange lights rise from the old mine each night.",
      "A rival adventuring party claims the party's last job.",
      "A dragon has sent a polite letter.",
      "The town well has started granting wishes, badly.",
    ],
  },
  {
    name: "Dungeon dressing",
    entries: [
      "Fresh claw marks on the door",
      "A skeleton holding a note",
      "Dripping water and a faint song",
      "Collapsed ceiling with a narrow gap",
      "A statue with one hand pointing",
      "Smell of burnt sugar",
      "A trapped chest that is actually empty",
      "Wet footprints that stop mid-room",
      "Old campsite with a cold firepit",
      "Writing on the wall in an unknown language",
    ],
  },
  {
    name: "Shop specials",
    entries: [
      "Rope that never tangles (5 gp)",
      "A lantern that burns blue near undead (25 gp)",
      "Boots of slightly quieter walking (10 gp)",
      "A bag of everlasting crumbs (2 gp)",
      "A whistle only dogs and goblins hear (3 gp)",
      "Ink that glows in the dark (4 gp)",
      "A self-heating teapot (15 gp)",
      "A compass that points to the nearest tavern (20 gp)",
      "Chalk that can't be wiped off (1 gp)",
      "A hat with a hidden pocket (6 gp)",
    ],
  },
  {
    name: "City events",
    entries: [
      "A parade blocks the main street",
      "Pickpockets work the market",
      "A public trial in the square",
      "Festival with free ale",
      "Guards searching every cart",
      "A fire breaks out in the docks",
      "A famous bard is in town",
      "Riot over bread prices",
      "A noble's wedding procession",
      "Wanted posters for a strange creature",
    ],
  },
  {
    name: "Critical hit flavour",
    entries: [
      "The blow knocks their helmet clean off.",
      "They stagger back, dropping their shield.",
      "A spray of sparks lights the room.",
      "The weapon lodges deep and has to be pulled free.",
      "The enemy spins and falls to one knee.",
      "A sickening crack echoes.",
      "They're knocked into the nearest wall.",
      "Their battle cry turns into a gasp.",
      "The strike leaves a glowing wound.",
      "The crowd, if any, goes silent.",
    ],
  },
];
