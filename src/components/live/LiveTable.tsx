import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/db";
import { DmBattleMapPanel } from "@/components/battle/DmBattleMapPanel";
import { PlayerBattleMapTab } from "@/components/battle/PlayerBattleMapTab";
import { CombatTracker } from "@/components/combat/CombatTracker";
import { Soundboard, SoundsPlayingBar, shareSoundsWith, useSoundsPlaying } from "@/components/campaign/Soundboard";
import { PlayerTableSound } from "./TableSound";
import { PartyRollsFeed } from "@/components/campaign/PartyRolls";
import { MonsterLibrary } from "@/components/campaign/MonsterLibrary";
import { DmHandoutPanel } from "@/components/campaign/HandoutPanels";
import { DmQuestPanel } from "@/components/campaign/QuestPanels";
import { DmToolsPanel } from "@/components/campaign/DmToolsPanel";
import { useToast } from "@/components/Toast";
import { LiveParty } from "./LiveParty";
import { ChatLobbyView } from "./ChatLobby";
import { useLobbyPresence } from "@/lib/useLobby";
import {
  elapsedMs,
  formatClock,
  formatShort,
  isRunning,
  liveAction,
  useLiveSession,
  useNow,
  type LiveSession,
} from "@/lib/liveSession";
import type { Character } from "@/lib/types";
import { ArrowLeftIcon, BellOffIcon, MenuIcon, MessageSquareIcon, MicIcon, PanelRightCloseIcon, PauseIcon, PencilIcon, PlayIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

/** The DM's players, as the DM screen already has them. */
export type LiveMember = {
  player_user_id: string;
  player_name: string;
  character_id: string | null;
  character?: Character;
};

type PanelId = "party" | "combat" | "sounds" | "rolls" | "chat" | "monsters" | "handouts" | "quests" | "tools";

type PanelGroup = "table" | "mood" | "prep";

type PanelDef = {
  id: PanelId;
  icon: string;
  label: string;
  /** One line under the panel's name, so the DM knows what it's for mid-game. */
  hint: string;
  group: PanelGroup;
  /** Opens in the wider panel the first time (lists and builders need the room). */
  wide?: boolean;
};

/** The DM's tools, in the order of the rail. Keys 1–9 open them in this order. */
export const DM_PANELS: PanelDef[] = [
  { id: "party", icon: "👥", label: "Party", hint: "Who's here, their HP and conditions", group: "table" },
  { id: "combat", icon: "⚔️", label: "Initiative", hint: "Turn order and HP during a fight", group: "table", wide: true },
  { id: "rolls", icon: "🎲", label: "Rolls", hint: "Dice your players share, and roll requests", group: "table" },
  { id: "chat", icon: "💬", label: "Chat", hint: "Messages, voice rooms and private notes", group: "table" },
  { id: "sounds", icon: "🎵", label: "Sounds", hint: "Music, weather and monster sounds for the table", group: "mood" },
  { id: "monsters", icon: "🐉", label: "Monsters", hint: "Look up monsters and build an encounter", group: "prep", wide: true },
  { id: "handouts", icon: "📨", label: "Handouts", hint: "Send notes and pictures to your players", group: "prep" },
  { id: "quests", icon: "📜", label: "Quests", hint: "The quest log your players see", group: "prep" },
  { id: "tools", icon: "🧰", label: "DM Tools", hint: "Whispers, session prep, random tables and the date", group: "prep" },
];

export const PLAYER_PANELS: PanelDef[] = [
  { id: "party", icon: "👥", label: "Party", hint: "Who's at the table and how they're doing", group: "table" },
  { id: "chat", icon: "💬", label: "Chat", hint: "Messages, voice rooms and private notes", group: "table" },
];

const GROUP_LABEL: Record<PanelGroup, string> = { table: "At the table", mood: "Mood", prep: "Prep and reference" };

/** Which tool was open last and which ones the DM widened, kept on this device. */
const PANEL_KEY = "ember.liveTable.panel";
const WIDE_KEY = "ember.liveTable.wide";
const SETUP_KEY = "ember.liveTable.setupHidden";
/** The DM's clock pauses after this long with the page hidden, or with no player online. */
const AWAY_PAUSE_MS = 10 * 60_000;
const ALONE_PAUSE_MS = 15 * 60_000;
function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeStored(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: just don't remember */ }
}

/** True when a key press is meant for a text box, not a shortcut. */
function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** The session clock in the top bar. Everyone sees the same time. */
export function SessionClock({ session, big = false }: { session: LiveSession | null; big?: boolean }) {
  const now = useNow(1000);
  if (!session) return null;
  const paused = !!session.paused_at && !session.ended_at;
  return (
    <span
      className={`lt-clock ${paused ? "is-paused" : ""} ${session.ended_at ? "is-ended" : ""} ${big ? "is-big" : ""}`}
      role="timer"
      aria-label={`${session.ended_at ? "Session lasted" : paused ? "Session paused at" : "Session running for"} ${formatShort(elapsedMs(session, now))}`}
    >
      <span className="lt-clock-dot" aria-hidden />
      <span className="tabular-nums">{formatClock(elapsedMs(session, now))}</span>
      {paused && <span className="lt-clock-tag">Break</span>}
    </span>
  );
}

/** What the DM does before the first roll, in order. Shown until the session starts or they hide it. */
function SetupSteps({ playersOnline, onHide }: { playersOnline: number | null; onHide: () => void }) {
  const steps: { title: string; body: string }[] = [
    { title: "Choose the map", body: "Pick it at the top of the map, then tick Show to players under Board." },
    {
      title: "Gather your players",
      body:
        playersOnline == null
          ? "They open the live table from their journal once they've joined your campaign."
          : playersOnline === 0
            ? "Nobody else is here yet. They open the live table from their journal."
            : `${playersOnline} ${playersOnline === 1 ? "player is" : "players are"} here now.`,
    },
    { title: "Start the session", body: "Press ▶ Start when everyone's ready. The session clock starts for the whole table." },
  ];
  return (
    <section className="lt-setup" aria-labelledby="lt-setup-title">
      <div className="lt-setup-head">
        <h2 id="lt-setup-title" className="lt-setup-title">Before you start</h2>
        <button type="button" className="wl-link text-xs" onClick={onHide}>Hide these steps</button>
      </div>
      <ol className="lt-setup-list">
        {steps.map((s, i) => (
          <li key={s.title} className="lt-setup-step">
            <span className="lt-setup-num" aria-hidden>{i + 1}</span>
            <span className="min-w-0">
              <span className="lt-setup-step-title">{s.title}</span>
              <span className="lt-setup-step-body">{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The live table: one page used while a campaign is being played.
 * DM: the battle map with every tool in a side panel, the session clock and sounds.
 * Players: the map and the other players. Nothing DM-only is loaded on a player's screen.
 */
export function LiveTable({
  campaignId,
  userId,
  isDm,
  members = [],
  onClose,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
  members?: LiveMember[];
  onClose: () => void;
}) {
  const toast = useToast();
  const ids = useMemo(() => [campaignId], [campaignId]);
  const { session, setSession, state, reload } = useLiveSession(ids);
  const [campaignName, setCampaignName] = useState("");
  const panels = isDm ? DM_PANELS : PLAYER_PANELS;
  const [panel, setPanelState] = useState<PanelId>(() => {
    const stored = typeof window !== "undefined" ? readStored<PanelId>(`${PANEL_KEY}.${isDm ? "dm" : "player"}`, "party") : "party";
    return panels.some((p) => p.id === stored) ? stored : "party";
  });
  const [wideOverrides, setWideOverrides] = useState<Partial<Record<PanelId, boolean>>>(() =>
    typeof window !== "undefined" ? readStored(WIDE_KEY, {}) : {},
  );
  const current = panels.find((p) => p.id === panel) ?? panels[0];
  const wide = wideOverrides[current.id] ?? !!current.wide;
  const soundsPlaying = useSoundsPlaying();
  function setPanel(id: PanelId) {
    setPanelState(id);
    writeStored(`${PANEL_KEY}.${isDm ? "dm" : "player"}`, id);
  }
  function toggleWide() {
    setWideOverrides((w) => {
      const next = { ...w, [current.id]: !wide };
      writeStored(WIDE_KEY, next);
      return next;
    });
  }
  /** Rail button: opens that tool, or closes the panel if it's the one already showing. */
  function pickTool(id: PanelId) {
    if (panelOpen && panel === id) { setPanelOpen(false); return; }
    setPanel(id);
    setPanelOpen(true);
  }
  // On phones and narrow tablets the panel would leave the map a thin strip, so it starts closed there.
  const [panelOpen, setPanelOpen] = useState(true);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 1023px)").matches) setPanelOpen(false);
  }, []);
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [lastEnded, setLastEnded] = useState<LiveSession | null>(null);
  const [setupHidden, setSetupHidden] = useState<boolean>(() =>
    typeof window !== "undefined" ? readStored(SETUP_KEY, false) : false,
  );
  const closeRef = useRef<HTMLButtonElement>(null);
  // Who's online and the voice call stay up while the DM switches side panels.
  const presence = useLobbyPresence(campaignId, userId);
  const voice = presence.voice;

  useEffect(() => {
    void db.from("campaigns").select("name").eq("id", campaignId).maybeSingle()
      .then(({ data }: any) => setCampaignName(data?.name ?? ""));
  }, [campaignId]);

  // Phones open the page with the panel shut, so the map gets the screen.
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 900px)").matches) setPanelOpen(false);
  }, []);

  useEffect(() => { closeRef.current?.focus(); }, []);

  // Number keys 1–9 open the tools in rail order (not while typing in a box).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > panels.length) return;
      e.preventDefault();
      setPanel(panels[n - 1].id);
      setPanelOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panels]);

  // The DM's soundboard plays on the players' devices too while the live table is open.
  // It stays shared after closing the table, so background sounds the DM leaves on keep going.
  useEffect(() => { if (isDm) shareSoundsWith(campaignId); }, [isDm, campaignId]);

  // Remember the last session, so players see "Session ended" instead of a blank clock.
  const prevRef = useRef<LiveSession | null>(null);
  useEffect(() => {
    if (prevRef.current && !session) setLastEnded({ ...prevRef.current, ended_at: prevRef.current.ended_at ?? new Date().toISOString() });
    if (session) setLastEnded(null);
    prevRef.current = session;
  }, [session]);

  async function act(action: "start" | "pause" | "resume" | "end" | "rename", title?: string) {
    setBusy(true);
    const r = await liveAction(campaignId, action, title);
    setBusy(false);
    if (r.error) {
      toast(r.error);
      return;
    }
    if (action === "end") {
      setLastEnded(r.session);
      setSession(null);
      setConfirmEnd(false);
    } else {
      setSession(r.session);
    }
    void reload();
  }

  // The clock should not keep running when nobody is playing. For the DM's table:
  // pause it when the DM leaves the table or the page, and when no player has been
  // online for a while. The DM starts it again with "Back to the game".
  const liveRef = useRef<LiveSession | null>(null);
  liveRef.current = session;
  const pauseIfRunning = useCallback((why?: string) => {
    const s = liveRef.current;
    if (!isDm || !s || s.ended_at || s.paused_at) return;
    liveRef.current = { ...s, paused_at: new Date().toISOString() };
    void liveAction(campaignId, "pause").then((r) => {
      if (r.error) return;
      setSession(r.session);
      if (why) toast(why);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDm, campaignId]);
  useEffect(() => {
    if (!isDm) return;
    let hiddenTimer: number | undefined;
    const onVis = () => {
      window.clearTimeout(hiddenTimer);
      if (document.visibilityState === "hidden") hiddenTimer = window.setTimeout(() => pauseIfRunning(), AWAY_PAUSE_MS);
    };
    const onHide = () => pauseIfRunning();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearTimeout(hiddenTimer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
      // Leaving the table (closing it or going to another page) pauses the clock.
      pauseIfRunning();
    };
  }, [isDm, pauseIfRunning]);
  const othersOnline = presence.online ? [...presence.online].filter((id) => id !== userId).length : null;
  const clockOn = isRunning(session) && !session.paused_at;
  useEffect(() => {
    if (!isDm || !clockOn || othersOnline !== 0) return;
    const t = window.setTimeout(
      () => pauseIfRunning("The clock is paused because no players are at the table."),
      ALONE_PAUSE_MS,
    );
    return () => window.clearTimeout(t);
  }, [isDm, clockOn, othersOnline, pauseIfRunning]);

  const running = isRunning(session);
  const shown = session ?? lastEnded;
  const title = session?.title || (running ? "Live session" : "");

  function panelBody(id: PanelId): ReactNode {
    switch (id) {
      case "party":
        return <LiveParty campaignId={campaignId} userId={userId} isDm={isDm} online={presence.online} />;
      case "chat":
        return <ChatLobbyView campaignId={campaignId} userId={userId} isDm={isDm} presence={presence} compact />;
      case "combat":
        return <CombatTracker campaignId={campaignId} members={members} />;
      case "sounds":
        return <Soundboard />;
      case "rolls":
        return <PartyRollsFeed campaignId={campaignId} userId={userId} isDm={isDm} />;
      case "monsters":
        return <MonsterLibrary campaignId={campaignId} members={members} />;
      case "handouts":
        return <DmHandoutPanel campaignId={campaignId} members={members} />;
      case "quests":
        return <DmQuestPanel campaignId={campaignId} />;
      case "tools":
        return <DmToolsPanel campaignId={campaignId} userId={userId} members={members} />;
    }
  }

  return (
    <div className={`lt-root ${isDm ? "is-dm" : "is-player"}`} role="region" aria-label="Live table">
      <header className="lt-top">
        <button ref={closeRef} className="j-btn j-btn-ghost !py-1 !px-3 text-sm shrink-0" onClick={onClose} aria-label="Leave the live table">
          <ArrowLeftIcon aria-hidden="true" className="j-ico" /> <span className="hidden sm:inline">Back</span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="lt-eyebrow">{running ? (session?.paused_at ? "On a break" : "Live now") : shown?.ended_at ? "Session ended" : "Live table"}</div>
          <div className="flex items-center gap-2 min-w-0">
            {editingTitle && isDm && running ? (
              <form
                className="flex items-center gap-1 min-w-0"
                onSubmit={(e) => { e.preventDefault(); setEditingTitle(false); void act("rename", titleDraft); }}
              >
                <input className="j-input !py-1 text-sm min-w-0" maxLength={80} value={titleDraft} autoFocus onChange={(e) => setTitleDraft(e.target.value)} aria-label="Session name" />
                <button className="j-btn !py-1 !px-2 text-xs" type="submit">Save</button>
              </form>
            ) : (
              <h1 className="lt-title truncate">
                {campaignName || "Campaign"}
                {title && <span className="lt-title-sub"> · {title}</span>}
              </h1>
            )}
            {isDm && running && !editingTitle && (
              <button className="lt-icon-btn lt-rename" onClick={() => { setTitleDraft(session?.title ?? ""); setEditingTitle(true); }} aria-label="Rename the session" title="Rename the session"><PencilIcon aria-hidden="true" className="j-ico" /></button>
            )}
          </div>
        </div>
        <SessionClock session={shown} />
        {isDm && (
          <div className="flex items-center gap-1 shrink-0">
            {!running && (
              <button className="j-btn lt-go !py-1 text-sm" disabled={busy || state === "off"} onClick={() => void act("start")}>
                <PlayIcon aria-hidden="true" className="j-ico" /> <span className="sm:hidden">Start</span><span className="hidden sm:inline">Start session</span>
              </button>
            )}
            {running && !session?.paused_at && (
              <button className="j-btn j-btn-ghost !py-1 !px-3 text-sm" disabled={busy} onClick={() => void act("pause")} aria-label="Take a break (pause the clock)" title="Take a break">
                <PauseIcon aria-hidden="true" className="j-ico" /> <span className="hidden md:inline">Break</span>
              </button>
            )}
            {running && session?.paused_at && (
              <button className="j-btn !py-1 !px-3 text-sm" disabled={busy} onClick={() => void act("resume")} aria-label="Back to the game (start the clock)">
                <PlayIcon aria-hidden="true" className="j-ico" /> <span className="hidden md:inline">Resume</span>
              </button>
            )}
            {running && (
              <button className="j-btn j-btn-ghost lt-stop !py-1 !px-3 text-sm" disabled={busy} onClick={() => setConfirmEnd(true)} aria-label="End the session">
                ■ <span className="hidden md:inline">End</span>
              </button>
            )}
          </div>
        )}
        {!isDm && <PlayerTableSound campaignId={campaignId} />}
        {voice.channelId ? (
          <div className={`lt-voice-pill${voice.selfSpeaking && !voice.muted ? " is-speaking" : ""}`} role="group" aria-label="Voice call">
            <button
              type="button"
              className="lt-icon-btn"
              aria-pressed={voice.muted}
              onClick={voice.toggleMute}
              aria-label={voice.muted ? "Unmute your microphone" : "Mute your microphone"}
              title={voice.muted ? "Unmute" : "Mute"}
            >
              {voice.muted ? <BellOffIcon aria-hidden="true" className="j-ico" /> : <MicIcon aria-hidden="true" className="j-ico" />}
            </button>
            <span className="hidden sm:inline text-xs">
              {voice.peers.filter((p) => p.state === "connected").length + 1} in voice
            </span>
            <button type="button" className="lt-icon-btn lt-hangup" onClick={() => void voice.leave()} aria-label="Leave the voice call" title="Leave voice">
              <XIcon aria-hidden="true" className="j-ico" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="lt-icon-btn"
            onClick={() => {
              setPanel("chat");
              setPanelOpen(true);
            }}
            aria-label="Open chat and voice"
            title="Chat and voice"
          >
            <MessageSquareIcon aria-hidden="true" className="j-ico" />
          </button>
        )}
        <button
          className="lt-icon-btn lt-panel-toggle"
          onClick={() => setPanelOpen((o) => !o)}
          aria-expanded={panelOpen}
          aria-controls="lt-side"
          aria-label={panelOpen ? "Hide the side panel" : "Show the side panel"}
          title={panelOpen ? "Hide the side panel" : "Show the side panel"}
        >
          {panelOpen ? <PanelRightCloseIcon aria-hidden="true" className="j-ico" /> : <MenuIcon aria-hidden="true" className="j-ico" />}
        </button>
      </header>

      {state === "off" && (
        <div className="lt-banner" role="status">The session clock needs a database update before it can start. The map and tools still work.</div>
      )}
      {isDm && !running && !shown && state === "ready" && !setupHidden && (
        <SetupSteps
          playersOnline={presence.online ? [...presence.online].filter((id) => id !== userId).length : null}
          onHide={() => { setSetupHidden(true); writeStored(SETUP_KEY, true); }}
        />
      )}
      {!isDm && !running && shown?.ended_at && (
        <div className="lt-banner" role="status">
          The DM ended the session after {formatShort(elapsedMs(shown))}. Thanks for playing!
        </div>
      )}
      {!isDm && !running && !shown && state === "ready" && (
        <div className="lt-banner" role="status">The DM hasn't started the session yet. You can look at the map while you wait.</div>
      )}

      <div className={`lt-body ${panelOpen ? "panel-open" : ""} ${panelOpen && wide ? "is-wide" : ""}`}>
        <main className="lt-map" aria-label="Map">
          {isDm ? (
            <DmBattleMapPanel campaignId={campaignId} live />
          ) : (
            <PlayerBattleMapTab userId={userId} campaignIds={ids} />
          )}
        </main>

        {panelOpen && (
          <aside id="lt-side" className="lt-side" aria-labelledby="lt-side-title">
            <div className="lt-side-head">
              <span className="lt-side-icon" aria-hidden><Glyph g={current.icon} /></span>
              <div className="min-w-0 flex-1">
                <h2 id="lt-side-title" className="lt-side-name"><GlyphLabel text={current.label} /></h2>
                <p className="lt-side-hint">{current.hint}</p>
              </div>
              <button
                type="button"
                className="lt-icon-btn lt-widen"
                onClick={toggleWide}
                aria-pressed={wide}
                aria-label={wide ? "Make the panel narrower" : "Make the panel wider"}
                title={wide ? "Narrower" : "Wider"}
              >
                {wide ? "⇲" : "⇱"}
              </button>
              <button
                type="button"
                className="lt-icon-btn"
                onClick={() => setPanelOpen(false)}
                aria-label="Close the panel"
                title="Close (the map gets the room)"
              >
                <XIcon aria-hidden="true" className="j-ico" />
              </button>
            </div>
            <div className="lt-side-body @container" role="tabpanel" id="lt-side-panel" aria-labelledby="lt-side-title">
              {panelBody(panel)}
            </div>
          </aside>
        )}

        <nav className="lt-rail" aria-label="Tools">
          <div role="tablist" aria-orientation="vertical" aria-label="Tools" className="lt-rail-list">
            {panels.map((p, i) => {
              const firstOfGroup = i > 0 && panels[i - 1].group !== p.group;
              const active = panelOpen && panel === p.id;
              const badge = p.id === "sounds" && soundsPlaying > 0;
              return (
                <div key={p.id} className="contents">
                  {firstOfGroup && <span className="lt-rail-gap" role="presentation" title={GROUP_LABEL[p.group]} />}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={active ? "lt-side-panel" : undefined}
                    className={`lt-rail-btn ${active ? "is-active" : ""}`}
                    onClick={() => pickTool(p.id)}
                    title={`${p.label}: ${p.hint} (key ${i + 1})`}
                  >
                    <span className="lt-rail-icon" aria-hidden>
                      <Glyph g={p.icon} />
                      {badge && <span className="lt-rail-badge" />}
                    </span>
                    <span className="lt-rail-label"><GlyphLabel text={p.label} /></span>
                    {badge && <span className="sr-only">, {soundsPlaying} playing</span>}
                  </button>
                </div>
              );
            })}
          </div>
        </nav>
      </div>

      {isDm && panel !== "sounds" && (
        <div className="lt-sounds-bar">
          <SoundsPlayingBar onOpen={() => { setPanelOpen(true); setPanel("sounds"); }} />
        </div>
      )}

      {confirmEnd && (
        <div className="lt-modal-back" role="presentation" onClick={() => setConfirmEnd(false)}>
          <div className="lt-modal j-card" role="alertdialog" aria-modal="true" aria-labelledby="lt-end-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="lt-end-title" className="j-h text-lg">End this session?</h2>
            <p className="text-sm text-[var(--color-muted)]">
              You've played for {formatShort(elapsedMs(session))}. The clock stops for everyone. The map, tokens and chat stay as they are.
            </p>
            <div className="flex justify-end gap-2">
              <button className="j-btn j-btn-ghost" onClick={() => setConfirmEnd(false)} autoFocus>Keep playing</button>
              <button className="j-btn lt-stop" disabled={busy} onClick={() => void act("end")}>End session</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
