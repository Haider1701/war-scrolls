import { useState } from "react";
import { Embers } from "./Embers";
import { ACCOUNT_FEATURES, GUEST_LIMITS } from "@/lib/guest";

/** The intro video in public/intro. If it can't play, the page shows the feature list alone. */
export const INTRO_VIDEO = "/intro/ember-chronicle-intro.mp4";
export const INTRO_POSTER = "/intro/ember-chronicle-poster.jpg";

const FEATURES: { icon: string; title: string; body: string }[] = [
  {
    icon: "📖",
    title: "Character journal",
    body: "A living sheet for stats, spells, gear, sessions, NPCs and backstory. It saves as you type.",
  },
  {
    icon: "🏰",
    title: "Campaign manager",
    body: "Quests, lore, handouts, factions and NPCs, linked to each other and revealed when you choose.",
  },
  {
    icon: "🗺️",
    title: "World and battle maps",
    body: "Build maps with the map maker or generator, place tokens, walls and fog, and pin your world.",
  },
  {
    icon: "🎲",
    title: "Dice and combat",
    body: "3D dice, initiative, HP and conditions in one place during a fight.",
  },
  {
    icon: "🎵",
    title: "Music and sounds",
    body: "Set the mood with the music player and table sounds.",
  },
  {
    icon: "💬",
    title: "Chat and voice",
    body: "Text channels, voice rooms and private messages for your party, and it works with Discord too.",
  },
  {
    icon: "🔎",
    title: "Find anything",
    body: "Search every spell, NPC, place and note, and jump straight to it.",
  },
  {
    icon: "✨",
    title: "Generators",
    body: "Names, loot, shops, encounters and ready-made adventures to start tonight.",
  },
];

const GUEST_CAN = [
  "Make up to " + GUEST_LIMITS.characters + " characters and play with their sheets",
  "Roll dice, track HP, spells and gear",
  "Open a ready-made adventure on the DM side and try its quests, lore and maps",
  "Build maps, use the generators and the music player",
];

const ACCOUNT_ONLY = [
  ACCOUNT_FEATURES.campaign,
  ACCOUNT_FEATURES.join,
  ACCOUNT_FEATURES.chat,
  ACCOUNT_FEATURES.export,
  ACCOUNT_FEATURES.ai,
];

/** First page for someone who isn't signed in: what the app does, with a way in that needs no account. */
export function WelcomePage({
  onGuest,
  onSignIn,
  onSignUp,
}: {
  onGuest: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
}) {
  const [videoOk, setVideoOk] = useState(true);
  return (
    <div className="min-h-screen relative">
      <Embers />
      <main className="relative max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <header className="text-center">
          <div className="text-xs uppercase tracking-[0.3em] text-[var(--color-muted)]">
            For players and Dungeon Masters
          </div>
          <h1 className="j-h text-4xl sm:text-6xl mt-2 j-glow-text">Ember Chronicle</h1>
          <p className="mt-3 text-lg sm:text-xl text-[var(--color-ink)] max-w-2xl mx-auto">
            Your whole D&amp;D table in one book: characters, campaigns, maps, dice, music and your
            party's chat.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button className="j-btn text-lg px-6" onClick={onGuest} data-testid="welcome-guest">
              Try it now, no account needed
            </button>
            <button className="j-btn j-btn-ghost" onClick={onSignUp}>
              Create free account
            </button>
            <button className="j-btn j-btn-ghost" onClick={onSignIn}>
              Sign in
            </button>
          </div>
          <p className="mt-2 text-xs text-[var(--color-muted)] italic">
            As a guest, everything stays on this device. Make an account later and your characters
            come with you.
          </p>
        </header>

        {videoOk && (
          <section className="mt-10 j-page p-2 sm:p-3" aria-label="Intro video">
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

        <section className="mt-10" aria-labelledby="welcome-features">
          <h2 id="welcome-features" className="j-h text-2xl text-center">
            Everything at one table
          </h2>
          <div className="j-divider-ornate">✦ ✦ ✦</div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="j-card p-4">
                <div className="text-3xl" aria-hidden>
                  {f.icon}
                </div>
                <h3 className="j-h text-lg mt-2">{f.title}</h3>
                <p className="text-sm text-[var(--color-muted)] mt-1">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2" aria-label="Guest and account">
          <div className="j-card p-5">
            <h2 className="j-h text-xl">Try it as a guest</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {GUEST_CAN.map((t) => (
                <li key={t}>✓ {t}</li>
              ))}
            </ul>
          </div>
          <div className="j-card p-5">
            <h2 className="j-h text-xl">With a free account</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {ACCOUNT_ONLY.map((t) => (
                <li key={t}>✦ {t}</li>
              ))}
              <li>✦ Your work saved to your account, on every device</li>
            </ul>
          </div>
        </section>

        <section className="mt-10 text-center">
          <h2 className="j-h text-2xl">Ready to roll?</h2>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <button className="j-btn px-6" onClick={onGuest}>
              Start exploring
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
