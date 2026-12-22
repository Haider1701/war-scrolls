/**
 * Guest mode: people can try Ember Chronicle without an account. Everything a
 * guest makes stays in this browser (see guestDb.ts) and never reaches the
 * server. A few things need a real account, because they reach other people,
 * cost money to run or leave the device; those show a "make a free account"
 * prompt instead. When a guest signs up, their characters move into the new
 * account (see guestImport.ts).
 */

export const GUEST_FLAG_KEY = "ember-codex.guest";
export const WELCOME_SEEN_KEY = "ember-codex.welcome-seen";
export const GUEST_USER_ID = "00000000-0000-4000-8000-000000000ae5";
export const GUEST_EMAIL = "guest@this-device";

/** Fired on window with detail { feature } when a guest tries something that needs an account. */
export const GUEST_BLOCKED_EVENT = "ember:guest-blocked";
/** Fired on window when guest mode starts or ends. */
export const GUEST_CHANGED_EVENT = "ember:guest-changed";
/** Fired on window when a guest presses Sign Out: asks before their work is deleted. */
export const GUEST_LEAVE_EVENT = "ember:guest-leave";
/** Fired on window to open the sign-up screen from anywhere. */
export const OPEN_SIGNUP_EVENT = "ember:open-signup";

/** How much a guest can make before an account is needed. */
export const GUEST_LIMITS = { characters: 3 } as const;

/** What needs an account, in words a person reads on the prompt. */
export const ACCOUNT_FEATURES = {
  campaign: "Starting your own campaign",
  join: "Joining a campaign and inviting players",
  chat: "Chat, voice rooms and live sessions with your party",
  ai: "AI portraits, backstories and DM helpers",
  export: "Exporting a character sheet",
  upload: "Saving character portraits",
  discord: "Linking Discord",
  share: "Sharing rolls and sheets with your DM",
  limit: `More than ${GUEST_LIMITS.characters} characters`,
  table: "This live table tool",
} as const;
export type AccountFeature = keyof typeof ACCOUNT_FEATURES;

function ls(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

// The sign-in can be kept outside localStorage (the editor preview), so the
// client also tells us when a real session starts or ends.
let realSessionSeen = false;
export function noteRealSession(on: boolean) {
  realSessionSeen = on;
}

/** True when this browser holds a real sign-in. */
export function hasRealSession(): boolean {
  if (realSessionSeen) return true;
  const store = ls();
  if (!store) return false;
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) return true;
    }
  } catch {
    /* storage blocked */
  }
  return false;
}

/** Guest mode was chosen on this device (it may be waiting to move into a new account). */
export function guestFlagOn(): boolean {
  return ls()?.getItem(GUEST_FLAG_KEY) === "1";
}

/** Guest mode is running: chosen, and nobody is signed in. */
export function isGuest(): boolean {
  return guestFlagOn() && !hasRealSession();
}

export function startGuest() {
  try {
    ls()?.setItem(GUEST_FLAG_KEY, "1");
    ls()?.setItem(WELCOME_SEEN_KEY, "1");
  } catch {
    /* private mode */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(GUEST_CHANGED_EVENT));
}

export function endGuest() {
  try {
    ls()?.removeItem(GUEST_FLAG_KEY);
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(GUEST_CHANGED_EVENT));
}

export function hasSeenWelcome(): boolean {
  return ls()?.getItem(WELCOME_SEEN_KEY) === "1";
}

export function markWelcomeSeen() {
  try {
    ls()?.setItem(WELCOME_SEEN_KEY, "1");
  } catch {
    /* private mode */
  }
}

/** Show the "this needs an account" prompt. Returns false so callers can `return requireAccount(...)`. */
export function requireAccount(feature: AccountFeature): false {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GUEST_BLOCKED_EVENT, { detail: { feature } }));
  }
  return false;
}

/** For a button: true when the action may go ahead, otherwise shows the prompt. */
export function allowForGuest(feature: AccountFeature): boolean {
  return isGuest() ? requireAccount(feature) : true;
}

export function openSignup() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_SIGNUP_EVENT));
}

export const GUEST_USER = {
  id: GUEST_USER_ID,
  aud: "guest",
  role: "guest",
  email: GUEST_EMAIL,
  app_metadata: { provider: "guest" },
  user_metadata: { guest: true },
  is_anonymous: true,
  created_at: "2026-01-01T00:00:00.000Z",
};
