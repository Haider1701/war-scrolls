import { Suspense, useEffect, useRef, useState } from "react";
import { PageTurn } from "@/components/PageTurn";
import { turnDirection } from "@/lib/pageTurn";
import { SearchPalette } from "@/components/SearchPalette";
import { loadJournalSearch } from "@/lib/searchData";
import { isSearchShortcut, type SearchHit } from "@/lib/search";
import { revealSearchHit } from "@/lib/searchReveal";
import { FirstRunTour } from "@/components/FirstRunTour";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import { MAX_PLAYERS } from "@/lib/types";
import { Embers } from "./Embers";
import { CoverTab } from "./tabs/CoverTab";
import { StatsTab } from "./tabs/StatsTab";
import { SheetChecklist } from "./SheetChecklist";
import { SheetReviewBanner } from "./SheetReviewBanner";
import { JournalMenu } from "./JournalMenu";
import type { MenuPageId } from "@/lib/menuPages";
import { SideSwitch } from "./SideSwitch";
import { useDmBadge } from "@/hooks/use-dm-badge";
import { useSelectedTabVisible } from "@/hooks/use-selected-tab-visible";
import { useIsDm } from "@/lib/dmAccess";
import { peekPendingJoin } from "@/lib/pendingJoin";
import { PartyMiniMapDock } from "./map/PartyMiniMap";
import { useSharedBattleMap } from "./battle/useSharedBattleMap";
import { PlayerHandoutPanel, PlayerHandoutWatcher } from "./campaign/HandoutPanels";
import { PlayerTurnBanner } from "./combat/PlayerTurnBanner";
import { ChatToastWatcher, PlayerChatTab } from "@/components/campaign/PartyChat";
import { PartyRollsFeed, RollToastWatcher } from "@/components/campaign/PartyRolls";
import { useShareRollsTo } from "@/components/DiceRoller";
import { PartyAlertWatcher } from "@/components/party/PartyAlertWatcher";
import { onTabListKeyDown } from "@/hooks/use-tab-keys";
import { PlayerLiveBanner } from "@/components/live/LiveEntry";
import { lazyNamed } from "@/lib/lazyNamed";
import { PageSidebar, type SidebarItem } from "@/components/nav/PageSidebar";
import { groupTabs, navOrder, useNavLayout } from "@/lib/navLayout";
import { ArrowUpIcon, BookOpenIcon, ChevronDownIcon, SearchIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

// Tabs other than the cover and stats load their code the first time they open.
const TableModeTab = lazyNamed(() => import("@/components/tabs/TableModeTab"), "TableModeTab");
const BackstoryTab = lazyNamed(() => import("./tabs/BackstoryTab"), "BackstoryTab");
const SpellsTab = lazyNamed(() => import("./tabs/SpellsTab"), "SpellsTab");
const SessionsTab = lazyNamed(() => import("./tabs/SessionsTab"), "SessionsTab");
const NpcsGearTab = lazyNamed(() => import("./tabs/NpcsGearTab"), "NpcsGearTab");
const NotesTab = lazyNamed(() => import("./tabs/NotesTab"), "NotesTab");
const CompanionsTab = lazyNamed(() => import("./tabs/CompanionsTab"), "CompanionsTab");
const CraftingTab = lazyNamed(() => import("./tabs/CraftingTab"), "CraftingTab");
const LegacyCard = lazyNamed(() => import("./legacy/LegacyCard"), "LegacyCard");
const DiceTrayTab = lazyNamed(() => import("./tabs/DiceTrayTab"), "DiceTrayTab");
const MenuPage = lazyNamed(() => import("./menu/MenuPages"), "MenuPage");
const Codex = lazyNamed(() => import("./codex/Codex"), "Codex");
const PlayerMapTab = lazyNamed(() => import("./map/PlayerMapTab"), "PlayerMapTab");
const PlayerBattleMapTab = lazyNamed(() => import("./battle/PlayerBattleMapTab"), "PlayerBattleMapTab");
const PlayerPartyTab = lazyNamed(() => import("./party/PlayerPartyTab"), "PlayerPartyTab");
const PlayerCombatTab = lazyNamed(() => import("./combat/PlayerCombatTab"), "PlayerCombatTab");
const PlayerQuestPanel = lazyNamed(() => import("./campaign/QuestPanels"), "PlayerQuestPanel");
const MyStoryTab = lazyNamed(() => import("./tabs/MyStoryTab"), "MyStoryTab");
const CampaignHub = lazyNamed(() => import("./campaign/CampaignHub"), "CampaignHub");
const PlayerLorePanel = lazyNamed(() => import("./campaign/LorePanels"), "PlayerLorePanel");
const PlayerScheduler = lazyNamed(() => import("./campaign/SessionScheduler"), "PlayerScheduler");
const PlayerPartyLoot = lazyNamed(() => import("./campaign/PartyLootPanel"), "PlayerPartyLoot");
const PlayerShopsPanel = lazyNamed(() => import("./campaign/ShopsPanel"), "PlayerShopsPanel");
const PlayerHomebrewPanel = lazyNamed(() => import("./campaign/HomebrewPanel"), "PlayerHomebrewPanel");
const PlayerJournalPanel = lazyNamed(() => import("./campaign/PlayerJournalPanel"), "PlayerJournalPanel");
const ChatLobby = lazyNamed(() => import("@/components/live/ChatLobby"), "ChatLobby");
const RulesLookup = lazyNamed(() => import("@/components/RulesLookup"), "RulesLookup");
const LiveTable = lazyNamed(() => import("@/components/live/LiveTable"), "LiveTable");

function TabLoading() {
  return <div className="py-10 text-center text-[var(--color-muted)]" role="status"><span className="j-spinner" /> Turning the page…</div>;
}

const TABS = [
  { id: "cover", label: "Cover" },
  { id: "table", label: "⚔ Table" },
  { id: "stats", label: "Stats" },
  { id: "backstory", label: "Backstory" },
  { id: "story", label: "🌟 My Story" },
  { id: "spells", label: "Spells" },
  { id: "sessions", label: "Sessions" },
  { id: "npcs", label: "NPCs & Gear" },
  { id: "companions", label: "🐾 Companions" },
  { id: "crafting", label: "⚒️ Crafting" },
  { id: "notes", label: "Notes" },
  { id: "dice", label: "Dice Tray" },
  { id: "rules", label: "📖 Rules" },
];

/** How the sidebar groups the journal's pages (tablets and laptops). */
const SIDEBAR_GROUPS = [
  { title: "Character", ids: ["cover", "stats", "spells", "backstory", "story", "npcs", "companions", "crafting", "notes"] },
  { title: "At the table", ids: ["table", "dice", "combat", "battle", "map", "sessions", "rules"] },
  { title: "Campaign", ids: ["party", "quests", "hub", "schedule", "handouts", "chat", "rolls", "loot", "shops", "lore", "homebrew", "chronicle"] },
];
/** Icons for pages whose tab name has none. */
const SIDEBAR_ICONS: Record<string, string> = {
  cover: "📘", stats: "📊", backstory: "🪶", spells: "✨", sessions: "🕯️", npcs: "🎒", notes: "📝",
  dice: "🎯", map: "🗺️", party: "🛡️", combat: "🗡️", chronicle: "📓",
};

/** Pages of the character sheet itself, where "what's missing" and the DM's review show. */
const SHEET_TABS = new Set(["cover", "stats", "spells", "npcs"]);

export function Journal({
  initial, userId, characters, onSwitch, onBackToSelect, onCreateNew, onSignOut,
}: {
  initial: Character;
  userId: string;
  characters: Character[];
  onSwitch: (id: string) => void;
  onBackToSelect: () => void;
  onCreateNew: () => void;
  onSignOut: () => void;
}) {
  const [character, setCharacter] = useState<Character>(initial);
  const [tab, setTab] = useState("cover");
  const [turnDir, setTurnDir] = useState<"next" | "prev">("next");
  const [readOnly, setReadOnly] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // A page opened from the ☰ menu (Themes, Settings…), shown in place of the tab.
  const [menuPage, setMenuPage] = useState<MenuPageId | null>(null);
  const [highlightGm, setHighlightGm] = useState(false);
  const isDm = useIsDm(userId);
  const dmBadge = useDmBadge(userId, isDm);
  // Opened from an invite link: open the Campaigns page, which offers the join.
  useEffect(() => {
    if (peekPendingJoin()) setMenuPage("campaigns");
  }, []);
  const [codexOpen, setCodexOpen] = useState(false);
  // The live table of a campaign that is being played right now.
  const [liveFor, setLiveFor] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (isSearchShortcut(e)) { e.preventDefault(); setSearchOpen(true); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [hasMap, setHasMap] = useState(false);
  const [hasCombat, setHasCombat] = useState(false);
  const [mapSessionId, setMapSessionId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const tabRowRef = useRef<HTMLDivElement>(null);
  useSelectedTabVisible(tabRowRef, tab);
  const navLayout = useNavLayout();
  const sideNav = navLayout === "side";
  // The sidebar sticks just under the header, whose height changes with the screen.
  const headerRef = useRef<HTMLElement>(null);
  const [headerH, setHeaderH] = useState(64);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setHeaderH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);



  const [hasCampaign, setHasCampaign] = useState(false);
  const [campaignIds, setCampaignIds] = useState<string[]>([]);
  const [unreadHandouts, setUnreadHandouts] = useState(0);
  const hasBattle = !!useSharedBattleMap(campaignIds);
  const [lorePageId, setLorePageId] = useState<string | null>(null);
  useEffect(() => {
    (supabase as any).from("campaign_members").select("campaign_id").eq("player_user_id", userId).eq("character_id", character.id)
      .then(({ data }: any) => {
        const ids: string[] = Array.from(new Set<string>((data ?? []).map((row: { campaign_id: string }) => row.campaign_id)));
        setCampaignIds(ids);
        setHasCampaign(ids.length > 0);
      });
  }, [userId, character.id]);
  // Rolls made on this sheet go to the character's campaign (see the 🎲 Rolls tab).
  useShareRollsTo(campaignIds[0] ? { campaignId: campaignIds[0], characterId: character.id } : null);
  useEffect(() => {
    const update = (event: Event) => setUnreadHandouts(Number((event as CustomEvent<number>).detail) || 0);
    window.addEventListener("ember:handout-unread", update);
    return () => window.removeEventListener("ember:handout-unread", update);
  }, []);

  const tabs = [
    ...TABS,
    ...(hasMap ? [{ id: "map", label: "Map" }] : []),
    ...(hasBattle ? [{ id: "battle", label: "🧭 Battle Map" }] : []),
    ...(hasCampaign ? [{ id: "party", label: "Party" }] : []),
    ...(hasCombat ? [{ id: "combat", label: "Combat" }] : []),
    ...(hasCampaign ? [{ id: "quests", label: "📜 Quests" }, { id: "hub", label: "🏰 Campaign Hub" }, { id: "schedule", label: "🗓️ Next Session" }, { id: "handouts", label: "📨 Handouts" }, { id: "loot", label: "💰 Party Loot" }, { id: "shops", label: "🛒 Shops" }, { id: "lore", label: "📚 Lore" }, { id: "homebrew", label: "🧪 Homebrew" }, { id: "chronicle", label: "📓 Campaign Journal" }, { id: "chat", label: "💬 Party Chat" }, { id: "rolls", label: "🎲 Rolls" }] : []),
  ];

  const sideGroups = groupTabs<SidebarItem>(
    tabs.map((t) => ({
      ...t,
      icon: SIDEBAR_ICONS[t.id],
      badge: t.id === "handouts" && unreadHandouts > 0
        ? <span className="inline-block h-2 w-2 rounded-full bg-[var(--color-blood)]" aria-label={`${unreadHandouts} unread handouts`} />
        : undefined,
    })),
    SIDEBAR_GROUPS,
  );
  // Pages turn forwards or back by where they sit in the list you see.
  const pageOrder = sideNav ? navOrder(sideGroups) : tabs.map((t) => t.id);

  // Does this character's DM have an active campaign map?
  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      const { data: mems } = await (supabase as any)
        .from("campaign_members").select("campaign_id")
        .eq("player_user_id", userId).eq("character_id", character.id);
      const ids = (mems ?? []).map((m: any) => m.campaign_id);
      const check = async () => {
        if (ids.length === 0) { if (alive) setHasMap(false); return; }
        const { data } = await (supabase as any)
          .from("campaign_maps").select("id").in("campaign_id", ids).eq("is_active", true).limit(1);
        if (alive) setHasMap((data ?? []).length > 0);
      };
      await check();
      channel = supabase.channel(`journal-map-${character.id}-${crypto.randomUUID()}`).on("postgres_changes", { event: "*", schema: "public", table: "campaign_maps" }, check).subscribe();
    })();
    return () => { alive = false; if (channel) supabase.removeChannel(channel); };
  }, [userId, character.id]);

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      const { data: mems } = await (supabase as any).from("campaign_members").select("campaign_id").eq("player_user_id", userId).eq("character_id", character.id);
      const ids = (mems ?? []).map((m: any) => m.campaign_id);
      const check = async () => {
        if (!ids.length) { if (alive) setHasCombat(false); return; }
        const { data } = await (supabase as any).from("combat_sessions").select("id").in("campaign_id", ids).eq("is_active", true).limit(1);
        if (alive) setHasCombat((data ?? []).length > 0);
      };
      await check();
      channel = supabase.channel(`journal-combat-${character.id}-${crypto.randomUUID()}`).on("postgres_changes", { event: "*", schema: "public", table: "combat_sessions" }, check).subscribe();
    })();
    return () => { alive = false; if (channel) supabase.removeChannel(channel); };
  }, [userId, character.id]);

  // Live: DM granting/revoking a level up
  useEffect(() => {
    const ch = supabase.channel(`journal-char-${character.id}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters", filter: `id=eq.${character.id}` }, (p: any) => {
        // Copy every play field the DM can change from the party screen or rewards, so the
        // open sheet (and a level-up from it) starts from the newest numbers. Text fields
        // stay as they are, so a change being typed here isn't overwritten.
        const n = p.new ?? {};
        const keys = ["pending_level_up", "level_up_approved_by_dm", "hp_current", "hp_max", "temp_hp", "status_conditions",
          "concentration_spell", "death_save_successes", "death_save_failures", "hit_dice_used", "experience_points",
          "inspiration", "exhaustion_level", "condition_timers", "features", "class_level", "class_level_2"];
        const patch = Object.fromEntries(keys.filter((k) => k in n).map((k) => [k, n[k]]));
        setCharacter((c) => ({ ...c, ...patch }));
      }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [character.id]);

  useEffect(() => {
    if (tab === "map" && !hasMap) setTab("cover");
    if (tab === "battle" && !hasBattle) setTab("cover");
    if (tab === "combat" && !hasCombat) setTab("cover");
    if (["party", "schedule", "loot", "shops", "homebrew", "hub"].includes(tab) && !hasCampaign) setTab("cover");
  }, [hasMap, hasBattle, hasCombat, hasCampaign, tab]);

  // A battle map pin opens its Lore page.
  useEffect(() => {
    function onLore(e: Event) {
      setLorePageId((e as CustomEvent<string>).detail);
      setTab("lore");
    }
    window.addEventListener("ember:open-lore", onLore as EventListener);
    return () => window.removeEventListener("ember:open-lore", onLore as EventListener);
  }, []);

  // "View on Map" from the Sessions tab
  useEffect(() => {
    function onView(e: Event) {
      const id = (e as CustomEvent<string>).detail;
      setMapSessionId(id);
      setTab("map");
    }
    window.addEventListener("ember:view-on-map", onView as EventListener);
    return () => window.removeEventListener("ember:view-on-map", onView as EventListener);
  }, []);

  const players = characters.filter((c) => c.character_type === "player");

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  function openMenuPage(page: MenuPageId, opts?: { highlightGm?: boolean }) {
    setHighlightGm(!!opts?.highlightGm);
    if (page === menuPage) return;
    setTurnDir("next");
    setMenuPage(page);
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }

  function go(id: string) {
    if (menuPage) {
      // Leaving a menu page turns back to the journal.
      setTurnDir("prev");
      setMenuPage(null);
      setTab(id);
      if (window.scrollY > 0) window.scrollTo({ top: 0 });
      return;
    }
    if (id === tab) return;
    setTurnDir(turnDirection(pageOrder, tab, id));
    setTab(id);
    // Start the new page at its top, like opening a fresh page of the book.
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }

  function openSearchHit(hit: SearchHit) {
    if (hit.target.startsWith("character:")) { onSwitch(hit.target.slice("character:".length)); return; }
    if (!tabs.some((t) => t.id === hit.target)) return;
    go(hit.target);
    if (hit.kind !== "page") revealSearchHit(hit.title);
  }

  function turnRelative(delta: number) {
    const i = pageOrder.indexOf(tab);
    const next = pageOrder[Math.max(0, Math.min(pageOrder.length - 1, i + delta))];
    if (next && next !== tab) go(next);
  }

  // Keyboard arrows in preview mode
  useEffect(() => {
    if (!readOnly || menuPage) return;
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      if (e.key === "ArrowRight") turnRelative(1);
      if (e.key === "ArrowLeft") turnRelative(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const atLimit = players.length >= MAX_PLAYERS;

  function tabContent(id: string) {
    if (id === "cover") return <CoverTab character={character} onChange={async (c) => {
      setCharacter(c);
      await (supabase as any).from("characters").update({
        name: c.name, subtitle: c.subtitle, class_level: c.class_level, class_level_2: c.class_level_2,
        race: c.race, alignment: c.alignment, background: c.background,
        proficiency_bonus: c.proficiency_bonus, passive_perception: c.passive_perception,
        affliction_note: c.affliction_note, image_url: c.image_url,
      }).eq("id", c.id);
    }} readOnly={readOnly} />;
    if (id === "table") return <TableModeTab character={character} onChange={setCharacter} readOnly={readOnly} />;
    if (id === "stats") return <StatsTab key={`${character.class_level}|${character.class_level_2}|${character.hp_max}`} character={character} onChange={setCharacter} readOnly={readOnly} />;
    if (id === "backstory") return <><BackstoryTab character={character} onChange={setCharacter} readOnly={readOnly} /><LegacyCard character={character} onChange={setCharacter} readOnly={readOnly} /></>;
    if (id === "spells") return <SpellsTab characterId={character.id} readOnly={readOnly} />;
    if (id === "story") return <MyStoryTab characterId={character.id} characterName={character.name || "Your character"} campaignIds={campaignIds} readOnly={readOnly} />;
    if (id === "sessions") return <SessionsTab characterId={character.id} readOnly={readOnly} />;
    if (id === "npcs") return <NpcsGearTab characterId={character.id} readOnly={readOnly} />;
    if (id === "companions") return <CompanionsTab characterId={character.id} readOnly={readOnly} />;
    if (id === "crafting") return <CraftingTab characterId={character.id} readOnly={readOnly} />;
    if (id === "notes") return <NotesTab characterId={character.id} readOnly={readOnly} />;
    if (id === "dice") return <DiceTrayTab />;
    if (id === "rules") return <RulesLookup />;
    if (id === "map") return <PlayerMapTab userId={userId} characterId={character.id} readOnly={readOnly} highlightSessionId={mapSessionId} />;
    if (id === "party") return <PlayerPartyTab userId={userId} characterId={character.id} />;
    if (id === "combat") return <PlayerCombatTab userId={userId} characterId={character.id} />;
    if (id === "hub") return campaignIds[0] ? <CampaignHub campaignId={campaignIds[0]} userId={userId} isDm={false} /> : null;
    if (id === "quests") return <PlayerQuestPanel campaignIds={campaignIds} characterId={character.id} readOnly={readOnly} />;
    if (id === "handouts") return <PlayerHandoutPanel campaignIds={campaignIds} userId={userId} />;
    if (id === "battle") return <PlayerBattleMapTab userId={userId} campaignIds={campaignIds} />;
    if (id === "lore") return <PlayerLorePanel campaignIds={campaignIds} openId={lorePageId} />;
    if (id === "schedule") return <PlayerScheduler campaignIds={campaignIds} userId={userId} myName={character.name || "Player"} />;
    if (id === "loot") return <PlayerPartyLoot campaignIds={campaignIds} userId={userId} />;
    if (id === "shops") return <PlayerShopsPanel campaignIds={campaignIds} characterId={character.id} readOnly={readOnly} />;
    if (id === "homebrew") return <PlayerHomebrewPanel campaignIds={campaignIds} characterId={readOnly ? null : character.id} />;
    if (id === "chronicle") return <PlayerJournalPanel campaignIds={campaignIds} userId={userId} />;
    if (id === "chat")
      return (
        <PlayerChatTab
          campaignIds={campaignIds}
          userId={userId}
          renderChat={(cid) => <ChatLobby key={cid} campaignId={cid} userId={userId} isDm={false} />}
        />
      );
    if (id === "rolls") return campaignIds[0] ? <PartyRollsFeed campaignId={campaignIds[0]} userId={userId} isDm={false} /> : null;
    return null;
  }

  const tabIdx = pageOrder.indexOf(tab);

  if (codexOpen) {
    return <Suspense fallback={<TabLoading />}><Codex character={character} onClose={() => setCodexOpen(false)} /></Suspense>;
  }

  if (liveFor && campaignIds.includes(liveFor)) {
    return <Suspense fallback={<TabLoading />}><LiveTable campaignId={liveFor} userId={userId} isDm={false} onClose={() => setLiveFor(null)} /></Suspense>;
  }

  return (
    <div className="min-h-screen relative">
      <Embers />
      <a href="#journal-page" className="j-skip">Skip to page</a>
      <FirstRunTour kind="player" />
      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        label="Search this journal"
        placeholder="Search spells, NPCs, sessions, notes…"
        emptyHint="Search this character's spells, NPCs, gear, sessions, notes and campaign pages, or type another character's name."
        load={() => loadJournalSearch({ character, characters, tabs, campaignIds })}
        onPick={openSearchHit}
      />
      {hasCampaign && <PlayerHandoutWatcher campaignIds={campaignIds} userId={userId} />}
      {hasCampaign && <RollToastWatcher campaignIds={campaignIds.slice(0, 1)} userId={userId} paused={tab === "rolls"} />}
      {campaignIds[0] && <PartyAlertWatcher campaignId={campaignIds[0]} userId={userId} isDm={false} />}
      {hasCampaign && <ChatToastWatcher campaignIds={campaignIds} userId={userId} paused={tab === "chat"} />}
      {hasMap && <PartyMiniMapDock campaignIds={campaignIds} hidden={tab === "map" || tab === "battle"} onOpenMap={() => go("map")} />}
      <header ref={headerRef} className="sticky top-0 z-30 backdrop-blur bg-[rgba(16,11,3,0.85)] border-b border-[rgba(255,106,0,0.2)]">
        <div className="max-w-6xl mx-auto px-3 md:px-4 py-3 flex items-center gap-2 md:gap-3">
          <div className="j-h text-lg md:text-xl shrink-0 j-glow-text hidden sm:block">Ember Chronicle</div>

          <div className="relative min-w-0" ref={menuRef}>
            <button
              className="j-btn j-btn-ghost flex items-center gap-2 !rounded-full max-w-full min-w-0 !px-3 md:!px-[18px]"
              onClick={() => setMenuOpen((o) => !o)}
              title="Switch character"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Switch character, current: ${character.name || "Unnamed"}`}
            >
              <span className="j-glow-text truncate min-w-0 max-w-[120px] md:max-w-[200px]">{character.name || "Unnamed"}</span>
              <ChevronDownIcon aria-hidden="true" className="j-ico opacity-70" />
            </button>
            {menuOpen && (
              <div className="absolute left-0 top-full mt-2 w-72 max-h-[70vh] overflow-y-auto j-page p-2 z-40 shadow-xl">
                {characters.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => { setMenuOpen(false); if (c.id !== character.id) onSwitch(c.id); }}
                    className={`w-full text-left px-3 py-2 rounded-xl hover:bg-[rgba(255,106,0,0.1)] transition ${c.id === character.id ? "bg-[rgba(255,106,0,0.15)] border border-[rgba(255,106,0,0.35)]" : ""}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] w-8 shrink-0">
                        {c.character_type === "npc" ? "NPC" : "PC"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="j-glow-text truncate">{c.name || "Unnamed"}</div>
                        <div className="text-xs text-[var(--color-muted)] truncate">{c.class_level || c.subtitle || "—"}</div>
                      </div>
                    </div>
                  </button>
                ))}
                <div className="border-t border-[rgba(255,106,0,0.2)] my-2" />
                <button
                  onClick={() => { setMenuOpen(false); onCreateNew(); }}
                  disabled={atLimit}
                  title={atLimit ? "Player character limit reached" : ""}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[rgba(255,106,0,0.1)] disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  New Character
                </button>
                <button
                  onClick={() => { setMenuOpen(false); onBackToSelect(); }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[rgba(255,106,0,0.1)] transition"
                >
                  All Characters
                </button>
              </div>
            )}
          </div>

          <div className="flex-1" />
          {character.pending_level_up && (
            <button className="j-btn lvl-glow shrink-0 !py-1 text-xs" onClick={() => go("cover")} title="Open the Cover tab and click Level Up!">
              <ArrowUpIcon aria-hidden="true" className="j-ico" /> Level Up Available!
            </button>
          )}
          <button
            className="j-btn j-btn-ghost shrink-0 !px-3"
            onClick={() => setSearchOpen(true)}
            aria-label="Search this journal (Ctrl+K)"
            title="Search spells, NPCs, sessions, notes and more (Ctrl+K)"
          ><SearchIcon aria-hidden="true" className="j-ico" /><span className="hidden md:inline ml-1">Search</span></button>
          <button className="j-btn shrink-0 !px-3 md:!px-[18px]" onClick={() => setCodexOpen(true)} aria-label="Codex" title="Open the Codex">
            <span aria-hidden="true" className="md:hidden"><BookOpenIcon aria-hidden="true" className="j-ico" /></span><span className="hidden md:inline">Codex</span>
          </button>
          {/* The Player/DM switch sits right before the menu button, as on the DM side. */}
          <SideSwitch current="player" compact badge={dmBadge} />
          <button
            ref={burgerRef}
            className="j-burger shrink-0"
            aria-label={settingsOpen ? "Close menu" : "Open menu"}
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            aria-controls="journal-menu-drawer"
            onClick={() => setSettingsOpen((o) => !o)}
          >
            <span /><span /><span />
          </button>
        </div>
        {settingsOpen && (
          <JournalMenu
            userId={userId}
            characters={characters}
            activeCharacterId={character.id}
            currentPage={menuPage}
            isDm={isDm}
            dmBadge={dmBadge}
            onOpenPage={openMenuPage}
            onClose={() => { setSettingsOpen(false); burgerRef.current?.focus(); }}
            onSignOut={onSignOut}
          />
        )}
        <div
          ref={tabRowRef}
          className={`max-w-6xl mx-auto px-3 md:px-4 flex gap-1 overflow-x-auto scrollbar-thin ${sideNav ? "md:hidden" : ""}`}
          role="tablist"
          aria-label="Journal pages"
          onKeyDown={onTabListKeyDown}
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              id={`journal-tab-${t.id}`}
              role="tab"
              aria-selected={!menuPage && tab === t.id}
              aria-controls="journal-page"
              tabIndex={tab === t.id ? 0 : -1}
              className={`j-tab ${!menuPage && tab === t.id ? "active" : ""}`}
              onClick={() => go(t.id)}
            >
              <GlyphLabel text={t.label} />{t.id === "handouts" && unreadHandouts > 0 && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-[var(--color-blood)]" aria-label={`${unreadHandouts} unread handouts`} />}
            </button>
          ))}
        </div>
      </header>

      <div className={sideNav ? "md:flex md:items-start" : ""}>
      {sideNav && (
        <PageSidebar
          label="Journal pages"
          groups={sideGroups}
          active={menuPage ? null : tab}
          onSelect={go}
          top={headerH}
        />
      )}
      <main className={`max-w-6xl mx-auto p-3 md:p-8 ${sideNav ? "md:flex-1 md:min-w-0 md:p-6 lg:p-8" : ""}`}>
        <div className="relative">
          {hasCampaign && !readOnly && <div className="mb-3"><PlayerLiveBanner campaignIds={campaignIds} onJoin={setLiveFor} /></div>}
          {hasCombat && !readOnly && (menuPage || tab !== "combat") && <PlayerTurnBanner userId={userId} characterId={character.id} onOpen={() => go("combat")} />}
          <PageTurn pageKey={menuPage ? `menu:${menuPage}` : tab} direction={turnDir}>
            <div
              id="journal-page"
              role={menuPage ? "region" : "tabpanel"}
              tabIndex={-1}
              aria-labelledby={menuPage ? undefined : `journal-tab-${tab}`}
              aria-label={menuPage ? "Menu page" : undefined}
              className="j-page relative p-4 pl-7 sm:p-6 sm:pl-12 md:p-10 md:pl-16 focus:outline-none"
            >
              <div className="j-spine" />
              <Suspense fallback={<TabLoading />}>
              {menuPage ? (
                <MenuPage
                  page={menuPage}
                  userId={userId}
                  characters={characters}
                  activeCharacterId={character.id}
                  readOnly={readOnly}
                  onToggleReadOnly={() => setReadOnly((r) => !r)}
                  highlightGm={highlightGm}
                  onBack={() => go(tab)}
                />
              ) : (
                <>
                  {character.character_type === "player" && !readOnly && SHEET_TABS.has(tab) && (
                    <>
                      <SheetReviewBanner characterId={character.id} refreshKey={tab} />
                      <SheetChecklist character={character} refreshKey={tab} onGo={(t) => go(t)} />
                    </>
                  )}
                  {tabContent(tab)}
                </>
              )}
              </Suspense>
            </div>
          </PageTurn>

          {/* Preview-mode navigation arrows */}
          {readOnly && !menuPage && (
            <>
              <button
                aria-label="Previous page"
                disabled={tabIdx === 0}
                onClick={() => turnRelative(-1)}
                className="j-page-arrow j-page-arrow-l"
              >‹</button>
              <button
                aria-label="Next page"
                disabled={tabIdx === pageOrder.length - 1}
                onClick={() => turnRelative(1)}
                className="j-page-arrow j-page-arrow-r"
              >›</button>
            </>
          )}
        </div>
        <p className="text-center text-[var(--color-muted)] italic text-xs mt-4">
          {readOnly && !menuPage ? "Reading mode — use arrows or ← → to turn pages." : "All inscriptions are bound to fire as you write."}
        </p>
      </main>
      </div>
    </div>
  );
}
