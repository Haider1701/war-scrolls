/** Overland travel: how long a trip takes, food and water, and random encounter checks. */
import { rollDie, type Rng } from "./lootRoller";

export type Pace = "fast" | "normal" | "slow";
export type Terrain =
  | "road"
  | "grassland"
  | "forest"
  | "hills"
  | "mountains"
  | "swamp"
  | "desert"
  | "arctic";

/** Miles in a normal 8-hour travel day. */
export const PACE_MILES_PER_DAY: Record<Pace, number> = { fast: 30, normal: 24, slow: 18 };
export const PACE_NOTE: Record<Pace, string> = {
  fast: "−5 to passive Perception",
  normal: "No change",
  slow: "Can move stealthily",
};
export const TERRAINS: { id: Terrain; label: string; difficult: boolean; navDC: number | null }[] =
  [
    { id: "road", label: "Road or trail", difficult: false, navDC: null },
    { id: "grassland", label: "Grassland / farmland", difficult: false, navDC: 5 },
    { id: "hills", label: "Hills", difficult: false, navDC: 10 },
    { id: "desert", label: "Desert", difficult: false, navDC: 10 },
    { id: "forest", label: "Forest", difficult: true, navDC: 15 },
    { id: "swamp", label: "Swamp", difficult: true, navDC: 15 },
    { id: "mountains", label: "Mountains", difficult: true, navDC: 15 },
    { id: "arctic", label: "Arctic / snow", difficult: true, navDC: 10 },
  ];

export type TravelInput = {
  miles: number;
  pace: Pace;
  terrain: Terrain;
  hoursPerDay: number;
  travellers: number;
  hot: boolean;
  /** Chance of an encounter on each check, as "1 in N" (N = 0 means no checks). */
  encounterOneIn: number;
  checksPerDay: number;
};

export type TravelDay = {
  day: number;
  miles: number;
  milesLeft: number;
  encounters: number[];
  forcedMarchDCs: number[];
};

export type TravelPlan = {
  days: TravelDay[];
  milesPerDay: number;
  foodLb: number;
  waterGal: number;
  navDC: number | null;
  paceNote: string;
};

function clamp(n: number, lo: number, hi: number): number {
  const v = Number.isFinite(n) ? n : lo;
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeTravel(input: Partial<TravelInput>): TravelInput {
  const pace: Pace = input.pace === "fast" || input.pace === "slow" ? input.pace : "normal";
  const terrain: Terrain = TERRAINS.some((t) => t.id === input.terrain)
    ? (input.terrain as Terrain)
    : "road";
  return {
    miles: clamp(Number(input.miles), 0, 5000),
    pace,
    terrain,
    hoursPerDay: Math.round(clamp(Number(input.hoursPerDay ?? 8), 1, 16)),
    travellers: Math.round(clamp(Number(input.travellers ?? 4), 1, 50)),
    hot: !!input.hot,
    encounterOneIn: Math.round(clamp(Number(input.encounterOneIn ?? 6), 0, 100)),
    checksPerDay: Math.round(clamp(Number(input.checksPerDay ?? 2), 0, 6)),
  };
}

export function milesPerDay(pace: Pace, terrain: Terrain, hours: number): number {
  const difficult = TERRAINS.find((t) => t.id === terrain)?.difficult ?? false;
  const perHour = PACE_MILES_PER_DAY[pace] / 8 / (difficult ? 2 : 1);
  return Math.round(perHour * hours * 10) / 10;
}

/** DC for the Constitution save after each hour past 8 on the road. */
export function forcedMarchDCs(hours: number): number[] {
  const out: number[] = [];
  for (let h = 9; h <= hours; h++) out.push(10 + (h - 8));
  return out;
}

/**
 * Plan a trip. Encounter checks roll a die with N sides; a 1 means an encounter.
 * Each day lists which checks hit (1-based), so the DM can say "midday" or "night".
 */
export function planTravel(raw: Partial<TravelInput>, rng: Rng = Math.random): TravelPlan {
  const t = sanitizeTravel(raw);
  const perDay = milesPerDay(t.pace, t.terrain, t.hoursPerDay);
  const days: TravelDay[] = [];
  let left = t.miles;
  let day = 0;
  while (left > 0.0001 && day < 365) {
    day++;
    const today = Math.min(perDay, left);
    left = Math.round((left - today) * 10) / 10;
    const encounters: number[] = [];
    if (t.encounterOneIn > 0) {
      for (let c = 1; c <= t.checksPerDay; c++)
        if (rollDie(t.encounterOneIn, rng) === 1) encounters.push(c);
    }
    // Only a full day of walking forces the save; the last short day may not.
    const hoursToday = perDay > 0 ? Math.ceil((today / perDay) * t.hoursPerDay) : 0;
    days.push({
      day,
      miles: Math.round(today * 10) / 10,
      milesLeft: left,
      encounters,
      forcedMarchDCs: forcedMarchDCs(hoursToday),
    });
  }
  const n = days.length;
  return {
    days,
    milesPerDay: perDay,
    foodLb: n * t.travellers,
    waterGal: n * t.travellers * (t.hot ? 2 : 1),
    navDC: TERRAINS.find((x) => x.id === t.terrain)?.navDC ?? null,
    paceNote: PACE_NOTE[t.pace],
  };
}
