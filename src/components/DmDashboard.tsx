import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type {
  Abilities, Attack, Campaign, Character, Currency, Equipment,
  Skill, Spell, SpellMeta, Traits,
} from "@/lib/types";
import { abilityMod, fmtMod, formatMulticlass, totalLevel } from "@/lib/types";
import { DmSheetView } from "./DmSheetView";
import { loadCampaignReviews, reviewBadge, type CampaignReview } from "@/lib/sheetReview";
import { Soundboard, SoundsPlayingBar, stopAllSounds } from "./campaign/Soundboard";
import { PartyAlertWatcher } from "@/components/party/PartyAlertWatcher";
import { createCampaign, makeJoinCode, useIsDm } from "@/lib/dmAccess";
import { pickCampaignAfterLoad } from "@/lib/dmSelection";
import { PageTurn } from "@/components/PageTurn";
import { turnDirection } from "@/lib/pageTurn";
import { SearchPalette } from "@/components/SearchPalette";
import { loadCampaignSearch } from "@/lib/searchData";
import { isSearchShortcut } from "@/lib/search";
import { revealSearchHit } from "@/lib/searchReveal";
import { createStarterCampaign } from "@/lib/starterCampaign";
import { allowForGuest, isGuest } from "@/lib/guest";
import { guestDb } from "@/lib/guestDb";

/** A guest may open the ready-made adventures on this device; their own campaigns need an account. */
const asGuestSample = <T,>(fn: () => Promise<T>): Promise<T> => (isGuest() ? guestDb().withSeed(fn) : fn());
import { FirstRunTour } from "@/components/FirstRunTour";
import { SideSwitch } from "@/components/SideSwitch";
import { MenuDrawer } from "@/components/MenuDrawer";
import { openSide } from "@/lib/side";
import { replayTours } from "@/lib/tour";
import { GmNotifications } from "@/components/GmNotifications";
import { useToast } from "@/components/Toast";
import { PartyRollsFeed, RollToastWatcher } from "@/components/campaign/PartyRolls";
import { ChatToastWatcher } from "@/components/campaign/PartyChat";
import { DiscordSettings } from "@/components/campaign/DiscordSettings";
import { DmLiveButton } from "@/components/live/LiveEntry";
import { CampaignHelpersCard } from "@/components/codm/CampaignHelpersCard";
import { JoinWithCodeCard } from "@/components/codm/JoinWithCodeCard";
import { loadCoDmCampaignIds, removeHelper } from "@/lib/coDm";

const DM_VIEWS = ["roster", "party", "map", "battle", "builder", "journal", "combat", "chat", "rolls", "schedule", "quests", "hub", "handouts", "lore", "loot", "shops", "monsters", "homebrew", "sounds", "rules", "tools", "settings"] as const;
type DmView = (typeof DM_VIEWS)[number];
/** Pages built around a big map, where the campaign header stays short. */
const MAP_VIEWS: DmView[] = ["builder", "battle", "map"];
const DM_VIEW_TABS: [DmView, string][] = [["roster", "👥 Player Roster"], ["party", "🛡️ Party"], ["map", "🗺️ World Map"], ["battle", "🧭 Battle Map"], ["builder", "🛠️ Map Builder"], ["journal", "📓 Campaign Journal"], ["combat", "⚔️ Combat"], ["chat", "💬 Party Chat"], ["rolls", "🎲 Rolls"], ["schedule", "🗓️ Schedule"], ["quests", "📜 Quests"], ["hub", "🏰 Campaign Hub"], ["handouts", "📨 Handouts & Maps"], ["lore", "📚 Lore"], ["loot", "💰 Party Loot"], ["shops", "🛒 Shops"], ["monsters", "🐉 Monsters"], ["homebrew", "🧪 Homebrew"], ["sounds", "🎵 Sounds"], ["rules", "📖 Rules"], ["tools", "🧰 DM Tools"], ["settings", "⚙️ Settings"]];
import { onTabListKeyDown } from "@/hooks/use-tab-keys";
import { useSelectedTabVisible } from "@/hooks/use-selected-tab-visible";

import { lazyNamed } from "@/lib/lazyNamed";
import { PageSidebar } from "@/components/nav/PageSidebar";
import { groupIndexOf, groupTabs, navOrder, saveNavLayout, useNavLayout } from "@/lib/navLayout";
import { ArrowLeftIcon, ArrowUpIcon, CastleIcon, CheckIcon, CircleCheckIcon, CircleHelpIcon, CircleXIcon, ClipboardIcon, DoorOpenIcon, DramaIcon, EyeIcon, HandshakeIcon, HourglassIcon, KeyIcon, LinkIcon, LockIcon, MailIcon, PencilIcon, PlusIcon, RotateCwIcon, SearchIcon, ShieldIcon, SparklesIcon, SwordIcon, SwordsIcon, UserIcon, UsersIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

/** How the sidebar groups a campaign's sections (tablets and laptops). */
const DM_SIDEBAR_GROUPS = [
  { title: "Players", ids: ["roster", "party", "chat", "rolls", "schedule"] },
  { title: "Run the game", ids: ["battle", "builder", "combat", "map", "sounds", "monsters", "tools", "rules"] },
  { title: "Story", ids: ["journal", "quests", "hub", "handouts", "lore"] },
  { title: "Treasure", ids: ["loot", "shops", "homebrew"] },
  { title: "Campaign", ids: ["settings"] },
];
const DM_SIDEBAR_ICONS: Record<string, string> = { journal: "📓" };
const DM_SIDE_GROUPS = groupTabs(
  DM_VIEW_TABS.map(([id, label]) => ({ id, label, icon: DM_SIDEBAR_ICONS[id] })),
  DM_SIDEBAR_GROUPS,
);
const DM_SIDE_ORDER = navOrder(DM_SIDE_GROUPS) as DmView[];

// Each tab's code loads the first time the tab opens, so the DM screen starts faster.
const MemorialWall = lazyNamed(() => import("@/components/legacy/MemorialWall"), "MemorialWall");
const PartyDashboard = lazyNamed(() => import("./party/PartyDashboard"), "PartyDashboard");
const WorldMapPanel = lazyNamed(() => import("./map/WorldMapPanel"), "WorldMapPanel");
const DmBattleMapPanel = lazyNamed(() => import("./battle/DmBattleMapPanel"), "DmBattleMapPanel");
const MapBuilder = lazyNamed(() => import("./battle/MapBuilder"), "MapBuilder");
const CombatTracker = lazyNamed(() => import("./combat/CombatTracker"), "CombatTracker");
const DmQuestPanel = lazyNamed(() => import("./campaign/QuestPanels"), "DmQuestPanel");
const DmHandoutPanel = lazyNamed(() => import("./campaign/HandoutPanels"), "DmHandoutPanel");
const DmLorePanel = lazyNamed(() => import("./campaign/LorePanels"), "DmLorePanel");
const SessionScheduler = lazyNamed(() => import("./campaign/SessionScheduler"), "SessionScheduler");
const PartyLootPanel = lazyNamed(() => import("./campaign/PartyLootPanel"), "PartyLootPanel");
const DmShopsPanel = lazyNamed(() => import("./campaign/ShopsPanel"), "DmShopsPanel");
const DmHomebrewPanel = lazyNamed(() => import("./campaign/HomebrewPanel"), "DmHomebrewPanel");
const MonsterLibrary = lazyNamed(() => import("./campaign/MonsterLibrary"), "MonsterLibrary");
const DmToolsPanel = lazyNamed(() => import("@/components/campaign/DmToolsPanel"), "DmToolsPanel");
const RulesLookup = lazyNamed(() => import("@/components/RulesLookup"), "RulesLookup");
const ChatLobby = lazyNamed(() => import("@/components/live/ChatLobby"), "ChatLobby");
const LiveTable = lazyNamed(() => import("@/components/live/LiveTable"), "LiveTable");
const CampaignHub = lazyNamed(() => import("./campaign/CampaignHub"), "CampaignHub");
const PremadePicker = lazyNamed(() => import("./campaign/PremadePicker"), "PremadePicker");
const loadAiTools = () => import("./campaign/DmAiTools");
const CampaignJournal = lazyNamed(loadAiTools, "CampaignJournal");
const NpcGeneratorButton = lazyNamed(loadAiTools, "NpcGeneratorButton");

function PanelLoading() {
  return <div className="py-10 text-center text-[var(--color-muted)]" role="status"><span className="j-spinner" /> Opening…</div>;
}

const db = supabase as any;

type Member = {
  membership_id: string;
  player_user_id: string;
  player_name: string;
  character_id: string | null;
  share_sheet_with_dm: boolean;
  character?: Character;
};

type CampaignWithMembers = {
  campaign: Campaign;
  members: Member[];
  sessionCount: number;
  pendingHomebrew: number;
  /** False when this user helps run the campaign as a co-DM. */
  isOwner: boolean;
};

type SheetBundle = {
  character: Character;
  abilities: Abilities | null;
  skills: Skill[];
  attacks: Attack[];
  spells: Spell[];
  spellMeta: SpellMeta | null;
  traits: Traits | null;
  equipment: Equipment[];
  currency: Currency | null;
};

/** Count of unread DM notices (homebrew requests and the like), for the side switch. */
export { useDmBadge } from "@/hooks/use-dm-badge";

/** The Dungeon Master side: its own full page, separate from the player journal. */
export function DmDashboard({ userId, onSignOut }: { userId: string; onSignOut: () => void }) {
  // Background sounds stop when the DM leaves the DM screen.
  useEffect(() => () => stopAllSounds(), []);
  const [newCampaignOpen, setNewCampaignOpen] = useState(false);
  const [newCampaignName, setNewCampaignName] = useState("");
  const [newCampaignBusy, setNewCampaignBusy] = useState(false);
  const [newCampaignError, setNewCampaignError] = useState<string | null>(null);
  const [premadeStep, setPremadeStep] = useState<string | null>(null);
  const [rows, setRows] = useState<CampaignWithMembers[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  // True after the DM chose "no campaign" (New campaign form, phone list), so
  // a reload from live updates doesn't jump them back into the first campaign.
  const keepNoneRef = useRef(false);
  const [selectedSheet, setSelectedSheet] = useState<{ character: Character; playerName: string; campaignName: string; campaignId: string } | null>(null);
  // Sheet reviews for the open campaign, by character. Null when reviews can't be read yet.
  const [reviews, setReviews] = useState<Map<string, CampaignReview> | null>(null);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [notesDraft, setNotesDraft] = useState<string>("");
  const [notesSaving, setNotesSaving] = useState(false);
  // Which campaign the notes draft was loaded for. Null while loading, so a
  // half-loaded draft never overwrites the saved notes.
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [view, setViewState] = useState<DmView>("roster");
  // The map the Map Builder's "Use in game" asked the Battle Map to open.
  const [battleMapId, setBattleMapId] = useState<string | null>(null);
  const [viewDir, setViewDir] = useState<"next" | "prev">("next");
  const [searchOpen, setSearchOpen] = useState(false);
  // The live table (map + tools + session clock) for the open campaign.
  const [liveFor, setLiveFor] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const tabRowRef = useRef<HTMLDivElement>(null);
  const groupRowRef = useRef<HTMLDivElement>(null);
  // Read after the first paint, since guest mode lives in this browser's storage.
  const [guest, setGuest] = useState(false);
  useEffect(() => { setGuest(isGuest()); }, []);
  // Phones and tablets show the sections in groups; this is a group tapped open
  // before one of its sections is picked.
  const [pickedGroup, setPickedGroup] = useState<number | null>(null);
  const toast = useToast();
  const sideNav = useNavLayout() === "side";
  const setView = (next: DmView) => {
    setViewDir(turnDirection(sideNav ? DM_SIDE_ORDER : DM_VIEWS, view, next));
    setViewState(next);
  };
  const [activeCombat, setActiveCombat] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const coDmIds = await loadCoDmCampaignIds(userId);
    const [{ data: camps }, { data: helped }] = await Promise.all([
      db.from("campaigns").select("*").eq("dm_user_id", userId).order("created_at", { ascending: false }),
      coDmIds.length ? db.from("campaigns").select("*").in("id", coDmIds).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ]);
    const campaigns = [...((camps ?? []) as Campaign[]), ...((helped ?? []) as Campaign[]).filter((c) => c.dm_user_id !== userId)];
    if (campaigns.length === 0) { setRows([]); setLoading(false); return; }
    const campaignIds = campaigns.map((c) => c.id);
    const { data: mems } = await db.from("campaign_members").select("*").in("campaign_id", campaignIds);
    const memList = (mems ?? []) as { id: string; campaign_id: string; player_user_id: string; character_id: string | null; share_sheet_with_dm?: boolean }[];
    const playerIds = Array.from(new Set(memList.map((m) => m.player_user_id)));
    const characterIds = memList.map((m) => m.character_id).filter(Boolean) as string[];

    const [profRes, charRes, sessRes, notifRes, combatRes] = await Promise.all([
      playerIds.length ? db.from("user_profiles").select("user_id,display_name").in("user_id", playerIds) : Promise.resolve({ data: [] }),
      characterIds.length ? db.from("characters").select("*").in("id", characterIds) : Promise.resolve({ data: [] }),
      characterIds.length ? db.from("sessions").select("id,character_id").in("character_id", characterIds) : Promise.resolve({ data: [] }),
      db.from("gm_notifications").select("id,from_character_id,is_read").eq("gm_user_id", userId).eq("is_read", false),
      db.from("combat_sessions").select("campaign_id").in("campaign_id", campaignIds).eq("is_active", true),
    ]);
    const nameMap = new Map<string, string>((profRes.data ?? []).map((p: any) => [p.user_id, p.display_name]));
    const charMap = new Map<string, Character>((charRes.data ?? []).map((c: any) => [c.id, c as Character]));

    const sessionsByChar = new Map<string, number>();
    for (const s of (sessRes.data ?? []) as { character_id: string }[]) {
      sessionsByChar.set(s.character_id, (sessionsByChar.get(s.character_id) ?? 0) + 1);
    }
    const pendingByChar = new Map<string, number>();
    for (const n of (notifRes.data ?? []) as { from_character_id: string | null }[]) {
      if (!n.from_character_id) continue;
      pendingByChar.set(n.from_character_id, (pendingByChar.get(n.from_character_id) ?? 0) + 1);
    }

    const out: CampaignWithMembers[] = campaigns.map((c) => {
      const members = memList.filter((m) => m.campaign_id === c.id).map((m) => ({
        membership_id: m.id,
        player_user_id: m.player_user_id,
        player_name: nameMap.get(m.player_user_id) ?? "Unknown Adventurer",
        character_id: m.character_id,
        share_sheet_with_dm: !!m.share_sheet_with_dm,
        character: m.character_id ? charMap.get(m.character_id) : undefined,
      }));
      let sessionCount = 0;
      let pendingHomebrew = 0;
      for (const m of members) {
        if (m.character_id) {
          sessionCount += sessionsByChar.get(m.character_id) ?? 0;
          pendingHomebrew += pendingByChar.get(m.character_id) ?? 0;
        }
      }
      return { campaign: c, members, sessionCount, pendingHomebrew, isOwner: c.dm_user_id === userId };
    });

    setRows(out);
    setActiveCombat(Object.fromEntries((combatRes.data ?? []).map((c: any) => [c.campaign_id, true])));
    const ids = out.map((r) => r.campaign.id);
    setSelectedCampaignId((prev) => pickCampaignAfterLoad(prev, ids, keepNoneRef.current));
    setLoading(false);
  }, [userId]);

  async function requestAccess(m: Member, campaign: Campaign) {
    setRequesting(m.membership_id);
    const { data: prof } = await db.from("user_profiles").select("display_name").eq("user_id", userId).maybeSingle();
    const dmName = prof?.display_name ?? "Your DM";
    await db.from("player_notifications").insert({
      player_user_id: m.player_user_id,
      from_user_id: userId,
      campaign_id: campaign.id,
      membership_id: m.membership_id,
      character_id: m.character_id,
      kind: "sheet_access_request",
      message: `${dmName} from campaign ${campaign.name} is requesting access to view your character sheet.`,
    });
    setRequested((r) => ({ ...r, [m.membership_id]: true }));
    setRequesting(null);
  }

  useEffect(() => { load(); }, [load]);

  // Escape closes an open player sheet. The dashboard itself is a page, not a
  // popup, so Escape never throws the DM out of it.
  useEffect(() => {
    if (!selectedSheet) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setSelectedSheet(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedSheet]);

  useEffect(() => {
    const ch = supabase
      .channel("dm-dash-members-" + userId + "-" + crypto.randomUUID())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_members" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaigns", filter: `dm_user_id=eq.${userId}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_co_dms", filter: `user_id=eq.${userId}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "player_notifications", filter: `from_user_id=eq.${userId}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "combat_sessions" }, () => load())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, load]);

  const selected = useMemo(
    () => rows.find((r) => r.campaign.id === selectedCampaignId) ?? null,
    [rows, selectedCampaignId],
  );
  useSelectedTabVisible(tabRowRef, `${selected?.campaign.id ?? ""}:${view}`);
  useSelectedTabVisible(groupRowRef, `${selected?.campaign.id ?? ""}:${view}:${pickedGroup ?? ""}`);

  // Sheet reviews for the open campaign. Read again whenever the roster reloads,
  // so "Changed since approved" shows up after a player edits their sheet.
  const reloadReviews = useCallback(async () => {
    if (!selectedCampaignId) { setReviews(null); return; }
    const id = selectedCampaignId;
    const map = await loadCampaignReviews(id);
    setReviews((prev) => (selectedCampaignRef.current === id ? map : prev));
  }, [selectedCampaignId]);
  const selectedCampaignRef = useRef(selectedCampaignId);
  selectedCampaignRef.current = selectedCampaignId;
  useEffect(() => { reloadReviews(); }, [reloadReviews, rows]);

  // Ctrl+K / Cmd+K searches the open campaign. Captured first, so the journal
  // underneath doesn't open its own search too.
  useEffect(() => {
    if (!selectedCampaignId) return;
    function onKey(e: KeyboardEvent) {
      if (!isSearchShortcut(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setSearchOpen(true);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [selectedCampaignId]);

  // Load the DM's private notes when the campaign switches. They live in
  // campaign_dm_notes, which only the campaign's DM can read.
  useEffect(() => {
    const campaignId = selected?.campaign.id ?? null;
    let cancelled = false;
    setNotesFor(null);
    setNotesError(null);
    setNotesDraft("");
    if (!campaignId) return;
    (async () => {
      const { data, error } = await db
        .from("campaign_dm_notes")
        .select("notes")
        .eq("campaign_id", campaignId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setNotesError("Couldn't load your notes. Reopen the campaign to try again.");
        return;
      }
      setNotesDraft(data?.notes ?? "");
      setNotesFor(campaignId);
    })();
    return () => {
      cancelled = true;
    };
  }, [selected?.campaign.id]);

  const saveNotes = async () => {
    if (!notesFor) return;
    setNotesSaving(true);
    const { error } = await db
      .from("campaign_dm_notes")
      .upsert(
        { campaign_id: notesFor, notes: notesDraft, updated_at: new Date().toISOString() },
        { onConflict: "campaign_id" },
      );
    setNotesSaving(false);
    setNotesError(error ? "Couldn't save your notes. Click in and out of the box to try again." : null);
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1400);
    } catch { /* noop */ }
  };

  function openCampaign(id: string | null) {
    keepNoneRef.current = id === null;
    setSelectedCampaignId(id);
  }

  function openNewCampaign() {
    setNewCampaignError(null);
    setNewCampaignOpen(true);
    openCampaign(null);
  }

  async function submitNewCampaign(e?: React.FormEvent) {
    e?.preventDefault();
    if (newCampaignBusy) return;
    if (!allowForGuest("campaign")) return;
    setNewCampaignBusy(true);
    setNewCampaignError(null);
    const { id, error } = await createCampaign(userId, newCampaignName);
    setNewCampaignBusy(false);
    if (error) { setNewCampaignError(error); return; }
    setNewCampaignName("");
    setNewCampaignOpen(false);
    await load();
    if (id) openCampaign(id);
  }

  /** Start one of the ready-to-run campaigns, with its maps. */
  async function startPremade(premadeId: string) {
    if (newCampaignBusy) return;
    setNewCampaignBusy(true);
    setNewCampaignError(null);
    setPremadeStep("Getting ready…");
    try {
      const { createPremadeCampaign } = await import("@/lib/premadeCreate");
      const { id, error } = await asGuestSample(() => createPremadeCampaign(userId, premadeId, setPremadeStep));
      if (id) {
        setNewCampaignOpen(false);
        await load();
        openCampaign(id);
        setView("quests");
      }
      if (error && id) toast(error);
      else if (error) { setNewCampaignOpen(true); setNewCampaignError(error); }
    } catch {
      setNewCampaignOpen(true);
      setNewCampaignError("The campaign couldn't be made. Check your connection and try again.");
    } finally {
      setNewCampaignBusy(false);
      setPremadeStep(null);
    }
  }

  async function startSampleCampaign() {
    if (newCampaignBusy) return;
    setNewCampaignBusy(true);
    setNewCampaignError(null);
    const { id, error } = await asGuestSample(() => createStarterCampaign(userId));
    setNewCampaignBusy(false);
    if (id) {
      setNewCampaignOpen(false);
      await load();
      openCampaign(id);
      setView("quests");
    }
    if (error && id) toast(error);
    else if (error) { setNewCampaignOpen(true); setNewCampaignError(error); }
  }

  async function regenerateCode() {
    if (!selected) return;
    const { error } = await db.from("campaigns").update({ join_code: makeJoinCode() }).eq("id", selected.campaign.id);
    if (error) toast("Couldn't make a new join code. Try again.");
    load();
  }

  if (liveFor && selected && selected.campaign.id === liveFor) {
    return (
      <Suspense fallback={<PanelLoading />}>
        <LiveTable
          campaignId={selected.campaign.id}
          userId={userId}
          isDm
          members={selected.members}
          onClose={() => setLiveFor(null)}
        />
      </Suspense>
    );
  }

  return (
    <>
      {/* Full-screen DM mode — darker, more authoritative palette */}
      <div
        className="j-dm-page flex flex-col"
        style={{
          background: "linear-gradient(180deg, #0a0806 0%, #12100c 100%)",
          color: "var(--color-ink)",
        }}
        role="region"
        aria-label="Dungeon Master side"
      >
        <FirstRunTour kind="dm" />
        {/* Top nav */}
        <header
          className="flex items-center justify-between gap-2 px-3 sm:px-4 md:px-6 py-3 border-b"
          style={{
            background: "linear-gradient(180deg, rgba(20,15,10,0.9), rgba(10,8,6,0.9))",
            borderColor: "rgba(255,106,0,0.25)",
            boxShadow: "0 2px 12px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.04)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-2xl"><CastleIcon aria-hidden="true" className="j-ico" /></span>
            <div className="min-w-0">
              <div className="hidden sm:block text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Dungeon Master Mode</div>
              <h2 className="j-h text-lg md:text-xl truncate">DM Dashboard</h2>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <SideSwitch current="dm" compact />
            <button
              ref={burgerRef}
              className="j-burger shrink-0"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="dm-menu-drawer"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span /><span /><span />
            </button>
          </div>
        </header>
        {menuOpen && (
          <MenuDrawer
            id="dm-menu-drawer"
            label="Dungeon Master menu"
            onClose={() => { setMenuOpen(false); burgerRef.current?.focus(); }}
          >
            {(close) => (
              <>
                <nav className="j-nav-group" aria-label="Sides">
                  <button className="j-menu-item" onClick={() => { close(); openSide("player"); }}>
                    <span><span aria-hidden="true"><DramaIcon aria-hidden="true" className="j-ico" /> </span>Player Journal</span>
                  </button>
                  <button className="j-menu-item" onClick={() => { close(); openNewCampaign(); }}>
                    <span><span aria-hidden="true"><PlusIcon aria-hidden="true" className="j-ico" /> </span>New Campaign</span>
                  </button>
                  <button className="j-menu-item" onClick={() => { close(); openCampaign(null); setNewCampaignOpen(false); setCodeOpen(true); }}>
                    <span><span aria-hidden="true"><KeyIcon aria-hidden="true" className="j-ico" /> </span>Co-DM or watch code</span>
                  </button>
                </nav>
                {selected ? (
                  <>
                    <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mt-4 mb-2 truncate">{selected.campaign.name}</div>
                    <nav className="j-nav-group" aria-label="Campaign pages">
                      {DM_VIEW_TABS.map(([id, label]) => (
                        <button
                          key={id}
                          className="j-menu-item"
                          aria-current={view === id ? "page" : undefined}
                          onClick={() => { close(); setView(id); }}
                        >
                          <span><GlyphLabel text={label} /></span>
                        </button>
                      ))}
                      <button className="j-menu-item" onClick={() => { close(); openCampaign(null); }}>
                        <span><span aria-hidden="true"><ArrowLeftIcon aria-hidden="true" className="j-ico" /> </span>All campaigns</span>
                      </button>
                    </nav>
                  </>
                ) : rows.length > 0 && (
                  <>
                    <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mt-4 mb-2">Campaigns</div>
                    <nav className="j-nav-group" aria-label="Campaigns">
                      {rows.map(({ campaign }) => (
                        <button key={campaign.id} className="j-menu-item" onClick={() => { close(); setNewCampaignOpen(false); openCampaign(campaign.id); }}>
                          <span className="truncate"><span aria-hidden="true"><ShieldIcon aria-hidden="true" className="j-ico" /> </span>{campaign.name}</span>
                        </button>
                      ))}
                    </nav>
                  </>
                )}
                <nav className="j-nav-group mt-4" aria-label="Help">
                  <button className="j-menu-item" onClick={() => { close(); replayTours(); }}>
                    <span><span aria-hidden="true"><CircleHelpIcon aria-hidden="true" className="j-ico" /> </span>Quick Tour</span>
                  </button>
                  <div className="hidden md:block">
                    <button className="j-menu-item" onClick={() => { close(); saveNavLayout(sideNav ? "top" : "side"); }}>
                      <span><span aria-hidden="true">{sideNav ? <><ArrowUpIcon aria-hidden="true" className="j-ico" /> </> : <><ArrowLeftIcon aria-hidden="true" className="j-ico" /> </>}</span>{sideNav ? "Show sections as tabs on top" : "Show sections in a sidebar"}</span>
                    </button>
                  </div>
                </nav>
                <div className="border-t border-[rgba(255,106,0,0.2)] my-4" />
                <nav className="j-nav-group" aria-label="Account">
                  <button className="j-menu-item" onClick={onSignOut}>
                    <span><span aria-hidden="true"><DoorOpenIcon aria-hidden="true" className="j-ico" /> </span>Sign Out</span>
                  </button>
                </nav>
              </>
            )}
          </MenuDrawer>
        )}

        {/* Two-panel body */}
        <div className="flex-1 flex min-h-0">
          {/* Sidebar: campaign list */}
          <aside
            className={`${(sideNav && selected) ? "hidden" : selectedCampaignId || newCampaignOpen ? "hidden md:block" : "block"} w-full md:w-72 lg:w-80 shrink-0 border-r overflow-y-auto`}
            style={{
              background: "rgba(8,6,4,0.6)",
              borderColor: "rgba(255,106,0,0.18)",
            }}
          >
            <div className="p-3">
              <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] px-2 mb-2">Campaigns</div>
              <button className="j-btn w-full mb-3" onClick={openNewCampaign}><PlusIcon aria-hidden="true" className="j-ico" /> New Campaign</button>
              <div className="mb-3"><GmNotifications userId={userId} /></div>
              {loading && <div className="text-[var(--color-muted)] italic text-sm px-2">Gathering scrolls…</div>}
              {!loading && rows.length === 0 && (
                <div className="text-xs italic text-[var(--color-muted)] px-2 py-4 leading-relaxed">
                  No campaigns yet. Create your first realm and invite the party.
                </div>
              )}
              <div className="space-y-2">
                {rows.map(({ campaign, members }) => {
                  const active = campaign.id === selectedCampaignId;
                  const playerCount = members.length;
                  return (
                    <div
                      key={campaign.id}
                      className="w-full text-left p-3 rounded-xl transition-all"
                      style={{
                        background: active
                          ? "linear-gradient(135deg, rgba(255,106,0,0.15), rgba(255,106,0,0.05))"
                          : "rgba(20,15,10,0.7)",
                        border: `1px solid ${active ? "rgba(255,106,0,0.5)" : "rgba(255,106,0,0.15)"}`,
                        boxShadow: active
                          ? "0 2px 12px rgba(255,106,0,0.15), inset 0 1px 0 rgba(255,255,255,0.05)"
                          : "inset 0 1px 0 rgba(255,255,255,0.03)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => { setNewCampaignOpen(false); openCampaign(campaign.id); }}
                        aria-current={active ? "true" : undefined}
                        className="w-full text-left flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="j-glow-text text-sm truncate" style={{ fontFamily: "var(--font-uncial)" }}>
                            {campaign.name}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span
                              className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-full"
                              style={{
                                background: playerCount > 0 ? "rgba(50,200,120,0.15)" : "rgba(150,150,150,0.12)",
                                color: playerCount > 0 ? "rgb(120,220,160)" : "var(--color-muted)",
                                border: `1px solid ${playerCount > 0 ? "rgba(50,200,120,0.3)" : "rgba(150,150,150,0.2)"}`,
                              }}
                            >
                              {playerCount > 0 ? "● Active" : "○ Empty"}
                            </span>
                            <span className="text-[10px] text-[var(--color-muted)]">
                              <UsersIcon aria-hidden="true" className="j-ico" /> {playerCount}
                            </span>
                          </div>
                        </div>
                      </button>
                      {!guest && <button
                        type="button"
                        className="flex items-center gap-1 mt-2 text-[10px] text-[var(--color-muted)]"
                        onClick={() => copyCode(campaign.join_code)}
                        aria-label={`Copy join code ${campaign.join_code}`}
                      >
                        <code className="tracking-widest">{campaign.join_code}</code>
                        <span className="ml-1 opacity-70 hover:opacity-100" aria-live="polite">
                          {copiedCode === campaign.join_code ? <><CheckIcon aria-hidden="true" className="j-ico" /> copied</> : <><ClipboardIcon aria-hidden="true" className="j-ico" /> copy</>}
                        </span>
                      </button>}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* With the sidebar layout, an open campaign's sections take the campaign list's place. */}
          {sideNav && selected && (
            <PageSidebar
              label="Campaign sections"
              groups={DM_SIDE_GROUPS}
              active={view}
              onSelect={(id) => setView(id as DmView)}
              fill
              header={
                <div className="min-w-0">
                  <button type="button" className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] hover:text-[var(--color-flame)]" onClick={() => openCampaign(null)}>
                    <ArrowLeftIcon aria-hidden="true" className="j-ico" /> All campaigns
                  </button>
                  <div className="j-glow-text text-sm truncate" style={{ fontFamily: "var(--font-uncial)" }} title={selected.campaign.name}>{selected.campaign.name}</div>
                </div>
              }
            />
          )}

          {/* Main area */}
          <main className="flex-1 min-w-0 overflow-y-auto">
            {codeOpen && !selected && (
              <section className="p-6 max-w-md mx-auto mt-10 j-card space-y-3" aria-label="Use a co-DM or watch code">
                <div className="flex items-center gap-2"><h2 className="j-h text-xl flex-1"><KeyIcon aria-hidden="true" className="j-ico" /> Co-DM or watch a game</h2><button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" onClick={() => setCodeOpen(false)}>Close</button></div>
                <p className="text-xs text-[var(--color-muted)]">A DM can give you a code from their campaign's Settings page. A co-DM code lets you help run their game. A watch code lets you follow it without playing.</p>
                <JoinWithCodeCard userId={userId} onJoinedCoDm={(id) => { setCodeOpen(false); void load().then(() => openCampaign(id)); }} />
              </section>
            )}
            {newCampaignOpen && !selected && (
              <form className="p-6 max-w-md mx-auto mt-10 j-card space-y-3" onSubmit={submitNewCampaign}>
                <h2 className="j-h text-xl">New campaign</h2>
                <label className="block text-sm">
                  <span className="text-[var(--color-muted)]">Campaign name</span>
                  <input
                    className="j-input w-full mt-1"
                    autoFocus
                    maxLength={80}
                    value={newCampaignName}
                    onChange={(e) => setNewCampaignName(e.target.value)}
                    placeholder="The Crooked Moon"
                  />
                </label>
                {newCampaignError && <p className="text-sm text-[var(--color-blood)]" role="alert">{newCampaignError}</p>}
                <div className="flex gap-2 justify-end">
                  <button type="button" className="j-btn j-btn-ghost" onClick={() => setNewCampaignOpen(false)} disabled={newCampaignBusy}>Cancel</button>
                  <button type="submit" className="j-btn" disabled={newCampaignBusy || !newCampaignName.trim()}>
                    {newCampaignBusy ? "Creating…" : "Create campaign"}
                  </button>
                </div>
                <p className="text-xs text-[var(--color-muted)]">You'll get a join code to share with your players.</p>
                <div className="border-t border-[rgba(255,106,0,0.2)] pt-3">
                  <button type="button" className="j-btn j-btn-ghost w-full" onClick={startSampleCampaign} disabled={newCampaignBusy}>
                    <SparklesIcon aria-hidden="true" className="j-ico" /> Or start with a sample adventure
                  </button>
                  <p className="text-xs text-[var(--color-muted)] mt-1">A small ready-to-run adventure with quests, lore and handouts you can change.</p>
                </div>
                <div className="border-t border-[rgba(255,106,0,0.2)] pt-3">
                  <Suspense fallback={<PanelLoading />}>
                    <PremadePicker busy={newCampaignBusy} step={premadeStep} onStart={(id) => void startPremade(id)} />
                  </Suspense>
                </div>
              </form>
            )}
            {!selected && !loading && !newCampaignOpen && !codeOpen && (
              <div className="p-6 text-center mt-20">
                <div className="text-6xl mb-4"><SwordsIcon aria-hidden="true" className="j-ico" /></div>
                <h2 className="j-h text-2xl">Select a campaign or create your first one</h2>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button className="j-btn" onClick={openNewCampaign}>Create Campaign</button>
                  <button className="j-btn j-btn-ghost" onClick={startSampleCampaign} disabled={newCampaignBusy}>
                    {newCampaignBusy ? "Setting the table…" : <><SparklesIcon aria-hidden="true" className="j-ico" /> Try a sample adventure</>}
                  </button>
                </div>
                <p className="text-sm text-[var(--color-muted)] mt-3 max-w-sm mx-auto">The sample is a short level 1 adventure with quests, lore and handouts ready to reveal to your players.</p>
                {newCampaignError && <p className="text-sm text-[var(--color-blood)] mt-2" role="alert">{newCampaignError}</p>}
                <div className="max-w-xl mx-auto mt-6">
                  <Suspense fallback={<PanelLoading />}>
                    <PremadePicker busy={newCampaignBusy} step={premadeStep} onStart={(id) => void startPremade(id)} />
                  </Suspense>
                </div>
              </div>
            )}
            {selected && (
              <div className="p-4 md:p-6 space-y-5 max-w-5xl mx-auto">
                {/* Mobile back */}
                <button
                  className="md:hidden j-btn j-btn-ghost !py-1 !px-3 text-xs"
                  onClick={() => openCampaign(null)}
                >
                  <ArrowLeftIcon aria-hidden="true" className="j-ico" /> Campaigns
                </button>

                {/* Campaign header */}
                 <div className="flex items-start gap-3 flex-wrap">
                   <div className="min-w-0 flex-1">
                   <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Campaign</div>
                   <div className="flex items-center gap-2"><h1 className="j-glow-text text-2xl md:text-3xl" style={{ fontFamily: "var(--font-uncial)" }}>{selected.campaign.name}</h1>{!selected.isOwner && <span className="text-[9px] uppercase rounded-full px-2 py-1 border border-[rgba(120,170,255,.4)] text-[rgb(150,190,255)]" title="You help run this campaign"><HandshakeIcon aria-hidden="true" className="j-ico" /> Co-DM</span>}<span className="inline-flex items-center gap-1.5 text-[9px] uppercase rounded-full px-2 py-1 border border-[rgba(50,200,120,.35)] text-[rgb(120,220,160)]"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />Active</span></div>
                  <div className="mt-2"><DmLiveButton campaignId={selected.campaign.id} onOpen={() => { if (allowForGuest("chat")) setLiveFor(selected.campaign.id); }} /></div>
                  {/* Map pages need the room, so they skip the blurb and join code. */}
                  {selected.campaign.description && !MAP_VIEWS.includes(view) && (
                    <p className="text-sm text-[var(--color-muted)] italic mt-1 line-clamp-2 md:line-clamp-none" title={selected.campaign.description}>{selected.campaign.description}</p>
                  )}
                   <div className={`${MAP_VIEWS.includes(view) ? "hidden" : "flex"} items-center gap-2 mt-2 text-xs text-[var(--color-muted)] flex-wrap`}>
                    {/* Guests can't invite anyone, so they don't see the join code or invite buttons. */}
                    {!guest && (<>
                    <span>Join code:</span>
                    <code className="tracking-widest text-[var(--color-ink)] px-2 py-0.5 rounded" style={{ background: "rgba(255,106,0,0.08)" }}>
                      {selected.campaign.join_code}
                    </code>
                    <button
                      className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs"
                      onClick={() => { if (allowForGuest("join")) copyCode(selected.campaign.join_code); }}
                    >
                      {copiedCode === selected.campaign.join_code ? <><CheckIcon aria-hidden="true" className="j-ico" /> Copied</> : <><ClipboardIcon aria-hidden="true" className="j-ico" /> Copy</>}
                    </button>
                     <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={() => { if (allowForGuest("join")) copyCode(`${window.location.origin}/?join=${selected.campaign.join_code}`); }}><LinkIcon aria-hidden="true" className="j-ico" /> Invite Link</button>
                    </>)}
                     <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={() => setSearchOpen(true)} aria-label="Search this campaign (Ctrl+K)" title="Search quests, lore and handouts (Ctrl+K)"><SearchIcon aria-hidden="true" className="j-ico" /> Search</button>
                     {selected.isOwner && !guest && <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={regenerateCode}><RotateCwIcon aria-hidden="true" className="j-ico" /> Regenerate</button>}
                  </div>
                   </div>
                </div>

                {/* Section tabs */}
                 {/* Phones and tablets: pick a group, then one of its sections, so 22 tabs never run off the screen. */}
                 {(() => {
                   const viewGroup = Math.max(0, groupIndexOf(DM_SIDE_GROUPS, view));
                   const shown = DM_SIDE_GROUPS[pickedGroup ?? viewGroup] ?? DM_SIDE_GROUPS[viewGroup];
                   return (
                     <div className={`space-y-2 ${sideNav ? "md:hidden" : "lg:hidden"}`}>
                       <div className="flex flex-wrap gap-1.5" role="group" aria-label="Section groups">
                         {DM_SIDE_GROUPS.map((g, i) => (
                           <button
                             key={g.title}
                             type="button"
                             className="j-chip j-tap text-xs"
                             aria-pressed={shown === g}
                             onClick={() => setPickedGroup(i === viewGroup ? null : i)}
                           >
                             {g.title}
                             {i === viewGroup && shown !== g && <span aria-hidden="true"> •</span>}
                           </button>
                         ))}
                       </div>
                       <div ref={groupRowRef} className="flex gap-1 overflow-x-auto border-b border-[rgba(255,106,0,.2)]" role="tablist" aria-label={`${shown.title} sections`} onKeyDown={onTabListKeyDown}>
                         {shown.items.map(({ id, label }) => (
                           <button
                             key={id}
                             onClick={() => { setPickedGroup(null); setView(id as DmView); }}
                             role="tab"
                             aria-selected={view === id}
                             tabIndex={view === id || (!shown.items.some((t) => t.id === view) && id === shown.items[0].id) ? 0 : -1}
                             className={`j-tab ${view === id ? "active" : ""}`}
                           >
                             <GlyphLabel text={label} />
                           </button>
                         ))}
                       </div>
                     </div>
                   );
                 })()}

                 {/* Laptops with tabs on top: the full row. */}
                 <div ref={tabRowRef} className={`hidden ${sideNav ? "" : "lg:flex"} gap-1 overflow-x-auto border-b border-[rgba(255,106,0,.2)]`} role="tablist" aria-label="Campaign sections" onKeyDown={onTabListKeyDown}>
                   {DM_VIEW_TABS.map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setView(id)}
                      role="tab"
                      aria-selected={view === id}
                      tabIndex={view === id ? 0 : -1}
                       className={`j-tab ${view === id ? "active" : ""}`}
                    >
                      <GlyphLabel text={label} />
                    </button>
                  ))}
                </div>

                <SearchPalette
                  open={searchOpen}
                  onClose={() => setSearchOpen(false)}
                  label="Search this campaign"
                  placeholder="Search quests, lore, handouts…"
                  emptyHint="Search this campaign's quests, lore and handouts, or jump to a section."
                  load={() => loadCampaignSearch(selected.campaign.id, DM_VIEW_TABS)}
                  onPick={(hit) => {
                    if (!DM_VIEWS.includes(hit.target as DmView)) return;
                    setView(hit.target as DmView);
                    if (hit.kind !== "page") revealSearchHit(hit.title, "dm-view");
                  }}
                />
                <PageTurn pageKey={view} direction={viewDir}><div className="space-y-5" id="dm-view">
                 <ChatToastWatcher campaignIds={[selected.campaign.id]} userId={userId} paused={view === "chat"} />
                 <RollToastWatcher campaignIds={[selected.campaign.id]} userId={userId} paused={view === "rolls"} />
                 <PartyAlertWatcher campaignId={selected.campaign.id} userId={userId} isDm />
                <Suspense fallback={<PanelLoading />}>
                {view === "party" && <PartyDashboard campaignId={selected.campaign.id} userId={userId} isDm
                  onGrantLevelUp={async (cid) => { await db.rpc("dm_set_level_up", { _character_id: cid, _pending: true }); load(); }}
                  onViewSheet={(cid) => { const m = selected.members.find((x) => x.character_id === cid); if (m?.character && m.share_sheet_with_dm) setSelectedSheet({ character: m.character, playerName: m.player_name, campaignName: selected.campaign.name, campaignId: selected.campaign.id }); else alert("This player hasn't shared their sheet with you yet. Request access from the Player Roster."); }} />}
                {view === "party" && <MemorialWall campaignId={selected.campaign.id} isDm />}
                {view === "map" && <WorldMapPanel campaignId={selected.campaign.id} userId={userId} />}
                {view === "battle" && <DmBattleMapPanel campaignId={selected.campaign.id} userId={userId} initialMapId={battleMapId} onOpenBuilder={() => setView("builder")} />}
                {view === "builder" && <MapBuilder campaignId={selected.campaign.id} onUseInGame={(id) => { setBattleMapId(id); setView("battle"); }} />}
                 {view === "combat" && <CombatTracker campaignId={selected.campaign.id} members={selected.members} />}
                 {view === "journal" && <div className="space-y-4"><div className="flex justify-end"><NpcGeneratorButton campaignId={selected.campaign.id} /></div><CampaignJournal campaignId={selected.campaign.id} userId={userId} isDm /></div>}
                 {view === "chat" && <ChatLobby key={selected.campaign.id} campaignId={selected.campaign.id} userId={userId} isDm />}
                 {view === "rolls" && <PartyRollsFeed campaignId={selected.campaign.id} userId={userId} isDm />}
                 {view === "quests" && <DmQuestPanel campaignId={selected.campaign.id} />}
                 {view === "schedule" && <SessionScheduler campaignId={selected.campaign.id} userId={userId} isDm myName="DM" campaignName={selected.campaign.name} />}
                 {view === "handouts" && <DmHandoutPanel campaignId={selected.campaign.id} members={selected.members} />}
                 {view === "loot" && <PartyLootPanel campaignId={selected.campaign.id} userId={userId} isDm />}
                 {view === "shops" && <DmShopsPanel campaignId={selected.campaign.id} />}
                 {view === "homebrew" && <DmHomebrewPanel campaignId={selected.campaign.id} userId={userId} />}
                 {view === "sounds" && <Soundboard />}
                 {view === "rules" && <RulesLookup />}
                 {view === "lore" && <DmLorePanel campaignId={selected.campaign.id} />}
                 {view === "monsters" && <MonsterLibrary campaignId={selected.campaign.id} members={selected.members} />}
                 {view === "hub" && <CampaignHub campaignId={selected.campaign.id} userId={userId} isDm />}
                 {view === "tools" && <DmToolsPanel campaignId={selected.campaign.id} userId={userId} members={selected.members} />}
                 {view === "settings" && (selected.isOwner
                   ? <div className="space-y-4"><section className="j-card space-y-2"><h3 className="j-h text-lg">Campaign Settings</h3><p className="text-sm text-[var(--color-muted)]">Your DM notes are on the <button className="underline text-[var(--color-flame)]" onClick={() => setView("roster")}>Player Roster</button> tab. Players can't read them; your co-DMs can.</p></section><CampaignHelpersCard campaignId={selected.campaign.id} /><DiscordSettings campaignId={selected.campaign.id} /></div>
                   : <CoDmSettings campaignId={selected.campaign.id} userId={userId} onLeft={() => { openCampaign(null); void load(); }} />)}

                {view === "roster" && (<>
                {/* Campaign Overview */}
                <section
                  className="rounded-2xl p-4 md:p-5"
                  style={{
                    background: "linear-gradient(135deg, rgba(30,22,14,0.7), rgba(18,14,10,0.7))",
                    border: "1px solid rgba(255,106,0,0.2)",
                    boxShadow: "0 2px 16px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.04)",
                  }}
                >
                  <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-3">Campaign Overview</div>
                   <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
                    <StatBubble label="Players" value={selected.members.length} icon="👥" />
                    <StatBubble label="Sessions" value={selected.sessionCount} icon="📜" />
                    <StatBubble
                      label="Pending Homebrew"
                      value={selected.pendingHomebrew}
                      icon="⏳"
                      accent={selected.pendingHomebrew > 0}
                    />
                     <StatBubble label="Combat" value={activeCombat[selected.campaign.id] ? 1 : 0} icon="⚔️" accent={activeCombat[selected.campaign.id]} />
                  </div>
                  <div className="mt-4">
                    <label className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] block mb-1">
                      Session Notes
                    </label>
                    <textarea aria-label="Write your private DM notes for this campaign"
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      onBlur={saveNotes} disabled={!notesFor}
                      rows={4}
                      placeholder="Write your private DM notes for this campaign…"
                      className="w-full rounded-xl px-3 py-2 text-sm"
                      style={{
                        background: "rgba(8,6,4,0.6)",
                        border: "1px solid rgba(255,106,0,0.2)",
                        color: "var(--color-ink)",
                        resize: "vertical",
                      }}
                    />
                    <div className="text-[10px] text-[var(--color-muted)] mt-1 h-3">
                      {notesError ?? (notesSaving ? "Saving…" : "Auto-saves when you click away.")}
                    </div>
                  </div>
                </section>

                {/* Roster */}
                <section>
                  <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-2">
                    Player Roster · {selected.members.length}
                  </div>
                  {selected.members.length === 0 && (
                    <div
                      className="rounded-xl p-4 text-xs italic text-[var(--color-muted)]"
                      style={{ background: "rgba(20,15,10,0.5)", border: "1px dashed rgba(255,106,0,0.2)" }}
                    >
                      {guest ? "No players yet. Inviting players needs a free account." : "No players yet. Share the join code above to invite adventurers."}
                    </div>
                  )}
                  <div className="grid gap-3 md:grid-cols-2">
                    {selected.members.map((m) => (
                      <RosterCard
                        key={m.membership_id}
                        member={m}
                        requesting={requesting === m.membership_id}
                        requested={!!requested[m.membership_id]}
                        review={reviews ? (m.character_id ? reviews.get(m.character_id) ?? null : null) : undefined}
                        coDm={!selected.isOwner}
                        onRequest={() => requestAccess(m, selected.campaign)}
                        onToggleLevelUp={async (v) => {
                          if (!m.character_id) return;
                          const { error } = await db.rpc("dm_set_level_up", { _character_id: m.character_id, _pending: v });
                          if (!error) load();
                        }}
                        onView={() =>
                          m.character &&
                          setSelectedSheet({
                            character: m.character,
                            playerName: m.player_name,
                            campaignName: selected.campaign.name,
                            campaignId: selected.campaign.id,
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
                </>)}
                </Suspense></div></PageTurn>
                <SoundsPlayingBar onOpen={() => setView("sounds")} />
              </div>
            )}
          </main>
        </div>
      </div>

      {selectedSheet && (
        <DmSheetView
          character={selectedSheet.character}
          playerName={selectedSheet.playerName}
          campaignName={selectedSheet.campaignName}
          campaignId={selectedSheet.campaignId}
          onReviewed={reloadReviews}
          onClose={() => setSelectedSheet(null)}
        />
      )}
    </>
  );
}

function StatBubble({ label, value, icon, accent }: { label: string; value: number; icon: string; accent?: boolean }) {
  return (
    <div
      className="rounded-xl p-3 text-center"
      style={{
        background: accent
          ? "linear-gradient(135deg, rgba(255,106,0,0.18), rgba(255,106,0,0.06))"
          : "rgba(8,6,4,0.55)",
        border: `1px solid ${accent ? "rgba(255,106,0,0.4)" : "rgba(255,106,0,0.15)"}`,
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      <div className="text-lg"><Glyph g={icon} /></div>
      <div className="j-glow-text text-xl leading-tight">{value}</div>
      <div className="text-[9px] uppercase tracking-wider text-[var(--color-muted)] mt-0.5"><GlyphLabel text={label} /></div>
    </div>
  );
}

function RosterCard({ member, onView, onRequest, requesting, requested, onToggleLevelUp, review, coDm }: {
  member: Member; onView: () => void; onRequest: () => void; requesting: boolean; requested: boolean;
  /** Co-DMs can't read players' sheets; those stay with the main DM. */
  coDm?: boolean;
  onToggleLevelUp: (pending: boolean) => void;
  /** Undefined while reviews can't be read; null when this sheet has no review yet. */
  review?: CampaignReview | null;
}) {
  const c = member.character;
  const shared = member.share_sheet_with_dm;

  return (
    <div
      className="rounded-2xl p-4 flex gap-3 transition-all"
      style={{
        background: "linear-gradient(135deg, rgba(28,20,14,0.75), rgba(16,12,9,0.75))",
        border: "1px solid rgba(255,106,0,0.2)",
        boxShadow: "0 2px 14px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.04)",
      }}
    >
      {/* Portrait */}
      <div className="shrink-0">
        {c?.image_url ? (
          <img
            src={c.image_url}
            alt=""
            className="w-20 h-20 rounded-xl object-cover"
            style={{ border: "1px solid rgba(255,106,0,0.35)", boxShadow: "0 2px 8px rgba(0,0,0,0.5)" }}
          />
        ) : (
          <div
            className="w-20 h-20 rounded-xl flex items-center justify-center text-3xl"
            style={{ background: "rgba(8,6,4,0.6)", border: "1px solid rgba(255,106,0,0.2)" }}
          >
            {c ? <SwordsIcon aria-hidden="true" className="j-ico" /> : <UserIcon aria-hidden="true" className="j-ico" />}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <div className="j-glow-text text-base truncate"><UserIcon aria-hidden="true" className="j-ico" /> {member.player_name}</div>
        {c ? (
          <>
            <div className="text-[12px] truncate">as <b>{c.name || "Unnamed"}</b></div>
            <div className="text-[11px] text-[var(--color-muted)] truncate">
              {formatMulticlass(c.class_level, c.class_level_2) || "—"}
              {c.race ? ` · ${c.race}` : ""}
            </div>
            <div className="text-[10px] text-[var(--color-muted)] mt-0.5">Level {totalLevel(c)}</div>
            {shared && review !== undefined && <ReviewBadgeChip review={review} />}

            {/* At-a-glance vitals */}
            <div className="flex gap-2 mt-2">
              <MiniStat label="HP" value={`${c.hp_current}/${c.hp_max}`} />
              <MiniStat label="AC" value={c.armor_class} />
              <MiniStat label="SPD" value={c.speed} />
            </div>

            <div className="mt-2">
              {c.pending_level_up ? (
                <button onClick={() => onToggleLevelUp(false)} className="j-btn j-btn-ghost lvl-glow !py-1 !px-3 text-xs w-full">
                  <HourglassIcon aria-hidden="true" className="j-ico" /> Level Up Pending · Revoke
                </button>
              ) : (
                <button onClick={() => onToggleLevelUp(true)} className="j-btn !py-1 !px-3 text-xs w-full">
                  <ArrowUpIcon aria-hidden="true" className="j-ico" /> Grant Level Up
                </button>
              )}
            </div>
            <div className="mt-2">
              {shared ? (
                <button
                  onClick={onView}
                  className="j-btn !py-1 !px-3 text-xs w-full"
                  style={{ borderColor: "rgba(255,106,0,0.55)" }}
                >
                  <EyeIcon aria-hidden="true" className="j-ico" /> View Full Sheet
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div
                    className="text-[10px] italic px-2 py-1.5 rounded-lg text-center"
                    style={{
                      background: "rgba(120,120,120,0.08)",
                      border: "1px dashed rgba(150,150,150,0.3)",
                      color: "var(--color-muted)",
                    }}
                  >
                    <LockIcon aria-hidden="true" className="j-ico" /> Access Not Granted
                  </div>
                  <button
                    onClick={onRequest}
                    disabled={requesting || requested}
                    className="j-btn j-btn-ghost !py-1 !px-3 text-xs w-full"
                  >
                    {requested ? <><MailIcon aria-hidden="true" className="j-ico" /> Request Sent</> : requesting ? "Sending…" : <><MailIcon aria-hidden="true" className="j-ico" /> Request Access</>}
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="text-[11px] italic text-[var(--color-muted)] mt-2">{coDm && member.character_id ? "Character sheets stay with the main DM. The Party tab shows everyone's health." : "No character linked yet."}</div>
        )}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div
      className="flex-1 rounded-lg py-1 text-center"
      style={{
        background: "rgba(8,6,4,0.55)",
        border: "1px solid rgba(255,106,0,0.15)",
      }}
    >
      <div className="text-[9px] uppercase text-[var(--color-muted)] tracking-wider"><GlyphLabel text={label} /></div>
      <div className="j-glow-text text-xs leading-tight">{value}</div>
    </div>
  );
}

function ReadOnlySheetModal({ character, onClose }: { character: Character; onClose: () => void }) {
  const [bundle, setBundle] = useState<SheetBundle | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cid = character.id;
      const [ab, sk, at, sp, sm, tr, eq, cu] = await Promise.all([
        db.from("ability_scores").select("*").eq("character_id", cid).maybeSingle(),
        db.from("skills").select("*").eq("character_id", cid),
        db.from("attacks").select("*").eq("character_id", cid),
        db.from("spells").select("*").eq("character_id", cid).order("spell_level"),
        db.from("spell_meta").select("*").eq("character_id", cid).maybeSingle(),
        db.from("traits").select("*").eq("character_id", cid).maybeSingle(),
        db.from("equipment").select("*").eq("character_id", cid),
        db.from("currency").select("*").eq("character_id", cid).maybeSingle(),
      ]);
      if (!alive) return;
      setBundle({
        character,
        abilities: (ab.data as Abilities) ?? null,
        skills: (sk.data as Skill[]) ?? [],
        attacks: (at.data as Attack[]) ?? [],
        spells: (sp.data as Spell[]) ?? [],
        spellMeta: (sm.data as SpellMeta) ?? null,
        traits: (tr.data as Traits) ?? null,
        equipment: (eq.data as Equipment[]) ?? [],
        currency: (cu.data as Currency) ?? null,
      });
    })();
    return () => { alive = false; };
  }, [character]);

  const c = character;
  const abils = bundle?.abilities;
  const abilRow: { key: keyof Abilities; label: string }[] = [
    { key: "strength", label: "STR" }, { key: "dexterity", label: "DEX" },
    { key: "constitution", label: "CON" }, { key: "intelligence", label: "INT" },
    { key: "wisdom", label: "WIS" }, { key: "charisma", label: "CHA" },
  ];

  return (
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-start md:items-center justify-center p-2 md:p-6 overflow-y-auto j-fade" onClick={onClose}>
      <div
        className="j-page w-full max-w-3xl p-5 md:p-8 pl-8 sm:pl-10 md:pl-14 relative my-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="j-spine" />
        <button onClick={onClose} className="absolute top-3 right-3 j-btn j-btn-ghost !py-1 !px-3 j-icon-btn" aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button>

        <div className="flex items-start gap-4">
          {c.image_url ? (
            <img src={c.image_url} alt="" className="w-24 h-24 rounded-lg object-cover border border-[rgba(255,106,0,0.3)]" />
          ) : (
            <div className="w-24 h-24 rounded-lg border border-[rgba(255,106,0,0.3)] flex items-center justify-center text-3xl"><SwordsIcon aria-hidden="true" className="j-ico" /></div>
          )}
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]"><EyeIcon aria-hidden="true" className="j-ico" /> Read-only · shared by player</div>
            <h3 className="j-h text-2xl truncate">{c.name || "Unnamed"}</h3>
            {c.subtitle && <div className="italic text-sm text-[var(--color-muted)] truncate">{c.subtitle}</div>}
            <div className="text-sm mt-1 truncate">
              {formatMulticlass(c.class_level, c.class_level_2) || "—"}
              {c.race ? ` · ${c.race}` : ""}{c.alignment ? ` · ${c.alignment}` : ""}
            </div>
            <div className="text-xs text-[var(--color-muted)]">Level {totalLevel(c)} · PB {fmtMod(c.proficiency_bonus)}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mt-4">
          <div className="j-card text-center">
            <div className="text-[10px] uppercase text-[var(--color-muted)]">HP</div>
            <div className="j-glow-text text-lg">{c.hp_current}/{c.hp_max}</div>
          </div>
          <div className="j-card text-center">
            <div className="text-[10px] uppercase text-[var(--color-muted)]">AC</div>
            <div className="j-glow-text text-lg">{c.armor_class}</div>
          </div>
          <div className="j-card text-center">
            <div className="text-[10px] uppercase text-[var(--color-muted)]">Speed</div>
            <div className="j-glow-text text-lg">{c.speed}</div>
          </div>
        </div>

        {abils && (
          <div className="mt-4">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Abilities</div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {abilRow.map(({ key, label }) => {
                const score = (abils as any)[key] as number;
                return (
                  <div key={key} className="j-card text-center !p-2">
                    <div className="text-[10px] text-[var(--color-muted)]"><GlyphLabel text={label} /></div>
                    <div className="j-glow-text">{fmtMod(abilityMod(score))}</div>
                    <div className="text-[10px] text-[var(--color-muted)]">{score}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {bundle && bundle.skills.length > 0 && (
          <div className="mt-4 grid md:grid-cols-2 gap-4">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Saving Throws</div>
              <div className="j-card text-sm space-y-1">
                {bundle.skills.filter((s) => s.kind === "save").map((s) => (
                  <div key={s.id} className="flex justify-between">
                    <span>{s.proficient ? "● " : "○ "}{s.name}</span>
                    <span className="j-glow-text">{fmtMod(s.modifier)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Skills</div>
              <div className="j-card text-sm space-y-1 max-h-64 overflow-y-auto">
                {bundle.skills.filter((s) => s.kind === "skill").map((s) => (
                  <div key={s.id} className="flex justify-between">
                    <span>{s.proficient ? "● " : "○ "}{s.name}</span>
                    <span className="j-glow-text">{fmtMod(s.modifier)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {bundle && bundle.attacks.length > 0 && (
          <div className="mt-4">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Attacks</div>
            <div className="j-card text-sm space-y-1">
              {bundle.attacks.map((a) => (
                <div key={a.id} className="flex justify-between gap-2">
                  <span className="truncate"><SwordIcon aria-hidden="true" className="j-ico" /> {a.weapon_name}</span>
                  <span className="text-[var(--color-muted)]">{a.attack_bonus} · {a.damage_dice} {a.damage_type}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {bundle && bundle.spells.length > 0 && (
          <div className="mt-4">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">
              Spells {bundle.spellMeta && <>· DC {bundle.spellMeta.spell_save_dc} · Atk {fmtMod(bundle.spellMeta.spell_attack_bonus)}</>}
            </div>
            <div className="j-card text-sm space-y-1 max-h-64 overflow-y-auto">
              {bundle.spells.map((s) => (
                <div key={s.id} className="border-b border-[rgba(255,106,0,0.1)] last:border-0 py-1">
                  <div className="flex justify-between gap-2">
                    <span className="j-glow-text truncate">
                      {s.name}
                      {s.is_homebrew && !s.gm_approved && !s.gm_denied && <> <HourglassIcon aria-hidden="true" className="j-ico" /></>}
                      {s.is_homebrew && s.gm_approved && <> <CircleCheckIcon aria-hidden="true" className="j-ico" /></>}
                      {s.is_homebrew && s.gm_denied && <> <CircleXIcon aria-hidden="true" className="j-ico" /></>}
                    </span>
                    <span className="text-xs text-[var(--color-muted)] shrink-0">Lv {s.spell_level} {s.school}</span>
                  </div>
                  {s.description && <div className="text-xs text-[var(--color-muted)] line-clamp-2">{s.description}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {bundle && (bundle.equipment.length > 0 || bundle.currency) && (
          <div className="mt-4 grid md:grid-cols-2 gap-4">
            {bundle.equipment.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Equipment</div>
                <div className="j-card text-sm space-y-1 max-h-48 overflow-y-auto">
                  {bundle.equipment.map((e) => (
                    <div key={e.id}><Glyph g={e.emoji_icon} /> {e.name} × {e.quantity}</div>
                  ))}
                </div>
              </div>
            )}
            {bundle.currency && (
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Coin Purse</div>
                <div className="j-card text-sm grid grid-cols-5 gap-1 text-center">
                  <div><div className="text-[10px] text-[var(--color-muted)]">CP</div>{bundle.currency.cp}</div>
                  <div><div className="text-[10px] text-[var(--color-muted)]">SP</div>{bundle.currency.sp}</div>
                  <div><div className="text-[10px] text-[var(--color-muted)]">EP</div>{bundle.currency.ep}</div>
                  <div><div className="text-[10px] text-[var(--color-muted)]">GP</div>{bundle.currency.gp}</div>
                  <div><div className="text-[10px] text-[var(--color-muted)]">PP</div>{bundle.currency.pp}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {(bundle?.traits || c.backstory) && (
          <div className="mt-4">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Roleplay</div>
            <div className="j-card text-sm space-y-2">
              {bundle?.traits?.personality && <div><b>Personality:</b> {bundle.traits.personality}</div>}
              {bundle?.traits?.ideal && <div><b>Ideal:</b> {bundle.traits.ideal}</div>}
              {bundle?.traits?.bond && <div><b>Bond:</b> {bundle.traits.bond}</div>}
              {bundle?.traits?.flaw && <div><b>Flaw:</b> {bundle.traits.flaw}</div>}
              {c.backstory && <div className="whitespace-pre-wrap text-[var(--color-muted)] italic pt-1 border-t border-[rgba(255,106,0,0.1)]">{c.backstory}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewBadgeChip({ review }: { review: CampaignReview | null }) {
  const b = reviewBadge(review);
  const color = b.tone === "good" ? "var(--color-ally)" : b.tone === "warn" ? "var(--color-flame)" : "var(--color-muted)";
  return (
    <div className="mt-1">
      <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ border: `1px solid ${color}`, color }} title="Sheet review">
        {b.tone === "good" ? <><CircleCheckIcon aria-hidden="true" className="j-ico" /> </> : b.tone === "warn" ? <><PencilIcon aria-hidden="true" className="j-ico" /> </> : ""}<GlyphLabel text={b.label} />
      </span>
    </div>
  );
}

/** What a co-DM sees on the Settings page: what they can do, and a way to step down. */
function CoDmSettings({ campaignId, userId, onLeft }: { campaignId: string; userId: string; onLeft: () => void }) {
  const [error, setError] = useState("");
  async function leave() {
    if (!window.confirm("Stop being a co-DM of this campaign?")) return;
    const e = await removeHelper(campaignId, { user_id: userId, role: "co_dm" });
    if (e) { setError(e); return; }
    onLeft();
  }
  return (
    <section className="j-card space-y-2">
      <h3 className="j-h text-lg"><HandshakeIcon aria-hidden="true" className="j-ico" /> You're a co-DM here</h3>
      <p className="text-sm text-[var(--color-muted)]">You can run maps, combat, quests, handouts, lore, loot, shops, sounds and chat. The main DM keeps the campaign settings, invites, Discord, AI tools and players' private sheets.</p>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <button className="j-btn j-btn-ghost" onClick={() => void leave()}>Stop being co-DM</button>
    </section>
  );
}
