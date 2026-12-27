import { createFileRoute } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import { AuthScreen, NewPasswordScreen, captureResetFlag, clearResetFlag, hasResetFlag } from "@/components/Auth";
import { ToastProvider } from "@/components/Toast";
import { ThemeProvider } from "@/components/ThemeProvider";
import { DiceRollerProvider } from "@/components/DiceRoller";
import { capturePendingJoin } from "@/lib/pendingJoin";
import { PageTurn } from "@/components/PageTurn";
import { turnDirection } from "@/lib/pageTurn";
import { SIDE_EVENT, parseSide, readSide, type Side } from "@/lib/side";
import { VerifyAccountScreen } from "@/components/VerifyAccountScreen";
import { gateFromCheck } from "@/lib/accountVerify";
import { lazyNamed } from "@/lib/lazyNamed";
import { clearLocalCopies, pullAccountStorage, signOutAccountStorage } from "@/lib/accountStorage";
import { WelcomePage } from "@/components/WelcomePage";
import { GuestLayer } from "@/components/GuestLayer";
import { FirstRunTour } from "@/components/FirstRunTour";
import {
  GUEST_CHANGED_EVENT, GUEST_LEAVE_EVENT, OPEN_SIGNUP_EVENT, endGuest, guestFlagOn, hasSeenWelcome, isGuest, markWelcomeSeen, startGuest,
} from "@/lib/guest";
import { guestDb, guestFiles } from "@/lib/guestDb";
import { planGuestImport, runGuestImport } from "@/lib/guestImport";
import { realSupabase } from "@/lib/db";
import { resetGuestTour } from "@/lib/tour";

// The big screens load only when they're needed, so the sign-in page and the
// first screen of a signed-in account don't wait for every other screen's code.
const loadJournal = () => import("@/components/Journal");
const loadSelect = () => import("@/components/CharacterSelect");
const loadDm = () => import("@/components/DmDashboard");
const Journal = lazyNamed(loadJournal, "Journal");
const CharacterSelect = lazyNamed(loadSelect, "CharacterSelect");
const CreateWizard = lazyNamed(() => import("@/components/CreateWizard"), "CreateWizard");
const NpcPage = lazyNamed(() => import("@/components/NpcPage"), "NpcPage");
const DmDashboard = lazyNamed(loadDm, "DmDashboard");

/** Start downloading the screen a signed-in account will most likely see first. */
function prefetchFirstScreen() {
  const go = (p: Promise<unknown>) => void p.catch(() => {});
  if (readSide() === "dm") go(loadDm());
  else {
    go(loadJournal());
    go(loadSelect());
  }
}

function Kindling() {
  return (
    <div className="min-h-screen flex items-center justify-center text-[var(--color-muted)] italic gap-3" role="status">
      <span className="j-spinner" /> Kindling the codex…
    </div>
  );
}

/**
 * What the server sends before the browser knows who's here. Search engines and
 * link previews only ever see this, so it carries the real welcome page, not just
 * a spinner. A small script in the page head (BOOT_SCRIPT in __root.tsx) marks
 * returning visitors (signed in, guest, or past the welcome page) before anything
 * paints, and for them CSS shows the spinner instead, so they never see the
 * welcome page flash.
 */
function BootScreen(props: { onGuest: () => void; onSignIn: () => void; onSignUp: () => void }) {
  return (
    <>
      <div className="boot-welcome">
        <WelcomePage {...props} embers={false} />
      </div>
      <div className="boot-kindling">
        <Kindling />
      </div>
    </>
  );
}

const SCREEN_ORDER = ["welcome", "auth", "verify", "password", "select", "create", "book", "dm"];
const screenRank = (screen: string) => (screen.startsWith("book:") ? "book" : screen);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Ember Codex — D&D Character Journal" },
      { name: "description", content: "A handcrafted dark-fantasy journal for your D&D character — track stats, spells, sessions, NPCs and gear." },
      { property: "og:title", content: "Ember Codex — D&D Character Journal" },
      { property: "og:description", content: "A dark-fantasy D&D journal for characters, campaigns, maps, combat, spells, and sessions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const db = supabase as any;
const LS_KEY = "ember-codex.active-character";

function Index() {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  // New accounts stay on "verify your email" until they prove it.
  const [mustVerify, setMustVerify] = useState<string | null>(null);
  // Player journal or DM table: two separate screens, remembered per device.
  const [side, setSide] = useState<Side>("player");
  // Exploring without an account (everything stays in this browser).
  const [guest, setGuest] = useState(false);
  // The sign-in screen, opened from the welcome page or from guest mode.
  const [authView, setAuthView] = useState<"in" | "up" | null>(null);
  const [welcome, setWelcome] = useState(true);
  // Said once after a guest's characters move into their new account.
  const [importNote, setImportNote] = useState<string | null>(null);

  useEffect(() => {
    setGuest(isGuest());
    setWelcome(!hasSeenWelcome());
    const onGuest = () => setGuest(isGuest());
    const onSignup = () => setAuthView("up");
    window.addEventListener(GUEST_CHANGED_EVENT, onGuest);
    window.addEventListener(OPEN_SIGNUP_EVENT, onSignup);
    return () => { window.removeEventListener(GUEST_CHANGED_EVENT, onGuest); window.removeEventListener(OPEN_SIGNUP_EVENT, onSignup); };
  }, []);

  /** A guest who has just signed in: move what they made into the account. */
  async function moveGuestWork(realUserId: string) {
    if (!guestFlagOn() || isGuest()) return;
    const plan = planGuestImport(guestDb().tables(), realUserId);
    const res = plan.length ? await runGuestImport(realSupabase as any, plan) : { characters: 0, failed: [] as string[] };
    if (res.failed.includes("characters")) {
      setImportNote("Your guest characters couldn't move into your account just now. They're still on this device, and we'll try again next time you open the app.");
      return;
    }
    guestDb().clear();
    void guestFiles().clear();
    endGuest();
    resetGuestTour();
    setGuest(false);
    if (res.characters) {
      setImportNote(
        `${res.characters === 1 ? "Your character" : `Your ${res.characters} characters`} from guest mode moved into your account.` +
          (res.failed.length ? " A few parts didn't come along; check their sheets." : ""),
      );
    }
  }

  useEffect(() => {
    setSide(readSide());
    const onSide = (e: Event) => setSide(parseSide((e as CustomEvent).detail));
    window.addEventListener(SIDE_EVENT, onSide);
    return () => window.removeEventListener(SIDE_EVENT, onSide);
  }, []);

  async function reload(preferActive?: string | null) {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      setUserId(null); setCharacters([]); setActiveId(null);
      setReady(true);
      return;
    }
    setUserId(u.user.id);
    prefetchFirstScreen();
    const { data: verified, error: verifyError } = await db.rpc("is_verified_account");
    if (gateFromCheck(verified, verifyError) === "verify") {
      setMustVerify(u.user.email ?? "");
      setCharacters([]); setActiveId(null);
      setReady(true);
      return;
    }
    setMustVerify(null);
    if (hasResetFlag()) setSettingPassword(true);
    await moveGuestWork(u.user.id);
    // Bring this account's saved odds and ends (read markers, timers, trackers) to this device too.
    const [{ data: chars }] = await Promise.all([
      db.from("characters").select("*").eq("user_id", u.user.id).order("created_at", { ascending: true }),
      pullAccountStorage(u.user.id),
    ]);
    const list: Character[] = chars ?? [];
    setCharacters(list);
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(LS_KEY) : null;
    const preferred = preferActive ?? stored;
    const found = list.find((c) => c.id === preferred);
    setActiveId(found ? found.id : null);
    setCreating(false);
    setReady(true);
  }

  useEffect(() => {
    capturePendingJoin();
    captureResetFlag();
    // A saved sign-in means a journal or DM screen comes next: fetch its code
    // while the account check runs, instead of after it.
    try {
      if (Object.keys(window.localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token"))) prefetchFirstScreen();
    } catch { /* storage blocked */ }
    reload();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(LS_KEY);
          window.localStorage.removeItem("ember-codex.side");
          clearLocalCopies();
          Object.keys(window.localStorage)
            .filter((k) => k.startsWith("sb-") && k.endsWith("-auth-token"))
            .forEach((k) => window.localStorage.removeItem(k));
        }
        setUserId(null);
        setCharacters([]);
        setActiveId(null);
        setCreating(false);
        setSide("player");
        setSettingPassword(false);
        setMustVerify(null);
        clearResetFlag();
        setAuthView(null);
        // A guest who signed in and back out goes back to exploring.
        if (isGuest()) { setGuest(true); void reload(); return; }
        setGuest(false);
        setReady(true);
        return;
      }
      if (event === "PASSWORD_RECOVERY") {
        // A reset code signs in with this event (not SIGNED_IN), so load the account here too.
        setSettingPassword(true);
        if (session?.user) reload();
      }
      if (event === "SIGNED_IN" && session?.user) {
        setAuthView(null);
        setGuest(isGuest());
        if (hasResetFlag()) setSettingPassword(true);
        reload();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function signOut() {
    // A guest has no account to sign out of: ask before their work on this device goes.
    if (isGuest()) { window.dispatchEvent(new Event(GUEST_LEAVE_EVENT)); return; }
    await signOutAccountStorage();
    try { await supabase.auth.signOut(); } catch { /* ignore */ }
  }

  function enterGuest() {
    startGuest();
    setGuest(true);
    setAuthView(null);
    setWelcome(false);
    setReady(false);
    void reload();
  }

  function leaveGuest() {
    guestDb().clear();
    void guestFiles().clear();
    endGuest();
    resetGuestTour();
    try {
      window.localStorage.removeItem(LS_KEY);
      window.localStorage.removeItem("ember-codex.side");
    } catch { /* storage blocked */ }
    setGuest(false);
    setSide("player");
    setUserId(null); setCharacters([]); setActiveId(null); setCreating(false);
    setWelcome(true);
  }

  function openAuth(mode: "in" | "up") {
    markWelcomeSeen();
    setWelcome(false);
    setAuthView(mode);
  }

  function selectActive(id: string | null) {
    setActiveId(id);
    if (typeof window !== "undefined") {
      if (id) window.localStorage.setItem(LS_KEY, id);
      else window.localStorage.removeItem(LS_KEY);
    }
  }

  // Which screen is showing, so moving between them turns a page.
  const activeForTurn = characters.find((c) => c.id === activeId) ?? null;
  const screen = authView ? "auth"
    : !userId ? (welcome ? "welcome" : "auth")
    : mustVerify !== null ? "verify"
    : settingPassword ? "password"
    : side === "dm" ? "dm"
    : creating || characters.length === 0 ? "create"
    : !activeForTurn ? "select"
    : `book:${activeForTurn.id}`;
  const lastScreen = useRef(screen);
  const screenDir = turnDirection(SCREEN_ORDER, screenRank(lastScreen.current), screenRank(screen));
  useEffect(() => {
    if (lastScreen.current !== screen) {
      lastScreen.current = screen;
      if (window.scrollY > 0) window.scrollTo({ top: 0 });
    }
  }, [screen]);

  if (!ready) {
    return <BootScreen onGuest={enterGuest} onSignIn={() => openAuth("in")} onSignUp={() => openAuth("up")} />;
  }

  const active = characters.find((c) => c.id === activeId) ?? null;

  async function saveCharacterTheme(patch: { theme?: any; custom_theme?: any }) {
    if (!active) return;
    await db.from("characters").update(patch).eq("id", active.id);
    setCharacters((cs) => cs.map((c) => (c.id === active.id ? { ...c, ...patch } : c)));
  }

  return (
    <ThemeProvider character={active} onSaveCharacterTheme={saveCharacterTheme}>
      <ToastProvider>
        <DiceRollerProvider>
          {guest && !authView && userId && (
            <>
              <GuestLayer onSignUp={() => openAuth("up")} onSignIn={() => openAuth("in")} onLeave={leaveGuest} />
              <FirstRunTour kind="guest" />
            </>
          )}
          {importNote && (
            <div className="relative z-[70] flex items-center justify-center gap-3 px-3 py-2 text-sm border-b border-[rgba(255,106,0,0.3)] bg-[rgba(20,12,4,0.92)]" role="status">
              <span>{importNote}</span>
              <button className="j-btn j-btn-ghost !py-0.5 !px-3 text-sm" onClick={() => setImportNote(null)}>OK</button>
            </div>
          )}
          <PageTurn pageKey={screen} direction={screenDir} resetScroll>
          <Suspense fallback={<Kindling />}>
          {authView ? (
            <AuthScreen
              key={authView}
              initialMode={authView}
              fromGuest={guestFlagOn()}
              onBack={() => { setAuthView(null); if (!guest) setWelcome(true); }}
            />
          ) : !userId && welcome ? (
            <WelcomePage onGuest={enterGuest} onSignIn={() => openAuth("in")} onSignUp={() => openAuth("up")} />
          ) : !userId ? (
            <AuthScreen onBack={() => setWelcome(true)} />
          ) : mustVerify !== null ? (
            <VerifyAccountScreen email={mustVerify} onVerified={() => reload()} onSignOut={signOut} />
          ) : settingPassword ? (
            <NewPasswordScreen onDone={() => setSettingPassword(false)} />
          ) : side === "dm" ? (
            <DmDashboard userId={userId} onSignOut={signOut} />
          ) : creating || characters.length === 0 ? (
            <CreateWizard
              userId={userId}
              onDone={async (newId?: string) => {
                await reload(newId ?? null);
                if (newId) selectActive(newId);
              }}
              onCancel={characters.length > 0 ? () => setCreating(false) : undefined}
              onSignOut={signOut}
            />
          ) : !active ? (
            <CharacterSelect
              userId={userId}
              characters={characters}
              onPlay={(id) => selectActive(id)}
              onCreate={() => setCreating(true)}
              onDeleted={() => reload(null)}
              onSignOut={signOut}
            />
          ) : active.character_type === "npc" ? (
            <NpcPage
              key={active.id}
              initial={active}
              characters={characters}
              onSwitch={(id) => selectActive(id)}
              onBackToSelect={() => selectActive(null)}
              onCreateNew={() => setCreating(true)}
              onSignOut={signOut}
            />
          ) : (
            <Journal
              key={active.id}
              initial={active}
              userId={userId}
              characters={characters}
              onSwitch={(id) => selectActive(id)}
              onBackToSelect={() => selectActive(null)}
              onCreateNew={() => setCreating(true)}
              onSignOut={signOut}
            />
          )}
          </Suspense>
          </PageTurn>
        </DiceRollerProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
