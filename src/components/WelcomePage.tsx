import { useState } from "react";
import { Embers } from "./Embers";
import { ACCOUNT_FEATURES, GUEST_LIMITS } from "@/lib/guest";
import { Glyph } from "@/components/ui/Glyph";

/** The intro video in public/intro. If it can't play, the page shows the rest alone. */
export const INTRO_VIDEO = "/intro/ember-chronicle-intro.mp4";
export const INTRO_POSTER = "/intro/ember-chronicle-poster.jpg";

type Feature = { icon: string; title: string; body: string };

/** The app has two sides, like the two pages of an open book: the player's journal and the DM's desk. */
const PLAYER_SIDE: Feature[] = [
  {
    icon: "📖",
    title: "Character journal",
    body: "Stats, spells, gear, sessions, NPCs and backstory. It saves as you type.",
  },
  {
    icon: "🎲",
    title: "Dice and combat",
    body: "3D dice, HP, spell slots and conditions in one place during a fight.",
  },
  {
    icon: "🔎",
    title: "Find anything",
    body: "Search every spell, NPC, place and note, and jump straight to it.",
  },
  {
    icon: "💬",
    title: "Chat and voice",
    body: "Text channels, voice rooms and private messages, and it works with Discord too.",
  },
];

const DM_SIDE: Feature[] = [
  {
    icon: "🏰",
    title: "Campaign manager",
    body: "Quests, lore, handouts, factions and NPCs, revealed to players when you choose.",
  },
  {
    icon: "🗺️",
    title: "Maps and the live table",
    body: "Build maps, place tokens, walls and fog, and run the session from one screen.",
  },
  {
    icon: "🎵",
    title: "Music and sounds",
    body: "Set the mood with music and table sounds your players hear too.",
  },
  {
    icon: "✨",
    title: "Generators",
    body: "Names, loot, shops, encounters and ready-made adventures to start tonight.",
  },
];

/** How someone actually gets going, in order. */
const STEPS: { title: string; body: string }[] = [
  {
    title: "Try it as a guest",
    body: "Open the sample character or a ready-made adventure. There's nothing to fill in.",
  },
  {
    title: "Make it yours",
    body: "Build your own character, or prep a campaign with quests, lore and maps.",
  },
  {
    title: "Bring your party",
    body: "Make a free account, share your campaign's join code and play live together.",
  },
];

const GUEST_CAN = [
  "Up to " + GUEST_LIMITS.characters + " characters with full sheets",
  "Dice, HP, spells and gear",
  "Ready-made adventures on the DM side, with quests, lore and maps",
  "The map builder, generators and music player",
];

const ACCOUNT_ADDS = [
  ACCOUNT_FEATURES.campaign,
  ACCOUNT_FEATURES.join,
  ACCOUNT_FEATURES.chat,
  ACCOUNT_FEATURES.export,
  ACCOUNT_FEATURES.ai,
  "Your work saved to your account, on every device",
];

function Side({
  id,
  title,
  who,
  items,
}: {
  id: string;
  title: string;
  who: string;
  items: Feature[];
}) {
  return (
    <div className="wl-leaf" role="group" aria-labelledby={id}>
      <h3 id={id} className="j-h text-xl">
        {title}
      </h3>
      <p className="text-sm text-[var(--color-muted)] italic">{who}</p>
      <ul className="mt-3 space-y-3">
        {items.map((f) => (
          <li key={f.title} className="wl-feature">
            <span className="wl-feature-icon" aria-hidden>
              <Glyph g={f.icon} />
            </span>
            <span>
              <span className="block font-semibold text-[var(--color-ink)]">{f.title}</span>
              <span className="block text-sm text-[var(--color-muted)]">{f.body}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** First page for someone who isn't signed in: what the app does, with a way in that needs no account. */
export function WelcomePage({
  onGuest,
  onSignIn,
  onSignUp,
  embers = true,
}: {
  onGuest: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
  /** Off for the server-rendered copy: the embers are placed at random, so they'd differ from the browser's. */
  embers?: boolean;
}) {
  const [videoOk, setVideoOk] = useState(true);
  return (
    <div className="min-h-screen relative">
      {embers && <Embers />}
      <main className="relative max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <header className="text-center">
          <h1 className="j-h text-4xl sm:text-6xl j-glow-text">Ember Chronicle</h1>
          <p className="mt-3 text-lg sm:text-xl text-[var(--color-ink)] max-w-2xl mx-auto">
            Your whole D&amp;D table in one book: characters, campaigns, maps, dice, music and your
            party's chat. For players and Dungeon Masters.
          </p>
          <div className="wl-cta mt-6">
            <button
              className="j-btn j-btn-primary wl-cta-main"
              onClick={onGuest}
              data-testid="welcome-guest"
            >
              Play now as a guest
            </button>
            <button className="j-btn j-btn-ghost" onClick={onSignUp}>
              Create free account
            </button>
          </div>
          <p className="mt-3 text-sm text-[var(--color-muted)]">
            No account needed to try it. Already have one?{" "}
            <button className="wl-link" onClick={onSignIn}>
              Sign in
            </button>
          </p>
        </header>

        {videoOk && (
          <section className="mt-8 sm:mt-10 j-page p-2 sm:p-3" aria-label="Intro video">
            <video
              className="w-full rounded-md block"
              src={INTRO_VIDEO}
              poster={INTRO_POSTER}
              autoPlay
              muted
              loop
              playsInline
              controls
              preload="metadata"
              onError={() => setVideoOk(false)}
            >
              A short video of what Ember Chronicle can do.
            </video>
          </section>
        )}

        <section className="mt-12" aria-labelledby="welcome-steps">
          <h2 id="welcome-steps" className="j-h text-2xl text-center">
            Start in three steps
          </h2>
          <ol className="wl-steps mt-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="wl-step">
                <span className="wl-step-num" aria-hidden>
                  {i + 1}
                </span>
                <span>
                  <span className="block j-h text-lg">{s.title}</span>
                  <span className="block text-sm text-[var(--color-muted)]">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-12" aria-labelledby="welcome-sides">
          <h2 id="welcome-sides" className="j-h text-2xl text-center">
            One book, two sides
          </h2>
          <p className="text-center text-[var(--color-muted)] mt-1">
            Switch between your journal and the Dungeon Master's desk any time.
          </p>
          <div className="wl-book j-page mt-6">
            <Side
              id="wl-play"
              title="If you play"
              who="Your character's journal"
              items={PLAYER_SIDE}
            />
            <div className="wl-spine" aria-hidden />
            <Side
              id="wl-run"
              title="If you run the game"
              who="The Dungeon Master's desk"
              items={DM_SIDE}
            />
          </div>
        </section>

        <section className="mt-12 j-card p-5 sm:p-6" aria-labelledby="welcome-free">
          <h2 id="welcome-free" className="j-h text-2xl text-center">
            Free either way
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 mt-4">
            <div>
              <h3 className="j-h text-lg">As a guest</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {GUEST_CAN.map((t) => (
                  <li key={t} className="wl-tick">
                    {t}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs italic text-[var(--color-muted)]">
                Everything stays on this device.
              </p>
            </div>
            <div>
              <h3 className="j-h text-lg">A free account adds</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {ACCOUNT_ADDS.map((t) => (
                  <li key={t} className="wl-star">
                    {t}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs italic text-[var(--color-muted)]">
                Your guest characters come with you.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-12 text-center">
          <h2 className="j-h text-2xl">Ready to roll?</h2>
          <div className="wl-cta mt-4">
            <button className="j-btn j-btn-primary wl-cta-main" onClick={onGuest}>
              Play now as a guest
            </button>
            <button className="j-btn j-btn-ghost" onClick={onSignUp}>
              Create free account
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
