/** Ready-made companions with their usual 5e numbers, so a player can add a horse in one tap. */
export type CompanionKind = "mount" | "pet" | "familiar" | "hireling" | "companion";
export type CompanionPreset = {
  creature: string;
  kind: CompanionKind;
  emoji: string;
  ac: number;
  hp: number;
  speed: string;
  carry_lb?: number;
  attack?: string;
};

export const COMPANION_PRESETS: CompanionPreset[] = [
  {
    creature: "Riding horse",
    kind: "mount",
    emoji: "🐎",
    ac: 10,
    hp: 13,
    speed: "60 ft",
    carry_lb: 480,
    attack: "Hooves +2, 2d4+3 bludgeoning",
  },
  {
    creature: "Warhorse",
    kind: "mount",
    emoji: "🐴",
    ac: 11,
    hp: 19,
    speed: "60 ft",
    carry_lb: 540,
    attack: "Hooves +6, 2d6+4 bludgeoning",
  },
  {
    creature: "Pony",
    kind: "mount",
    emoji: "🐴",
    ac: 10,
    hp: 11,
    speed: "40 ft",
    carry_lb: 225,
    attack: "Hooves +4, 2d4+2 bludgeoning",
  },
  {
    creature: "Mule",
    kind: "mount",
    emoji: "🫏",
    ac: 10,
    hp: 11,
    speed: "40 ft",
    carry_lb: 420,
    attack: "Hooves +4, 1d4+2 bludgeoning",
  },
  {
    creature: "Camel",
    kind: "mount",
    emoji: "🐪",
    ac: 9,
    hp: 15,
    speed: "50 ft",
    carry_lb: 480,
    attack: "Bite +5, 1d4 bludgeoning",
  },
  {
    creature: "Mastiff",
    kind: "pet",
    emoji: "🐕",
    ac: 12,
    hp: 5,
    speed: "40 ft",
    attack: "Bite +3, 1d6+1 piercing",
  },
  {
    creature: "Cat",
    kind: "familiar",
    emoji: "🐈",
    ac: 12,
    hp: 2,
    speed: "40 ft, climb 30 ft",
    attack: "Claws +0, 1 slashing",
  },
  {
    creature: "Owl",
    kind: "familiar",
    emoji: "🦉",
    ac: 11,
    hp: 1,
    speed: "5 ft, fly 60 ft",
    attack: "Talons +3, 1 slashing",
  },
  {
    creature: "Raven",
    kind: "familiar",
    emoji: "🐦‍⬛",
    ac: 12,
    hp: 1,
    speed: "10 ft, fly 50 ft",
    attack: "Beak +4, 1 piercing",
  },
  {
    creature: "Hawk",
    kind: "familiar",
    emoji: "🦅",
    ac: 13,
    hp: 1,
    speed: "10 ft, fly 60 ft",
    attack: "Talons +5, 1 slashing",
  },
  { creature: "Frog", kind: "familiar", emoji: "🐸", ac: 11, hp: 1, speed: "20 ft, swim 20 ft" },
  {
    creature: "Bat",
    kind: "familiar",
    emoji: "🦇",
    ac: 12,
    hp: 1,
    speed: "5 ft, fly 30 ft",
    attack: "Bite +0, 1 piercing",
  },
  {
    creature: "Wolf",
    kind: "companion",
    emoji: "🐺",
    ac: 13,
    hp: 11,
    speed: "40 ft",
    attack: "Bite +4, 2d4+2 piercing, may knock prone",
  },
  {
    creature: "Hireling (guard)",
    kind: "hireling",
    emoji: "🛡️",
    ac: 16,
    hp: 11,
    speed: "30 ft",
    attack: "Spear +3, 1d6+1 piercing",
  },
];

export const KIND_LABEL: Record<CompanionKind, string> = {
  mount: "Mount",
  pet: "Pet",
  familiar: "Familiar",
  hireling: "Hireling",
  companion: "Companion",
};

export function clampHp(hp: number, max: number): number {
  const m = Math.max(1, Math.min(2000, Math.trunc(Number(max) || 1)));
  return Math.max(0, Math.min(m, Math.trunc(Number(hp) || 0)));
}
