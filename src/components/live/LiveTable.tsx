import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DmBattleMapPanel } from "@/components/battle/DmBattleMapPanel";
import { PlayerBattleMapTab } from "@/components/battle/PlayerBattleMapTab";
import { CombatTracker } from "@/components/combat/CombatTracker";
import { Soundboard, SoundsPlayingBar, shareSoundsWith } from "@/components/campaign/Soundboard";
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

const db = supabase as any;

/** The DM's players, as the DM screen already has them. */
export type LiveMember = {
  player_user_id: string;
  player_name: string;
  character_id: string | null;
  character?: Character;
};

type PanelId = "party" | "combat" | "sounds" | "rolls" | "chat" | "monsters" | "handouts" | "quests" | "tools";

const DM_PANELS: { id: PanelId; icon: string; label: string }[] = [
  { id: "party", icon: "👥", label: "Party" },
  { id: "combat", icon: "⚔️", label: "Initiative" },
  { id: "sounds", icon: "🎵", label: "Sounds" },
  { id: "chat", icon: "💬", label: "Chat" },
  { id: "rolls", icon: "🎲", label: "Rolls" },
  { id: "monsters", icon: "🐉", label: "Monsters" },
  { id: "handouts", icon: "📨", label: "Handouts" },
  { id: "quests", icon: "📜", label: "Quests" },
  { id: "tools", icon: "🧰", label: "DM Tools" },
];

const PLAYER_PANELS: { id: PanelId; icon: string; label: string }[] = [
  { id: "party", icon: "👥", label: "Party" },
  { id: "chat", icon: "💬", label: "Chat" },
];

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
  const [panel, setPanel] = useState<PanelId>("party");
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
          ← <span className="hidden sm:inline">Back</span>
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
              <button className="lt-icon-btn lt-rename" onClick={() => { setTitleDraft(session?.title ?? ""); setEditingTitle(true); }} aria-label="Rename the session" title="Rename the session">✎</button>
            )}
          </div>
        </div>
        <SessionClock session={shown} />
        {isDm && (
          <div className="flex items-center gap-1 shrink-0">
            {!running && (
              <button className="j-btn lt-go !py-1 text-sm" disabled={busy || state === "off"} onClick={() => void act("start")}>
                ▶ <span className="hidden sm:inline">Start session</span>
              </button>
            )}
            {running && !session?.paused_at && (
              <button className="j-btn j-btn-ghost !py-1 !px-3 text-sm" disabled={busy} onClick={() => void act("pause")} aria-label="Take a break (pause the clock)" title="Take a break">
                ⏸ <span className="hidden md:inline">Break</span>
              </button>
            )}
            {running && session?.paused_at && (
              <button className="j-btn !py-1 !px-3 text-sm" disabled={busy} onClick={() => void act("resume")} aria-label="Back to the game (start the clock)">
                ▶ <span className="hidden md:inline">Resume</span>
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
              {voice.muted ? "🔕" : "🎙️"}
            </button>
            <span className="hidden sm:inline text-xs">
              {voice.peers.filter((p) => p.state === "connected").length + 1} in voice
            </span>
            <button type="button" className="lt-icon-btn lt-hangup" onClick={() => void voice.leave()} aria-label="Leave the voice call" title="Leave voice">
              ✕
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
            💬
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
          {panelOpen ? "⇥" : "☰"}
        </button>
      </header>

      {state === "off" && (
        <div className="lt-banner" role="status">The session clock needs a database update before it can start. The map and tools still work.</div>
      )}
      {!isDm && !running && shown?.ended_at && (
        <div className="lt-banner" role="status">
          The DM ended the session after {formatShort(elapsedMs(shown))}. Thanks for playing!
        </div>
      )}
      {!isDm && !running && !shown && state === "ready" && (
        <div className="lt-banner" role="status">The DM hasn't started the session yet. You can look at the map while you wait.</div>
      )}

      <div className={`lt-body ${panelOpen ? "panel-open" : ""}`}>
        <main className="lt-map" aria-label="Map">
          {isDm ? (
            <DmBattleMapPanel campaignId={campaignId} live />
          ) : (
            <PlayerBattleMapTab userId={userId} campaignIds={ids} />
          )}
        </main>

        {panelOpen && (
          <aside id="lt-side" className="lt-side" aria-label="Side panel">
            <div className="lt-side-tabs" role="tablist" aria-label="Side panel pages">
              {panels.map((p) => (
                <button
                  key={p.id}
                  role="tab"
                  aria-selected={panel === p.id}
                  className={`lt-side-tab ${panel === p.id ? "is-active" : ""}`}
                  onClick={() => setPanel(p.id)}
                  title={p.label}
                >
                  <span aria-hidden>{p.icon}</span>
                  <span className="lt-side-tab-label">{p.label}</span>
                </button>
              ))}
            </div>
            <div className="lt-side-body" role="tabpanel" aria-label={panels.find((p) => p.id === panel)?.label}>
              {panelBody(panel)}
            </div>
          </aside>
        )}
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
