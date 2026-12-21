/** First-run tours, shown once per device for players and for DMs. */

export type TourKind = "player" | "dm";
export type TourStep = { title: string; body: string };

export const TOURS: Record<TourKind, TourStep[]> = {
  player: [
    {
      title: "Welcome to your journal",
      body: "Each tab along the top is a page of your character's book. Your writing saves by itself as you type.",
    },
    {
      title: "Find anything fast",
      body: "Press 🔍 Search, or Ctrl+K (Cmd+K on a Mac), to find a spell, an NPC, a session or a note and jump straight to it.",
    },
    {
      title: "Play at the table",
      body: "The ⚔ Table page keeps HP, spell slots and conditions in one place during a game. The Dice Tray rolls for you.",
    },
    {
      title: "Make it yours",
      body: "The ☰ menu lists your pages: Campaigns to join with a code from your DM, Themes, Settings for text size and page turns, and more.",
    },
  ],
  dm: [
    {
      title: "Your Dungeon Master side",
      body: "Your DM space, apart from your journal. Switch with 🎭 Player | 🏰 Dungeon Master at the top. Make a campaign from the left list, or start with the sample campaign.",
    },
    {
      title: "Invite your players",
      body: "Share the join code or the 🔗 Invite Link. Players join from Campaigns in their journal's ☰ menu and appear in the Player Roster.",
    },
    {
      title: "Run the session",
      body: "Quests, Handouts and Lore stay hidden until you reveal them. Combat, Monsters and DM Tools help in the middle of a fight.",
    },
    {
      title: "Find anything fast",
      body: "Press 🔍 Search, or Ctrl+K (Cmd+K on a Mac), to jump to any quest, lore page or handout in this campaign.",
    },
  ],
};

const key = (kind: TourKind) => `ember-codex.tour.${kind}`;
export const TOUR_REPLAY_EVENT = "ember:replay-tour";

export function hasSeenTour(kind: TourKind): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(key(kind)) === "seen";
  } catch {
    return true;
  }
}

export function markTourSeen(kind: TourKind) {
  try {
    window.localStorage.setItem(key(kind), "seen");
  } catch {
    /* private mode */
  }
}

/** Shows the tours again, starting now. */
export function replayTours() {
  try {
    window.localStorage.removeItem(key("player"));
    window.localStorage.removeItem(key("dm"));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(TOUR_REPLAY_EVENT));
}
