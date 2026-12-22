/**
 * First-run tours, shown once per device: for players, for DMs, and for guests.
 * A step can point at a part of the screen (target is a CSS selector); when that
 * part isn't on screen, the tip shows in the middle instead. Every tour can be skipped.
 */

export type TourKind = "player" | "dm" | "guest";
export type TourStep = { title: string; body: string; target?: string };

export const TOURS: Record<TourKind, TourStep[]> = {
  player: [
    { title: "Welcome to your journal", body: "Each tab along the top is a page of your character's book. Your writing saves by itself as you type.", target: '[aria-label="Journal pages"]' },
    { title: "Find anything fast", body: "Press 🔍 Search, or Ctrl+K (Cmd+K on a Mac), to find a spell, an NPC, a session or a note and jump straight to it.", target: 'button[aria-label^="Search this journal"]' },
    { title: "Play at the table", body: "The ⚔ Table page keeps HP, spell slots and conditions in one place during a game. The Dice Tray rolls for you." },
    { title: "Make it yours", body: "The ☰ menu lists your pages: Campaigns to join with a code from your DM, Themes, Settings for text size and page turns, and more.", target: ".j-burger" },
  ],
  dm: [
    { title: "Your Dungeon Master side", body: "Your DM space, apart from your journal. Switch sides here. Make a campaign from the left list, or start with a sample adventure.", target: ".j-side-switch" },
    { title: "Invite your players", body: "Share the join code or the 🔗 Invite Link. Players join from Campaigns in their journal's ☰ menu and appear in the Player Roster." },
    { title: "Run the session", body: "Quests, Handouts and Lore stay hidden until you reveal them. Combat, Monsters and DM Tools help in the middle of a fight." },
    { title: "Find anything fast", body: "Press 🔍 Search, or Ctrl+K (Cmd+K on a Mac), to jump to any quest, lore page or handout in this campaign.", target: ".j-burger" },
  ],
  guest: [
    { title: "Welcome, adventurer", body: "You're exploring as a guest, so there's nothing to sign up for yet. What you make stays on this device. Skip these tips any time.", target: '[data-testid="guest-bar"]' },
    { title: "Start with a character", body: "Pick Player Character to make one in a minute, or try the sample one. Their sheet, dice, spells and gear all work as a guest.", target: '[data-tour="pick-character"]' },
    { title: "Try the DM side", body: "Switch to Dungeon Master to open a ready-made adventure with quests, lore, NPCs and maps.", target: '.j-side-switch, [data-tour="dm-side"]' },
    { title: "When you're ready", body: "Your own campaign, inviting players, chat and voice, sheet export and AI tools need a free account. Your characters come with you.", target: '[data-testid="guest-bar"] .j-btn' },
  ],
};

const key = (kind: TourKind) => `ember-codex.tour.${kind}`;
export const TOUR_REPLAY_EVENT = "ember:replay-tour";

export function hasSeenTour(kind: TourKind): boolean {
  if (typeof window === "undefined") return true;
  try { return window.localStorage.getItem(key(kind)) === "seen"; } catch { return true; }
}

export function markTourSeen(kind: TourKind) {
  try { window.localStorage.setItem(key(kind), "seen"); } catch { /* private mode */ }
}

/** Forget the guest tour, so the next guest on this device sees it. */
export function resetGuestTour() {
  try { window.localStorage.removeItem(key("guest")); } catch { /* private mode */ }
}

/** Shows the tours again, starting now. */
export function replayTours() {
  try {
    window.localStorage.removeItem(key("player"));
    window.localStorage.removeItem(key("dm"));
    window.localStorage.removeItem(key("guest"));
  } catch { /* private mode */ }
  window.dispatchEvent(new Event(TOUR_REPLAY_EVENT));
}

export type Box = { top: number; left: number; width: number; height: number };

/**
 * Where the tip card goes for a highlighted box: below it when there's room, else above,
 * kept inside the screen. Pure, for tests.
 */
export function placeTip(box: Box, card: { width: number; height: number }, view: { width: number; height: number }, gap = 12) {
  const below = box.top + box.height + gap;
  const fitsBelow = below + card.height <= view.height - 8;
  const top = fitsBelow ? below : Math.max(8, box.top - gap - card.height);
  const left = Math.min(Math.max(8, box.left + box.width / 2 - card.width / 2), Math.max(8, view.width - card.width - 8));
  return { top, left, side: fitsBelow ? ("below" as const) : ("above" as const) };
}
