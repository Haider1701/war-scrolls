/** How dice look when they roll: a colour set ("skin") and an optional 3D tumble. Saved on this device. */
export type DiceSkin = {
  id: string;
  name: string;
  face: string;
  edge: string;
  text: string;
  glow: string;
};

export const DICE_SKINS: DiceSkin[] = [
  {
    id: "ember",
    name: "Ember",
    face: "#3a1606",
    edge: "#ff6a00",
    text: "#ffd9a8",
    glow: "rgba(255,106,0,0.65)",
  },
  {
    id: "frost",
    name: "Frost",
    face: "#0d2a3a",
    edge: "#7fd1ff",
    text: "#e6f7ff",
    glow: "rgba(127,209,255,0.6)",
  },
  {
    id: "bone",
    name: "Bone",
    face: "#e9dfc6",
    edge: "#8a7a55",
    text: "#2a2117",
    glow: "rgba(233,223,198,0.5)",
  },
  {
    id: "void",
    name: "Void",
    face: "#1a0c2e",
    edge: "#b06bff",
    text: "#ecdcff",
    glow: "rgba(176,107,255,0.6)",
  },
  {
    id: "gold",
    name: "Dragon Gold",
    face: "#4a3505",
    edge: "#ffd24a",
    text: "#fff3c4",
    glow: "rgba(255,210,74,0.6)",
  },
  {
    id: "blood",
    name: "Blood Moon",
    face: "#2a0505",
    edge: "#d33a3a",
    text: "#ffd0d0",
    glow: "rgba(211,58,58,0.6)",
  },
  {
    id: "jade",
    name: "Jade",
    face: "#08261a",
    edge: "#3fd18a",
    text: "#d8ffe9",
    glow: "rgba(63,209,138,0.55)",
  },
];

export const DEFAULT_SKIN = DICE_SKINS[0];
const SKIN_KEY = "ember:dice-skin";
const TUMBLE_KEY = "ember:dice-3d";
const EVENT = "ember:dice-look";

export type DiceLook = { skin: DiceSkin; tumble: boolean };

export function skinById(id: string | null | undefined): DiceSkin {
  return DICE_SKINS.find((s) => s.id === id) ?? DEFAULT_SKIN;
}

export function readDiceLook(): DiceLook {
  try {
    return {
      skin: skinById(localStorage.getItem(SKIN_KEY)),
      tumble: localStorage.getItem(TUMBLE_KEY) !== "off",
    };
  } catch {
    return { skin: DEFAULT_SKIN, tumble: true };
  }
}

export function saveDiceLook(look: Partial<{ skin: string; tumble: boolean }>): void {
  try {
    if (look.skin !== undefined) localStorage.setItem(SKIN_KEY, skinById(look.skin).id);
    if (look.tumble !== undefined) localStorage.setItem(TUMBLE_KEY, look.tumble ? "on" : "off");
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* storage blocked */
  }
}

export const DICE_LOOK_EVENT = EVENT;

/** Rotation for the cube's "settled" pose from a face value, so each result lands at a slightly different angle. */
export function restingTilt(value: number): { x: number; y: number } {
  const v = Math.abs(Math.trunc(value || 0));
  return { x: ((v * 37) % 24) - 12, y: ((v * 53) % 30) - 15 };
}
