import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BattleBoard, type BoardPing, type BoardTool } from "./BattleBoard";
import { usePartyPortraits } from "./usePartyPortraits";
import {
  clearMoves,
  cutHandout,
  deleteSnapshot,
  listMoves,
  listSnapshots,
  restoreSnapshot,
  saveSnapshot,
  type BattleSnapshot,
  type CutMode,
  activeCombat,
  addFeature,
  createBuiltMap,
  deleteFeature,
  getTiles,
  listFeatures,
  pingMap,
  savePictureFromTiles,
  saveTiles,
  toggleDoor,
  updateFeature,
  type BattleFeature,
  type BattlePing,
  type DoorState,
  type Lighting,
  type Weather,
  addDmMark,
  addPin,
  addToken,
  clearMarks,
  createBattleMap,
  deleteBattleMap,
  deletePin,
  deleteToken,
  getBattleMap,
  listBattleMaps,
  listDmLayers,
  lorePages,
  mapFog,
  moveToken,
  partyMembers,
  pictureUrl,
  removeMark,
  saveFog,
  shareBattleMap,
  updateBattleMap,
  updatePin,
  updateToken,
  type BattleMap,
  type BattleMark,
  type BattlePin,
  type BattleToken,
  type CombatantLite,
  type PartyMember,
  type TokenKind,
} from "@/lib/battleApi";
import {
  activeCombatantId,
  clamp,
  countOpen,
  fitGrid,
  fogBrush,
  fogRect,
  fogToHex,
  newFog,
  snapToken,
  toStoredPoints,
  TOKEN_COLORS,
  type Pt,
} from "@/lib/battleMap";
import { fillTilesRect, MAX_BUILD_SIDE, paintTiles, TILE_TYPES, tileById } from "@/lib/battleTiles";
import { blockingSegments, openCells, sightCells } from "@/lib/battleSight";
import {
  CONDITIONS,
  describeRoute,
  formatDays,
  formatDistance,
  positionsAt,
  replayLabel,
  routeLength,
  toggleCondition,
  travelDays,
  type Move,
} from "@/lib/battleStory";
import { ReplayRolls } from "./ReplayRolls";

type Props = { campaignId: string; userId?: string };

const TOOLS: {
  id: BoardTool;
  icon: string;
  label: string;
  group: "play" | "fog" | "place" | "world" | "draw" | "build" | "story";
}[] = [
  { id: "move", icon: "✋", label: "Move and pan", group: "play" },
  { id: "measure", icon: "📏", label: "Measure", group: "play" },
  { id: "ping", icon: "❗", label: "Ping a spot", group: "play" },
  { id: "reveal", icon: "🔦", label: "Reveal (brush)", group: "fog" },
  { id: "hide", icon: "🌑", label: "Hide (brush)", group: "fog" },
  { id: "revealBox", icon: "⬚", label: "Reveal an area", group: "fog" },
  { id: "hideBox", icon: "⬛", label: "Hide an area", group: "fog" },
  { id: "token", icon: "🧍", label: "Place a token", group: "place" },
  { id: "pin", icon: "📍", label: "Place a pin", group: "place" },
  { id: "door", icon: "🚪", label: "Add a door", group: "world" },
  { id: "secretDoor", icon: "🕳️", label: "Add a secret door", group: "world" },
  { id: "trap", icon: "⚠️", label: "Add a trap", group: "world" },
  { id: "link", icon: "🪜", label: "Add stairs or a way to another map", group: "world" },
  { id: "wall", icon: "▬", label: "Draw a wall that blocks sight", group: "world" },
  { id: "free", icon: "✏️", label: "Draw", group: "draw" },
  { id: "line", icon: "╱", label: "Line", group: "draw" },
  { id: "circle", icon: "◯", label: "Circle area", group: "draw" },
  { id: "cone", icon: "◺", label: "Cone area", group: "draw" },
  { id: "square", icon: "◻", label: "Square area", group: "draw" },
  { id: "ray", icon: "━", label: "Line area", group: "draw" },
  { id: "build", icon: "🧱", label: "Paint squares", group: "build" },
  { id: "buildBox", icon: "▦", label: "Fill a box of squares", group: "build" },
  { id: "route", icon: "🧭", label: "Plan a route", group: "story" },
  { id: "cut", icon: "✂️", label: "Cut out a handout", group: "story" },
];

const LIGHTING_LABEL: Record<Lighting, string> = {
  day: "☀️ Daylight",
  dim: "🌗 Dim light",
  dark: "🌑 Darkness",
};

const WEATHER_LABEL: Record<Weather, string> = {
  none: "Clear",
  rain: "🌧️ Rain",
  storm: "⛈️ Storm",
  snow: "❄️ Snow",
  fog: "🌫️ Fog",
  ash: "🌋 Falling ash",
  leaves: "🍂 Falling leaves",
};

const FEATURE_LABEL: Record<BattleFeature["kind"], string> = {
  door: "Door",
  secret_door: "Secret door",
  trap: "Trap",
  link: "Stairs / way out",
  wall: "Wall",
};

const PING_DM = "#ffd27a";

const KIND_LABEL: Record<TokenKind, string> = {
  pc: "Player",
  npc: "NPC",
  monster: "Monster",
  object: "Object",
};

export function DmBattleMapPanel({ campaignId }: Props) {
  const portraits = usePartyPortraits(campaignId, true);
  const [maps, setMaps] = useState<BattleMap[]>([]);
  const [mapId, setMapId] = useState<string | null>(null);
  const [map, setMap] = useState<BattleMap | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fog, setFog] = useState<Uint8Array | null>(null);
  const [tokens, setTokens] = useState<BattleToken[]>([]);
  const [pins, setPins] = useState<BattlePin[]>([]);
  const [marks, setMarks] = useState<BattleMark[]>([]);
  const [tool, setTool] = useState<BoardTool>("move");
  const [brush, setBrush] = useState(1.5);
  const [drawColor, setDrawColor] = useState("#ff6a00");
  const [drawSecret, setDrawSecret] = useState(false);
  const [selTokenId, setSelTokenId] = useState<string | null>(null);
  const [selPinId, setSelPinId] = useState<string | null>(null);
  const [selMarkId, setSelMarkId] = useState<string | null>(null);
  const [combat, setCombat] = useState<{ turnIndex: number; combatants: CombatantLite[] } | null>(
    null,
  );
  const [party, setParty] = useState<PartyMember[]>([]);
  const [lore, setLore] = useState<{ id: string; title: string; is_visible_to_players: boolean }[]>(
    [],
  );
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newName, setNewName] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const [side, setSide] = useState<
    "board" | "tokens" | "pins" | "world" | "sight" | "moments" | "build" | "grid"
  >("board");
  // Round 3
  const [showSight, setShowSight] = useState(false);
  const [route, setRoute] = useState<Pt[]>([]);
  const [routeSecret, setRouteSecret] = useState(true);
  const [moves, setMoves] = useState<Move[]>([]);
  const [replayStep, setReplayStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [snaps, setSnaps] = useState<BattleSnapshot[]>([]);
  const [snapName, setSnapName] = useState("");
  const [cut, setCut] = useState<{ a: Pt; b: Pt } | null>(null);
  const [cutForm, setCutForm] = useState<{ title: string; mode: CutMode; show: boolean }>({
    title: "",
    mode: "players",
    show: false,
  });
  const [features, setFeatures] = useState<BattleFeature[]>([]);
  const [selFeatureId, setSelFeatureId] = useState<string | null>(null);
  const [pings, setPings] = useState<BoardPing[]>([]);
  const [tiles, setTiles] = useState<Uint8Array | null>(null);
  const [tilesVersion, setTilesVersion] = useState(0);
  const [tilesDirty, setTilesDirty] = useState(false);
  const [buildType, setBuildType] = useState(2);
  const [showBuild, setShowBuild] = useState(false);
  const [build, setBuild] = useState({ name: "", cols: 20, rows: 15, fill: 1 });
  const tilesRef = useRef<Uint8Array | null>(null);
  tilesRef.current = tiles;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<BattleMap | null>(null);
  mapRef.current = map;
  const fogRefCur = useRef<Uint8Array | null>(null);
  fogRefCur.current = fog;

  const say = (text: string, bad = false) => {
    setMsg({ text, bad });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 4200);
  };

  // ------------------------------------------------------------ loading

  const loadMaps = useCallback(
    async (pick?: string | null) => {
      const list = await listBattleMaps(campaignId);
      setMaps(list);
      setMapId((cur) => {
        const want = pick ?? cur;
        if (want && list.some((m) => m.id === want)) return want;
        return list.find((m) => m.shared)?.id ?? list[0]?.id ?? null;
      });
    },
    [campaignId],
  );

  useEffect(() => {
    void loadMaps();
  }, [loadMaps]);

  useEffect(() => {
    void partyMembers(campaignId).then(setParty);
    void lorePages(campaignId).then(setLore);
  }, [campaignId]);

  const loadLayers = useCallback(async (id: string) => {
    const [l, f] = await Promise.all([listDmLayers(id), listFeatures(id)]);
    if (mapRef.current?.id !== id) return;
    setTokens(l.tokens);
    setPins(l.pins);
    setMarks(l.marks);
    setFeatures(f);
  }, []);

  useEffect(() => {
    let alive = true;
    setMap(null);
    setFog(null);
    setImageUrl(null);
    setTokens([]);
    setPins([]);
    setMarks([]);
    setSelTokenId(null);
    setSelPinId(null);
    setSelMarkId(null);
    setFeatures([]);
    setSelFeatureId(null);
    setPings([]);
    setTiles(null);
    setTilesDirty(false);
    setRoute([]);
    setMoves([]);
    setReplayStep(null);
    setPlaying(false);
    setSnaps([]);
    setCut(null);
    imgRef.current = null;
    if (!mapId) return;
    void (async () => {
      const m = await getBattleMap(mapId);
      if (!alive || !m) return;
      setMap(m);
      mapRef.current = m;
      setFog(mapFog(m));
      setImageUrl(await pictureUrl(m.image_path));
      await loadLayers(m.id);
      const t = await getTiles(m);
      if (alive && mapRef.current?.id === m.id) setTiles(t);
    })();
    return () => {
      alive = false;
    };
  }, [mapId, loadLayers]);

  const loadCombat = useCallback(async () => {
    const c = await activeCombat(campaignId);
    setCombat(c ? { turnIndex: c.turnIndex, combatants: c.combatants } : null);
  }, [campaignId]);
  useEffect(() => {
    void loadCombat();
  }, [loadCombat]);

  // Live: players moving their tokens and drawing, and the combat turn.
  useEffect(() => {
    if (!mapId) return;
    let t: number | undefined;
    const later = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => void loadLayers(mapId), 250);
    };
    let c: number | undefined;
    const combatLater = () => {
      window.clearTimeout(c);
      c = window.setTimeout(() => void loadCombat(), 300);
    };
    const ch = supabase
      .channel(`battle-dm-${mapId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "battle_tokens", filter: `map_id=eq.${mapId}` },
        later,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "battle_pins", filter: `map_id=eq.${mapId}` },
        later,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "battle_marks", filter: `map_id=eq.${mapId}` },
        later,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "battle_features", filter: `map_id=eq.${mapId}` },
        later,
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "battle_pings", filter: `map_id=eq.${mapId}` },
        (payload: { new: BattlePing }) => showPing(payload.new),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "combat_sessions",
          filter: `campaign_id=eq.${campaignId}`,
        },
        combatLater,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "combat_combatants",
          filter: `campaign_id=eq.${campaignId}`,
        },
        combatLater,
      )
      .subscribe();
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(c);
      void supabase.removeChannel(ch);
    };
  }, [mapId, campaignId, loadLayers, loadCombat]);

  const pingTimers = useRef<number[]>([]);
  useEffect(() => () => pingTimers.current.forEach((t) => window.clearTimeout(t)), []);
  function showPing(p: BoardPing) {
    if (!p?.id) return;
    setPings((ps) => (ps.some((x) => x.id === p.id) ? ps : [...ps.slice(-9), p]));
    pingTimers.current.push(
      window.setTimeout(() => setPings((ps) => ps.filter((x) => x.id !== p.id)), 3000),
    );
  }

  const activeId = useMemo(
    () => (combat ? activeCombatantId(combat.combatants, combat.turnIndex) : null),
    [combat],
  );

  // ------------------------------------------------------------ fog saving (one save at a time, last one wins)

  const saveState = useRef({ running: false, again: false });
  const saveTimer = useRef<number | undefined>(undefined);

  const flushFog = useCallback(async () => {
    const s = saveState.current;
    if (s.running) {
      s.again = true;
      return;
    }
    const m = mapRef.current;
    const f = fogRefCur.current;
    if (!m || !f) return;
    s.running = true;
    setSaving(true);
    const res = await saveFog(m, new Uint8Array(f), imgRef.current ?? undefined);
    s.running = false;
    if (res.error) say(res.error, true);
    else if (res.map && mapRef.current?.id === res.map.id) {
      setMap((cur) =>
        cur
          ? {
              ...cur,
              player_image_path: res.map!.player_image_path,
              rev: res.map!.rev,
              fog: res.map!.fog,
            }
          : cur,
      );
    }
    if (s.again) {
      s.again = false;
      void flushFog();
    } else setSaving(false);
  }, []);

  const queueFogSave = useCallback(
    (delay = 700) => {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void flushFog(), delay);
    },
    [flushFog],
  );

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const paint = (p: Pt, open: boolean) => {
    const m = mapRef.current;
    const f = fogRefCur.current;
    if (!m || !f) return;
    const next = new Uint8Array(f);
    if (fogBrush(next, m.cols, m.rows, p, brush, open)) setFog(next);
  };

  const box = (a: Pt, b: Pt, open: boolean) => {
    if (!map || !fog) return;
    setFog(fogRect(fog, map.cols, map.rows, a, b, open));
    queueFogSave(200);
  };

  const fogAll = (open: boolean) => {
    if (!map) return;
    setFog(newFog(map.cols, map.rows, open));
    queueFogSave(100);
    say(open ? "Everything is showing to players." : "Everything is hidden from players.");
  };

  // ------------------------------------------------------------ map actions

  async function onUpload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const res = await createBattleMap(campaignId, file, newName);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (res.error || !res.map) {
      say(res.error ?? "Upload failed.", true);
      return;
    }
    setNewName("");
    setShowUpload(false);
    await loadMaps(res.map.id);
    setSide("grid");
    say("Map added. Check the grid lines up, then reveal what players should see.");
  }

  async function patchMap(patch: Partial<BattleMap>, ok?: string) {
    if (!map) return;
    const before = map;
    setMap({ ...map, ...patch });
    const err = await updateBattleMap(map.id, patch);
    if (err) {
      setMap(before);
      say(err, true);
      return false;
    }
    if (ok) say(ok);
    return true;
  }

  async function toggleShare() {
    if (!map) return;
    const on = !map.shared;
    if (on && map.fog_enabled && fog && countOpen(fog, map.cols, map.rows) === 0) {
      say(
        "Heads up: everything is still hidden, so players will see a dark map until you reveal some of it.",
      );
    }
    if (on && !map.player_image_path && map.image_path) await flushFog();
    const err = await shareBattleMap(map.id, on);
    if (err) {
      say(err, true);
      return;
    }
    await loadMaps(map.id);
    setMap((m) => (m ? { ...m, shared: on } : m));
    say(on ? "Players can now see this map." : "This map is hidden from players.");
  }

  async function toggleFog() {
    if (!map) return;
    const okay = await patchMap(
      { fog_enabled: !map.fog_enabled },
      !map.fog_enabled ? "Fog of war is on." : "Fog of war is off. Players see the whole map.",
    );
    if (okay) queueFogSave(50);
  }

  async function removeMap() {
    if (!map) return;
    if (
      !window.confirm(
        `Delete "${map.name}" with its tokens, pins and drawings? This can't be undone.`,
      )
    )
      return;
    await deleteBattleMap(map);
    setMapId(null);
    await loadMaps(null);
    say("Map deleted.");
  }

  // Grid setup
  const [grid, setGrid] = useState({ cell: 0, ox: 0, oy: 0, feet: 5 });
  useEffect(() => {
    if (map)
      setGrid({ cell: map.cell_px, ox: map.offset_x, oy: map.offset_y, feet: map.feet_per_cell });
  }, [map?.id, map?.cell_px, map?.offset_x, map?.offset_y, map?.feet_per_cell]); // eslint-disable-line react-hooks/exhaustive-deps

  const gridPreview = useMemo(() => {
    if (!map) return null;
    const cell = clamp(Math.round(grid.cell) || 8, 8, 2000);
    const ox = clamp(Math.round(grid.ox) || 0, 0, cell - 1);
    const oy = clamp(Math.round(grid.oy) || 0, 0, cell - 1);
    const { cols, rows } = fitGrid({
      widthPx: map.width_px,
      heightPx: map.height_px,
      cellPx: cell,
      offsetX: ox,
      offsetY: oy,
    });
    return { cell, ox, oy, cols, rows, feet: clamp(Math.round(grid.feet) || 5, 1, 1000) };
  }, [map, grid]);

  async function applyGrid() {
    if (!map || !gridPreview) return;
    const g = gridPreview;
    const sizeChanged = g.cols !== map.cols || g.rows !== map.rows;
    if (
      sizeChanged &&
      !window.confirm("The number of squares changes, so the fog resets to fully hidden. Go on?")
    )
      return;
    const nextFog = sizeChanged
      ? newFog(g.cols, g.rows, false)
      : (fog ?? newFog(g.cols, g.rows, false));
    const ok = await patchMap(
      {
        cell_px: g.cell,
        offset_x: g.ox,
        offset_y: g.oy,
        cols: g.cols,
        rows: g.rows,
        feet_per_cell: g.feet,
        ...(sizeChanged ? { fog: fogToHex(nextFog) } : {}),
      },
      `Grid saved: ${g.cols} × ${g.rows} squares.`,
    );
    if (!ok) return;
    setFog(nextFog);
    if (sizeChanged) {
      // Keep everything on the smaller board.
      await Promise.all([
        ...tokens
          .filter((t) => t.x > g.cols || t.y > g.rows)
          .map((t) =>
            moveToken(t.id, { x: Math.min(t.x, g.cols - 0.5), y: Math.min(t.y, g.rows - 0.5) }),
          ),
        ...pins
          .filter((p) => p.x > g.cols || p.y > g.rows)
          .map((p) =>
            updatePin(p.id, { x: Math.min(p.x, g.cols - 0.5), y: Math.min(p.y, g.rows - 0.5) }),
          ),
      ]);
      void loadLayers(map.id);
    }
    queueFogSave(50);
  }

  // ------------------------------------------------------------ tokens

  const selToken = tokens.find((t) => t.id === selTokenId) ?? null;
  const selPin = pins.find((p) => p.id === selPinId) ?? null;
  const selMark = marks.find((m) => m.id === selMarkId) ?? null;

  function freeSpot(size = 1): Pt {
    if (!map) return { x: 0.5, y: 0.5 };
    const taken = new Set(tokens.map((t) => `${Math.floor(t.x)},${Math.floor(t.y)}`));
    // Start near the middle of what players can see, else the middle of the map.
    for (let r = 0; r < Math.max(map.cols, map.rows); r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = Math.floor(map.cols / 2) + dx;
          const cy = Math.floor(map.rows / 2) + dy;
          if (cx < 0 || cy < 0 || cx >= map.cols || cy >= map.rows) continue;
          if (!taken.has(`${cx},${cy}`))
            return snapToken({ x: cx + 0.5, y: cy + 0.5 }, size, map.cols, map.rows);
        }
      }
    }
    return { x: 0.5, y: 0.5 };
  }

  async function placeToken(p: Pt, extra: Partial<BattleToken> = {}) {
    if (!map) return;
    const size = extra.size ?? 1;
    const at = snapToken(p, size, map.cols, map.rows);
    const n = tokens.filter((t) => t.kind === (extra.kind ?? "monster")).length + 1;
    const { token, error } = await addToken(map, {
      name: extra.name ?? `Monster ${n}`,
      kind: extra.kind ?? "monster",
      color: extra.color ?? TOKEN_COLORS[tokens.length % TOKEN_COLORS.length],
      size,
      ...extra,
      x: at.x,
      y: at.y,
    });
    if (error || !token) {
      say(error ?? "Couldn't add the token.", true);
      return null;
    }
    setTokens((ts) => [...ts, token]);
    return token;
  }

  async function addParty() {
    if (!map) return;
    const have = new Set(tokens.map((t) => t.owner_user_id).filter(Boolean));
    const todo = party.filter((p) => !have.has(p.user_id));
    if (!todo.length) {
      say(
        party.length
          ? "The whole party is already on the map."
          : "No players have joined this campaign yet.",
      );
      return;
    }
    setBusy(true);
    for (const [i, p] of todo.entries()) {
      await placeToken(freeSpot(), {
        name: p.name,
        kind: "pc",
        owner_user_id: p.user_id,
        character_id: p.character_id,
        color: TOKEN_COLORS[(i + 1) % TOKEN_COLORS.length],
      });
    }
    setBusy(false);
    say(`Added ${todo.length} player token${todo.length === 1 ? "" : "s"}.`);
  }

  async function addFromCombat() {
    if (!map) return;
    const c = combat ?? (await activeCombat(campaignId));
    if (!c?.combatants.length) {
      say("There's no fight running in the combat tracker.");
      return;
    }
    setBusy(true);
    let added = 0;
    let linked = 0;
    for (const cb of c.combatants) {
      if (tokens.some((t) => t.combatant_id === cb.id)) continue;
      // Link a player's existing token instead of adding a second one.
      const own = cb.player_user_id
        ? tokens.find((t) => t.owner_user_id === cb.player_user_id && !t.combatant_id)
        : null;
      if (own) {
        await updateToken(own.id, { combatant_id: cb.id });
        linked++;
        continue;
      }
      const kind: TokenKind =
        cb.combatant_type === "player" ? "pc" : cb.combatant_type === "npc" ? "npc" : "monster";
      const t = await placeToken(freeSpot(), {
        name: cb.name,
        kind,
        combatant_id: cb.id,
        character_id: cb.character_id,
        owner_user_id: cb.player_user_id,
        color: /^#[0-9a-f]{6}$/i.test(cb.color ?? "") ? cb.color : undefined,
        hidden: kind === "monster",
      });
      if (t) added++;
    }
    setBusy(false);
    await loadLayers(map.id);
    say(
      added || linked
        ? `Added ${added} and linked ${linked} from the fight.${added && c.combatants.some((x) => x.combatant_type !== "player") ? " New monsters start hidden from players." : ""}`
        : "Everyone in the fight already has a token.",
    );
  }

  async function onTokenMove(t: BattleToken, p: Pt) {
    if (!map) return;
    const at = snapToken(p, t.size, map.cols, map.rows);
    setTokens((ts) => ts.map((x) => (x.id === t.id ? { ...x, ...at } : x)));
    const err = await moveToken(t.id, at);
    if (err) {
      say(err, true);
      void loadLayers(map.id);
    }
  }

  async function saveToken(patch: Partial<BattleToken>) {
    if (!selToken) return;
    setTokens((ts) => ts.map((x) => (x.id === selToken.id ? { ...x, ...patch } : x)));
    const err = await updateToken(selToken.id, patch);
    if (err) {
      say(err, true);
      if (map) void loadLayers(map.id);
    }
  }

  // ------------------------------------------------------------ pins and drawings

  async function placePin(p: Pt) {
    if (!map) return;
    const { pin, error } = await addPin(map, {
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      title: "New pin",
      icon: "📍",
      dm_only: true,
    });
    if (error || !pin) {
      say(error ?? "Couldn't add the pin.", true);
      return;
    }
    setPins((ps) => [...ps, pin]);
    setSelPinId(pin.id);
    setTool("move");
    say('Pin added. It\'s only visible to you until you untick "Only me".');
  }

  async function savePin(patch: Partial<BattlePin>) {
    if (!selPin) return;
    setPins((ps) => ps.map((x) => (x.id === selPin.id ? { ...x, ...patch } : x)));
    const err = await updatePin(selPin.id, patch);
    if (err) {
      say(err, true);
      if (map) void loadLayers(map.id);
    }
  }

  async function onDraw(kind: BattleMark["kind"], pts: Pt[]) {
    if (!map) return;
    const points = toStoredPoints(pts, map.cols, map.rows);
    if (points.length < 2 && kind !== "free") return;
    const { mark, error } = await addDmMark(map, {
      kind,
      points,
      color: drawColor,
      width: kind === "free" || kind === "line" ? 0.12 : 0.05,
      label: "",
      dm_only: drawSecret,
    });
    if (error || !mark) {
      say(error ?? "Couldn't save the drawing.", true);
      return;
    }
    setMarks((ms) => [...ms, mark]);
  }

  // ------------------------------------------------------------ round 2: doors, traps, stairs, pings

  const selFeature = features.find((f) => f.id === selFeatureId) ?? null;

  async function onPlace(p: Pt) {
    if (!map) return;
    if (tool === "pin") return placePin(p);
    if (tool === "token") return placeToken(p);
    if (tool === "route") {
      setRoute((r) =>
        r.length >= 60 ? r : [...r, { x: clamp(p.x, 0, map.cols), y: clamp(p.y, 0, map.rows) }],
      );
      return;
    }
    if (tool === "ping") {
      showPing({ id: `local-${Date.now()}`, x: p.x, y: p.y, color: PING_DM });
      const err = await pingMap(map.id, p, PING_DM);
      if (err) say(err, true);
      return;
    }
    if (tool === "trap" || tool === "link") {
      const at = {
        x: Math.floor(clamp(p.x, 0, map.cols - 0.01)) + 0.5,
        y: Math.floor(clamp(p.y, 0, map.rows - 0.01)) + 0.5,
      };
      const { feature, error } = await addFeature(map, {
        kind: tool,
        ...at,
        label: tool === "link" ? "Stairs" : "",
        revealed: false,
      });
      if (error || !feature) {
        say(error ?? "Couldn't add that.", true);
        return;
      }
      setFeatures((fs) => [...fs, feature]);
      setSelFeatureId(feature.id);
      setSide("world");
      setTool("move");
      say(
        tool === "trap"
          ? 'Trap added. Players can\'t see it until you tick "Players can see it".'
          : "Stairs added. Pick which map they lead to.",
      );
    }
  }

  async function placeDoor(a: Pt, b: Pt, secret: boolean) {
    if (!map) return;
    const { feature, error } = await addFeature(map, {
      kind: secret ? "secret_door" : "door",
      x: a.x,
      y: a.y,
      x2: b.x,
      y2: b.y,
      state: "closed",
      revealed: false,
    });
    if (error || !feature) {
      say(error ?? "Couldn't add the door.", true);
      return;
    }
    setFeatures((fs) => [...fs, feature]);
    say(secret ? "Secret door added. Players can't see it until it's found." : "Door added.");
  }

  async function placeWall(a: Pt, b: Pt) {
    if (!map) return;
    const { feature, error } = await addFeature(map, {
      kind: "wall",
      x: a.x,
      y: a.y,
      x2: b.x,
      y2: b.y,
      state: "closed",
      revealed: false,
    });
    if (error || !feature) {
      say(error ?? "Couldn't add the wall.", true);
      return;
    }
    setFeatures((fs) => [...fs, feature]);
  }

  async function saveFeature(id: string, patch: Partial<BattleFeature>) {
    setFeatures((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
    const err = await updateFeature(id, patch);
    if (err) {
      say(err, true);
      if (map) void loadLayers(map.id);
    }
  }

  async function flipDoor(f: BattleFeature) {
    const res = await toggleDoor(f.id);
    if (res.error) {
      say(res.error, true);
      return;
    }
    setFeatures((fs) => fs.map((x) => (x.id === f.id ? { ...x, state: res.state! } : x)));
  }

  async function goToMap(id: string, show: boolean) {
    if (show) {
      const err = await shareBattleMap(id, true);
      if (err) {
        say(err, true);
        return;
      }
    }
    await loadMaps(id);
    setMapId(id);
    setSide("board");
    if (show) say("Players now see this map.");
  }

  // ------------------------------------------------------------ round 2: maps built square by square

  async function onBuild() {
    setBusy(true);
    const res = await createBuiltMap(campaignId, build.name, build.cols, build.rows, build.fill);
    setBusy(false);
    if (res.error && !res.map) {
      say(res.error, true);
      return;
    }
    setShowBuild(false);
    setShowUpload(false);
    await loadMaps(res.map!.id);
    setSide("build");
    setTool("build");
    say("Map made. Pick a kind of ground and paint the squares, then press Save picture.");
  }

  const paintTile = (p: Pt) => {
    const m = mapRef.current;
    const t = tilesRef.current;
    if (!m || !t) return;
    if (paintTiles(t, m.cols, m.rows, p, Math.max(0.5, brush - 0.5), buildType)) {
      setTilesVersion((v) => v + 1);
      setTilesDirty(true);
    }
  };

  const boxTile = (a: Pt, b: Pt) => {
    const m = mapRef.current;
    const t = tilesRef.current;
    if (!m || !t) return;
    setTiles(fillTilesRect(t, m.cols, m.rows, a, b, buildType));
    setTilesVersion((v) => v + 1);
    setTilesDirty(true);
  };

  async function saveBuilt() {
    if (!map || !tiles) return;
    setBusy(true);
    const err = await saveTiles(map, tiles);
    if (err) {
      setBusy(false);
      say(err, true);
      return;
    }
    const res = await savePictureFromTiles(map, tiles);
    setBusy(false);
    if (res.map) {
      setMap(res.map);
      mapRef.current = res.map;
      imgRef.current = null;
      setImageUrl(await pictureUrl(res.map.image_path));
    }
    if (res.error) {
      say(res.error, true);
      return;
    }
    setTilesDirty(false);
    say("Picture saved. Players see the new map, with the fog still on.");
  }

  // ------------------------------------------------------------ round 3: line of sight

  const lighting = map?.lighting ?? "day";
  const wantSight = !!map && (showSight || side === "sight" || !!map.auto_reveal);
  const sight = useMemo(() => {
    if (!map || !wantSight) return null;
    const segs = blockingSegments(map.cols, map.rows, features, tiles);
    const per = Math.max(0.0001, map.feet_per_cell);
    const dark = lighting === "dark";
    const viewers = tokens
      .filter((t) => (t.kind === "pc" || !!t.owner_user_id) && !t.hidden)
      .map((t) => ({
        x: t.x,
        y: t.y,
        range: dark ? Math.max(t.vision_ft ?? 0, t.light_ft ?? 0, per) / per : null,
      }));
    const lights = dark
      ? tokens
          .filter((t) => !t.hidden && (t.light_ft ?? 0) > 0)
          .map((t) => ({ x: t.x, y: t.y, r: (t.light_ft ?? 0) / per }))
      : [];
    return {
      ...sightCells(viewers, map.cols, map.rows, segs, { tiles, lights }),
      viewers: viewers.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    wantSight,
    map?.id,
    map?.cols,
    map?.rows,
    map?.feet_per_cell,
    lighting,
    features,
    tiles,
    tilesVersion,
    tokens,
  ]);

  function revealSight(quiet = false) {
    const m = mapRef.current;
    const f = fogRefCur.current;
    if (!m || !f || !sight) return;
    if (!sight.viewers) {
      if (!quiet) say("There are no party tokens on the map yet.", true);
      return;
    }
    const r = openCells(f, sight.cells);
    if (r.changed) {
      setFog(r.fog);
      fogRefCur.current = r.fog;
      queueFogSave(quiet ? 600 : 100);
    }
    if (!quiet)
      say(
        r.changed
          ? `Showed ${r.changed} more square${r.changed === 1 ? "" : "s"} the party can see.`
          : "The party can't see any new squares.",
      );
  }

  // Auto: open the fog as the party walks, while this map is open here.
  useEffect(() => {
    if (map?.auto_reveal && map.fog_enabled && replayStep == null) revealSight(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sight, map?.auto_reveal, map?.fog_enabled]);

  // ------------------------------------------------------------ round 3: replay

  const loadMoves = useCallback(async () => {
    const m = mapRef.current;
    if (!m) return;
    const list = await listMoves(m.id);
    if (mapRef.current?.id === m.id) setMoves(list);
  }, []);

  useEffect(() => {
    if (side !== "moments" || !map || replayStep != null) return;
    const t = window.setTimeout(() => void loadMoves(), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, map?.id, tokens, loadMoves]);

  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setReplayStep((s) => {
        const next = (s ?? 0) + 1;
        if (next >= moves.length) {
          setPlaying(false);
          return moves.length;
        }
        return next;
      });
    }, 650);
    return () => window.clearInterval(t);
  }, [playing, moves.length]);

  const shownTokens = useMemo(
    () => (replayStep == null ? tokens : positionsAt(tokens, moves, replayStep)),
    [tokens, moves, replayStep],
  );

  function stopReplay() {
    setPlaying(false);
    setReplayStep(null);
  }

  // ------------------------------------------------------------ round 3: saved moments

  const loadSnaps = useCallback(async () => {
    const m = mapRef.current;
    if (!m) return;
    const list = await listSnapshots(m.id);
    if (mapRef.current?.id === m.id) setSnaps(list);
  }, []);

  useEffect(() => {
    if (side === "moments" && map) void loadSnaps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, map?.id, loadSnaps]);

  async function onSaveMoment() {
    if (!map || !fog) return;
    setBusy(true);
    const { snapshot, error } = await saveSnapshot(map, snapName, fog, tokens, features);
    setBusy(false);
    if (error || !snapshot) {
      say(error ?? "Couldn't save this moment.", true);
      return;
    }
    setSnaps((ss) => [snapshot, ...ss]);
    setSnapName("");
    say(`Saved "${snapshot.name}".`);
  }

  async function onRestore(snap: BattleSnapshot) {
    if (!map) return;
    if (
      !window.confirm(
        `Put the map back to "${snap.name}"? Fog, token spots, doors, light and weather go back, and players see it at once.`,
      )
    )
      return;
    stopReplay();
    setBusy(true);
    const res = await restoreSnapshot(map, snap, { tokens, features }, imgRef.current ?? undefined);
    setBusy(false);
    if (res.map) {
      setMap(res.map);
      mapRef.current = res.map;
      setFog(mapFog(res.map));
    }
    await loadLayers(map.id);
    if (res.error) say(res.error, true);
    else say(`Back to "${snap.name}".`);
  }

  // ------------------------------------------------------------ round 3: cut out a handout

  async function onCutSave() {
    if (!map || !fog || !cut) return;
    setBusy(true);
    const res = await cutHandout(map, cut.a, cut.b, {
      ...cutForm,
      fog,
      img: imgRef.current ?? undefined,
    });
    setBusy(false);
    if (res.error) {
      say(res.error, true);
      return;
    }
    setCut(null);
    setTool("move");
    say(
      cutForm.show
        ? "Handout saved and shown to players. It's in Handouts."
        : "Handout saved in Handouts. Players can't see it until you reveal it there.",
    );
  }

  // ------------------------------------------------------------ round 3: routes on travel maps

  const unit = map?.unit ?? "ft";
  const routeUnits = map ? routeLength(route, map.feet_per_cell) : 0;
  const routeText =
    route.length < 2
      ? ""
      : unit === "mi"
        ? `${formatDistance(routeUnits, "mi")} · ${formatDays(travelDays(routeUnits, 24))}`
        : formatDistance(routeUnits, "ft");

  async function saveRoute() {
    if (!map || route.length < 2) return;
    const { mark, error } = await addDmMark(map, {
      kind: "free",
      points: toStoredPoints(route, map.cols, map.rows),
      color: "#ffd27a",
      width: 0.12,
      label: routeText.slice(0, 60),
      dm_only: routeSecret,
    });
    if (error || !mark) {
      say(error ?? "Couldn't save the route.", true);
      return;
    }
    setMarks((ms) => [...ms, mark]);
    setRoute([]);
    say(routeSecret ? "Route saved. Only you can see it." : "Route saved and shown to players.");
  }

  // ------------------------------------------------------------ render

  const fogTool =
    tool === "reveal" || tool === "hide" || tool === "revealBox" || tool === "hideBox";
  const drawTool = ["free", "line", "circle", "cone", "square", "ray"].includes(tool);

  const toolHelp: Partial<Record<BoardTool, string>> = {
    move: "Drag a token to move it. Tap a token, pin or drawing to edit it. Drag empty space to look around.",
    measure: "Drag from one square to another to see the distance.",
    reveal: "Paint over squares to show them to players.",
    hide: "Paint over squares to hide them again.",
    revealBox: "Drag a box to show that whole area.",
    hideBox: "Drag a box to hide that whole area.",
    token: "Tap a square to drop a monster token there.",
    pin: "Tap where the pin should go.",
    free: "Draw with your finger or mouse.",
    line: "Drag to draw a straight line.",
    circle: "Drag from the centre outwards. The label shows the radius.",
    cone: "Drag from the caster in the direction of the cone.",
    square: "Drag corner to corner.",
    ray: "Drag from the caster to where the line ends.",
    ping: "Tap a spot to make it flash for everyone.",
    door: "Drag along a grid line to place a door. A tap puts a one-square door on the nearest edge.",
    secretDoor: "Like a door, but players can't see it until you mark it found.",
    trap: "Tap a square to hide a trap there.",
    link: "Tap where the stairs or exit are, then pick the map it leads to.",
    build: "Paint squares with the chosen ground.",
    buildBox: "Drag a box to fill it with the chosen ground.",
    wall: "Drag along grid lines to draw a wall. Walls block sight. Players never see them.",
    route: "Tap stop after stop to plan a journey. The total shows as you go.",
    cut: "Drag a box around the part of the map to hand out.",
  };
  const visibleTools = TOOLS.filter((t) => t.group !== "build" || !!tiles);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="j-h text-xl mr-auto">🧭 Battle Map</h2>
        {maps.length > 0 && (
          <select
            className="j-input !w-auto !py-1"
            value={mapId ?? ""}
            onChange={(e) => setMapId(e.target.value || null)}
            aria-label="Choose a map"
          >
            {maps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.shared ? "👁️ " : ""}
                {m.name}
              </option>
            ))}
          </select>
        )}
        <button className="j-btn !py-1 !px-3 text-sm" onClick={() => setShowUpload((v) => !v)}>
          ＋ New map
        </button>
        <button
          className="j-btn j-btn-ghost !py-1 !px-3 text-sm"
          onClick={() => setShowBuild((v) => !v)}
        >
          🧱 Build a map
        </button>
      </div>

      {showBuild && (
        <div className="j-card space-y-2">
          <div className="text-sm">
            Build a map square by square: walls, floors, water, grass and more. No picture needed.
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="block text-xs text-[var(--color-muted)] col-span-2 sm:col-span-1">
              Name
              <input
                className="j-input mt-1"
                value={build.name}
                maxLength={80}
                placeholder="e.g. Goblin cave"
                onChange={(e) => setBuild((b) => ({ ...b, name: e.target.value }))}
              />
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              Squares across
              <input
                type="number"
                className="j-input mt-1"
                min={4}
                max={MAX_BUILD_SIDE}
                value={build.cols}
                onChange={(e) => setBuild((b) => ({ ...b, cols: Number(e.target.value) }))}
              />
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              Squares down
              <input
                type="number"
                className="j-input mt-1"
                min={4}
                max={MAX_BUILD_SIDE}
                value={build.rows}
                onChange={(e) => setBuild((b) => ({ ...b, rows: Number(e.target.value) }))}
              />
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              Start as
              <select
                className="j-input mt-1"
                value={build.fill}
                onChange={(e) => setBuild((b) => ({ ...b, fill: Number(e.target.value) }))}
              >
                {TILE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="j-btn !py-1 text-sm" disabled={busy} onClick={() => void onBuild()}>
            {busy ? "Making the map…" : "Make the map"}
          </button>
          <div className="text-xs text-[var(--color-muted)]">
            Up to {MAX_BUILD_SIDE} × {MAX_BUILD_SIDE} squares.
          </div>
        </div>
      )}

      {(showUpload || maps.length === 0) && (
        <div className="j-card space-y-2">
          <div className="text-sm">
            Upload a battle map picture (JPG, PNG or WEBP, under 15 MB). Players only ever get a
            copy with the hidden parts blacked out.
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <input aria-label="Map name (optional)"
              className="j-input !w-auto flex-1 min-w-[10rem]"
              placeholder="Map name (optional)"
              value={newName}
              maxLength={80}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="text-xs"
              disabled={busy}
              onChange={(e) => void onUpload(e.target.files?.[0])}
              aria-label="Map picture"
            />
          </div>
          {busy && <div className="text-xs italic text-[var(--color-muted)]">Uploading…</div>}
        </div>
      )}

      {msg && (
        <div
          role="status"
          className={`text-sm rounded-lg px-3 py-2 ${msg.bad ? "bg-[rgba(139,26,26,0.35)] text-[#ffb3a8]" : "bg-[rgba(255,106,0,0.12)]"}`}
        >
          {msg.text}
        </div>
      )}

      {map && (
        <>
          <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Map tools">
            {visibleTools.map((t, i) => (
              <span key={t.id} className="contents">
                {i > 0 && visibleTools[i - 1].group !== t.group && (
                  <span className="w-2" aria-hidden />
                )}
                <button
                  className={`j-map-tool ${tool === t.id ? "is-active" : ""}`}
                  onClick={() => setTool(t.id)}
                  title={t.label}
                  aria-label={t.label}
                  aria-pressed={tool === t.id}
                >
                  {t.icon}
                </button>
              </span>
            ))}
            <span className="ml-auto text-xs text-[var(--color-muted)]">
              {saving ? "Saving fog…" : tilesDirty ? "Squares not saved yet" : ""}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-muted)] min-h-[1.75rem]">
            <span>{toolHelp[tool]}</span>
            {(tool === "reveal" || tool === "hide" || tool === "build") && (
              <label className="flex items-center gap-2">
                Brush
                <input
                  type="range"
                  min={0.5}
                  max={6}
                  step={0.5}
                  value={brush}
                  onChange={(e) => setBrush(Number(e.target.value))}
                />
                <span>{brush * 2} squares wide</span>
              </label>
            )}
            {drawTool && (
              <>
                <label className="flex items-center gap-1">
                  Colour
                  <input
                    type="color"
                    value={drawColor}
                    onChange={(e) => setDrawColor(e.target.value)}
                    className="h-6 w-8 bg-transparent"
                  />
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={drawSecret}
                    onChange={(e) => setDrawSecret(e.target.checked)}
                  />{" "}
                  Only me
                </label>
              </>
            )}
            {fogTool && !map.fog_enabled && (
              <span className="text-[#ffb3a8]">
                Fog of war is off, so players see everything. Turn it on below.
              </span>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="bt-board-wrap">
              <BattleBoard
                portraits={portraits}
                geom={map}
                imageUrl={imageUrl}
                fog={fog}
                fogEnabled={map.fog_enabled}
                fogStyle="dm"
                tokens={shownTokens}
                pins={pins}
                marks={marks}
                activeCombatantId={activeId}
                selectedTokenId={selTokenId}
                tool={tool}
                brushRadius={brush}
                drawColor={drawColor}
                canDragToken={() => replayStep == null}
                onTokenMove={(t, p) => void onTokenMove(t, p)}
                onTokenTap={(t) => {
                  setSelTokenId(t.id);
                  setSelPinId(null);
                  setSelMarkId(null);
                  setSide("tokens");
                }}
                onPinTap={(p) => {
                  setSelPinId(p.id);
                  setSelTokenId(null);
                  setSelMarkId(null);
                  setSide("pins");
                }}
                onMarkTap={(m) => {
                  setSelMarkId(m.id);
                  setSelTokenId(null);
                  setSelPinId(null);
                }}
                onFogPaint={paint}
                onFogPaintEnd={() => queueFogSave()}
                onFogBox={box}
                onPlace={(p) => void onPlace(p)}
                lighting={map.lighting ?? "day"}
                weather={map.weather ?? "none"}
                features={features}
                pings={pings}
                tiles={tilesDirty ? tiles : null}
                tilesVersion={tilesVersion}
                onFeatureTap={(f) => {
                  setSelFeatureId(f.id);
                  setSelTokenId(null);
                  setSelPinId(null);
                  setSelMarkId(null);
                  setSide("world");
                }}
                onDoor={(a, b) =>
                  void (tool === "wall" ? placeWall(a, b) : placeDoor(a, b, tool === "secretDoor"))
                }
                unit={unit}
                sight={showSight && sight ? sight.polygons : null}
                route={route}
                routeLabel={routeText}
                onCut={(a, b) => {
                  setCut({ a, b });
                  setCutForm((f) => ({ ...f, title: f.title || `Part of ${map.name}` }));
                }}
                onTilePaint={paintTile}
                onTilePaintEnd={() => undefined}
                onTileBox={boxTile}
                onDraw={(k, pts) => void onDraw(k, pts)}
                onImageLoad={(img) => {
                  imgRef.current = img;
                }}
                onRetry={() => {
                  if (map) void pictureUrl(map.image_path).then(setImageUrl);
                }}
              />
              {replayStep != null && (
                <div
                  className="j-card mt-2 flex flex-wrap items-center gap-2 text-sm"
                  role="status"
                >
                  <span className="flex-1">
                    ⏪ Replay: {replayLabel(moves, replayStep)}. Players don't see this.
                  </span>
                  <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={stopReplay}>
                    Back to now
                  </button>
                </div>
              )}
              {route.length > 0 && (
                <div className="j-card mt-2 space-y-2 text-sm" aria-label="Route">
                  <div>
                    🧭 <b>{route.length < 2 ? "Tap the next stop." : routeText}</b>
                  </div>
                  {unit === "mi" && route.length >= 2 && (
                    <div className="text-xs text-[var(--color-muted)]">
                      {describeRoute(routeUnits)}
                    </div>
                  )}
                  {unit === "ft" && route.length >= 2 && (
                    <div className="text-xs text-[var(--color-muted)]">
                      For travel days, set this map to miles on the Grid tab.
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      className="j-btn j-btn-ghost !py-1 text-xs"
                      onClick={() => setRoute((r) => r.slice(0, -1))}
                    >
                      ↶ Undo stop
                    </button>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={routeSecret}
                        onChange={(e) => setRouteSecret(e.target.checked)}
                      />{" "}
                      Only me
                    </label>
                    <button
                      className="j-btn !py-1 text-xs"
                      disabled={route.length < 2}
                      onClick={() => void saveRoute()}
                    >
                      Save on the map
                    </button>
                    <button
                      className="j-btn j-btn-ghost !py-1 text-xs"
                      onClick={() => setRoute([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
              {cut && (
                <div className="j-card mt-2 space-y-2 text-sm" aria-label="Cut out a handout">
                  <b>✂️ Make a handout from this part of the map</b>
                  <input
                    className="j-input !py-1"
                    aria-label="Handout title"
                    maxLength={120}
                    value={cutForm.title}
                    onChange={(e) => setCutForm((f) => ({ ...f, title: e.target.value }))}
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="radio"
                      name="cut-mode"
                      checked={cutForm.mode === "players"}
                      onChange={() => setCutForm((f) => ({ ...f, mode: "players" }))}
                    />{" "}
                    As players see it now (hidden squares stay black)
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="radio"
                      name="cut-mode"
                      checked={cutForm.mode === "all"}
                      onChange={() => setCutForm((f) => ({ ...f, mode: "all" }))}
                    />{" "}
                    The whole picture, hidden parts too
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={cutForm.show}
                      onChange={(e) => setCutForm((f) => ({ ...f, show: e.target.checked }))}
                    />{" "}
                    Show it to players now
                  </label>
                  <div className="flex gap-2">
                    <button
                      className="j-btn !py-1 text-xs"
                      disabled={busy}
                      onClick={() => void onCutSave()}
                    >
                      {busy ? "Saving…" : "Save handout"}
                    </button>
                    <button
                      className="j-btn j-btn-ghost !py-1 text-xs"
                      onClick={() => setCut(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {selMark && (
                <div className="j-card mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span>Drawing{selMark.dm_only ? " (only you)" : ""}</span>
                  <input aria-label="Label (optional)"
                    className="j-input !w-auto flex-1 !py-1"
                    placeholder="Label (optional)"
                    maxLength={60}
                    defaultValue={selMark.label}
                    onBlur={async (e) => {
                      const label = e.target.value.slice(0, 60);
                      setMarks((ms) => ms.map((m) => (m.id === selMark.id ? { ...m, label } : m)));
                      await (supabase as any)
                        .from("battle_marks")
                        .update({ label })
                        .eq("id", selMark.id);
                    }}
                  />
                  <button
                    className="j-btn j-btn-ghost !py-1"
                    onClick={async () => {
                      const err = await removeMark(selMark.id);
                      if (err) say(err, true);
                      else {
                        setMarks((ms) => ms.filter((m) => m.id !== selMark.id));
                        setSelMarkId(null);
                      }
                    }}
                  >
                    🗑 Remove
                  </button>
                  <button className="j-btn j-btn-ghost !py-1" onClick={() => setSelMarkId(null)}>
                    Close
                  </button>
                </div>
              )}
            </div>

            <aside className="space-y-2">
              <div className="flex gap-1 flex-wrap" role="tablist">
                {(
                  [
                    ["board", "Board"],
                    ["tokens", `Tokens (${tokens.length})`],
                    ["pins", `Pins (${pins.length})`],
                    ["world", "Light & doors"],
                    ["sight", "Sight"],
                    ["moments", "Replay & saves"],
                    ...(tiles ? ([["build", "Build"]] as const) : []),
                    ["grid", "Grid"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={side === id}
                    className={`j-map-tool !w-auto !px-2 text-xs ${side === id ? "is-active" : ""}`}
                    onClick={() => setSide(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {side === "board" && (
                <div className="j-card space-y-3 text-sm">
                  <label className="flex items-center justify-between gap-2">
                    <span>
                      <b>Show to players</b>
                      <br />
                      <span className="text-xs text-[var(--color-muted)]">
                        Only one map shows at a time.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={map.shared}
                      onChange={() => void toggleShare()}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    <span>
                      <b>Players move their own token</b>
                    </span>
                    <input
                      type="checkbox"
                      checked={map.players_move}
                      onChange={() => void patchMap({ players_move: !map.players_move })}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    <span>
                      <b>Fog of war</b>
                    </span>
                    <input
                      type="checkbox"
                      checked={map.fog_enabled}
                      onChange={() => void toggleFog()}
                    />
                  </label>
                  {map.fog_enabled && fog && (
                    <div className="flex flex-wrap gap-2 items-center">
                      <button
                        className="j-btn j-btn-ghost !py-1 text-xs"
                        onClick={() => fogAll(true)}
                      >
                        Reveal all
                      </button>
                      <button
                        className="j-btn j-btn-ghost !py-1 text-xs"
                        onClick={() => fogAll(false)}
                      >
                        Hide all
                      </button>
                      <span className="text-xs text-[var(--color-muted)]">
                        {countOpen(fog, map.cols, map.rows)} of {map.cols * map.rows} squares
                        showing
                      </span>
                    </div>
                  )}
                  <label className="flex items-center justify-between gap-2">
                    <span>
                      <b>Show grid lines</b>
                    </span>
                    <input
                      type="checkbox"
                      checked={map.show_grid}
                      onChange={() => void patchMap({ show_grid: !map.show_grid })}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {marks.length > 0 && (
                      <button
                        className="j-btn j-btn-ghost !py-1 text-xs"
                        onClick={async () => {
                          if (!window.confirm(`Remove all ${marks.length} drawings, players' too?`))
                            return;
                          await clearMarks(map.id);
                          setMarks([]);
                          setSelMarkId(null);
                        }}
                      >
                        Clear drawings
                      </button>
                    )}
                    <input
                      className="j-input !py-1 flex-1 min-w-[8rem]"
                      aria-label="Map name"
                      defaultValue={map.name}
                      key={map.id}
                      maxLength={80}
                      onBlur={(e) => {
                        const name = e.target.value.trim();
                        if (name && name !== map.name)
                          void patchMap({ name }).then(() => loadMaps(map.id));
                      }}
                    />
                    <button
                      className="j-btn j-btn-ghost !py-1 text-xs"
                      onClick={() => void removeMap()}
                    >
                      🗑 Delete map
                    </button>
                  </div>
                  {activeId && (
                    <div className="text-xs text-[var(--color-muted)]">
                      ⚔️ A fight is running. The token whose turn it is glows.
                    </div>
                  )}
                </div>
              )}

              {side === "tokens" && (
                <div className="j-card space-y-2 text-sm">
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="j-btn !py-1 text-xs"
                      disabled={busy}
                      onClick={() => void addParty()}
                    >
                      ＋ Add the party
                    </button>
                    <button
                      className="j-btn !py-1 text-xs"
                      disabled={busy}
                      onClick={() => void addFromCombat()}
                    >
                      ＋ Add from the fight
                    </button>
                    <button
                      className="j-btn j-btn-ghost !py-1 text-xs"
                      onClick={() => void placeToken(freeSpot())}
                    >
                      ＋ Monster
                    </button>
                  </div>
                  {selToken ? (
                    <TokenEditor
                      key={selToken.id}
                      token={selToken}
                      party={party}
                      combatants={combat?.combatants ?? []}
                      onSave={(p) => void saveToken(p)}
                      onDelete={async () => {
                        await deleteToken(selToken.id);
                        setTokens((ts) => ts.filter((t) => t.id !== selToken.id));
                        setSelTokenId(null);
                      }}
                      onClose={() => setSelTokenId(null)}
                    />
                  ) : (
                    <ul className="space-y-1 max-h-[22rem] overflow-y-auto">
                      {tokens.length === 0 && (
                        <li className="text-xs italic text-[var(--color-muted)]">
                          No tokens yet. Add the party, or pick 🧍 and tap the map.
                        </li>
                      )}
                      {tokens.map((t) => (
                        <li key={t.id}>
                          <button
                            className="w-full text-left flex items-center gap-2 py-1 px-1 rounded hover:bg-[rgba(255,255,255,0.05)]"
                            onClick={() => setSelTokenId(t.id)}
                          >
                            <span
                              className="inline-block w-3 h-3 rounded-full"
                              style={{ background: t.color }}
                            />
                            <span className="flex-1 truncate">{t.name}</span>
                            <span className="text-[10px] text-[var(--color-muted)]">
                              {KIND_LABEL[t.kind]}
                              {t.hidden ? " · hidden" : ""}
                              {t.combatant_id === activeId && activeId ? " · turn" : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {side === "pins" && (
                <div className="j-card space-y-2 text-sm">
                  {selPin ? (
                    <PinEditor
                      key={selPin.id}
                      pin={selPin}
                      lore={lore}
                      onSave={(p) => void savePin(p)}
                      onDelete={async () => {
                        await deletePin(selPin.id);
                        setPins((ps) => ps.filter((p) => p.id !== selPin.id));
                        setSelPinId(null);
                      }}
                      onClose={() => setSelPinId(null)}
                    />
                  ) : (
                    <>
                      <div className="text-xs text-[var(--color-muted)]">
                        Pick 📍 and tap the map to add a pin. Pins can link to a Lore page.
                      </div>
                      <ul className="space-y-1 max-h-[22rem] overflow-y-auto">
                        {pins.map((p) => (
                          <li key={p.id}>
                            <button
                              className="w-full text-left flex items-center gap-2 py-1 px-1 rounded hover:bg-[rgba(255,255,255,0.05)]"
                              onClick={() => setSelPinId(p.id)}
                            >
                              <span>{p.icon || "📍"}</span>
                              <span className="flex-1 truncate">{p.title}</span>
                              {p.dm_only && (
                                <span className="text-[10px] text-[var(--color-muted)]">
                                  only you
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}

              {side === "world" && (
                <div className="j-card space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-[var(--color-muted)]">
                      Light
                      <select
                        className="j-input mt-1"
                        value={map.lighting ?? "day"}
                        onChange={(e) => void patchMap({ lighting: e.target.value as Lighting })}
                      >
                        {Object.entries(LIGHTING_LABEL).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs text-[var(--color-muted)]">
                      Weather
                      <select
                        className="j-input mt-1"
                        value={map.weather ?? "none"}
                        onChange={(e) => void patchMap({ weather: e.target.value as Weather })}
                      >
                        {Object.entries(WEATHER_LABEL).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {(map.lighting ?? "day") === "dark" && (
                    <div className="text-xs text-[var(--color-muted)]">
                      In darkness players only see tokens near a light or within their own
                      darkvision. Give torches and darkvision on each token.
                    </div>
                  )}
                  {selFeature ? (
                    <FeatureEditor
                      key={selFeature.id}
                      feature={selFeature}
                      maps={maps.filter((m) => m.id !== map.id)}
                      onSave={(p) => void saveFeature(selFeature.id, p)}
                      onToggle={() => void flipDoor(selFeature)}
                      onGo={(id, show) => void goToMap(id, show)}
                      onDelete={async () => {
                        await deleteFeature(selFeature.id);
                        setFeatures((fs) => fs.filter((f) => f.id !== selFeature.id));
                        setSelFeatureId(null);
                      }}
                      onClose={() => setSelFeatureId(null)}
                    />
                  ) : (
                    <>
                      <div className="text-xs text-[var(--color-muted)]">
                        Use 🚪 🕳️ ⚠️ 🪜 ▬ on the toolbar to add doors, secret doors, traps, stairs
                        and walls. Tap one on the map to change it.
                      </div>
                      <ul className="space-y-1 max-h-[16rem] overflow-y-auto">
                        {features.map((f) => (
                          <li key={f.id}>
                            <button
                              className="w-full text-left flex items-center gap-2 py-1 px-1 rounded hover:bg-[rgba(255,255,255,0.05)]"
                              onClick={() => setSelFeatureId(f.id)}
                            >
                              <span>
                                {f.kind === "wall"
                                  ? "▬"
                                  : f.kind === "trap"
                                    ? "⚠️"
                                    : f.kind === "link"
                                      ? "🪜"
                                      : f.kind === "secret_door"
                                        ? "🕳️"
                                        : "🚪"}
                              </span>
                              <span className="flex-1 truncate">
                                {f.label || FEATURE_LABEL[f.kind]}
                              </span>
                              <span className="text-[10px] text-[var(--color-muted)]">
                                {f.kind === "wall"
                                  ? "only you"
                                  : f.state && f.kind !== "trap" && f.kind !== "link"
                                    ? f.state
                                    : ""}
                                {(f.kind === "trap" || f.kind === "secret_door") && !f.revealed
                                  ? " · hidden"
                                  : ""}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}

              {side === "sight" && (
                <div className="j-card space-y-3 text-sm">
                  <div className="text-xs text-[var(--color-muted)]">
                    Walls (▬), wall squares and closed doors block sight. In darkness the party sees
                    as far as their darkvision or light, plus anything lit.
                  </div>
                  <label className="flex items-center justify-between gap-2">
                    <b>Show what the party sees</b>
                    <input
                      type="checkbox"
                      checked={showSight}
                      onChange={(e) => setShowSight(e.target.checked)}
                    />
                  </label>
                  <button
                    className="j-btn !py-1 text-xs"
                    disabled={!map.fog_enabled}
                    onClick={() => revealSight()}
                  >
                    🔦 Reveal what the party can see
                  </button>
                  <label className="flex items-center justify-between gap-2">
                    <span>
                      <b>Reveal as they move</b>
                      <br />
                      <span className="text-xs text-[var(--color-muted)]">
                        Works while this map is open on your screen.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={!!map.auto_reveal}
                      disabled={!map.fog_enabled}
                      onChange={() => void patchMap({ auto_reveal: !map.auto_reveal })}
                    />
                  </label>
                  {!map.fog_enabled && (
                    <div className="text-xs text-[var(--color-muted)]">
                      Fog of war is off, so players already see everything.
                    </div>
                  )}
                  {sight && (
                    <div className="text-xs text-[var(--color-muted)]">
                      {sight.viewers
                        ? `${sight.viewers} party token${sight.viewers === 1 ? "" : "s"} can see ${sight.cells.size} squares.`
                        : "No party tokens on the map yet. Add the party on the Tokens tab."}
                    </div>
                  )}
                </div>
              )}

              {side === "moments" && (
                <div className="j-card space-y-3 text-sm">
                  <div>
                    <b>⏪ Replay the fight</b>
                    <div className="text-xs text-[var(--color-muted)]">
                      Every token move is kept (the latest 3000), with the dice rolled along the way. Only you see the replay.
                    </div>
                  </div>
                  {moves.length ? (
                    <>
                      <input
                        type="range"
                        className="w-full"
                        min={0}
                        max={moves.length}
                        value={replayStep ?? moves.length}
                        aria-label="Replay position"
                        onChange={(e) => {
                          setPlaying(false);
                          setReplayStep(Number(e.target.value));
                        }}
                      />
                      <div className="text-xs">
                        {replayLabel(moves, replayStep ?? moves.length)}
                      </div>
                      <ReplayRolls campaignId={campaignId} moves={moves} step={replayStep} />
                      <div className="flex flex-wrap gap-2">
                        <button
                          className="j-btn !py-1 text-xs"
                          onClick={() => {
                            if (playing) {
                              setPlaying(false);
                              return;
                            }
                            if (replayStep == null || replayStep >= moves.length) setReplayStep(0);
                            setPlaying(true);
                          }}
                        >
                          {playing ? "⏸ Pause" : "▶ Play"}
                        </button>
                        {replayStep != null && (
                          <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={stopReplay}>
                            Back to now
                          </button>
                        )}
                        <button
                          className="j-btn j-btn-ghost !py-1 text-xs"
                          onClick={async () => {
                            if (!window.confirm("Forget every move on this map?")) return;
                            stopReplay();
                            const err = await clearMoves(map.id);
                            if (err) say(err, true);
                            else setMoves([]);
                          }}
                        >
                          Clear
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs italic text-[var(--color-muted)]">
                      No moves yet. Moves are kept from now on.
                    </div>
                  )}

                  <div className="border-t border-[rgba(255,255,255,0.08)] pt-3 space-y-2">
                    <b>💾 Saved moments</b>
                    <div className="text-xs text-[var(--color-muted)]">
                      Save the fog, token spots, doors, light and weather, and go back to them next
                      session.
                    </div>
                    <div className="flex gap-2">
                      <input
                        className="j-input !py-1 flex-1"
                        placeholder="e.g. End of session 4"
                        aria-label="Name of this moment"
                        maxLength={80}
                        value={snapName}
                        onChange={(e) => setSnapName(e.target.value)}
                      />
                      <button
                        className="j-btn !py-1 text-xs"
                        disabled={busy}
                        onClick={() => void onSaveMoment()}
                      >
                        Save
                      </button>
                    </div>
                    <ul className="space-y-1 max-h-[14rem] overflow-y-auto">
                      {snaps.map((sn) => (
                        <li key={sn.id} className="flex items-center gap-2">
                          <span className="flex-1 truncate" title={sn.name}>
                            {sn.name}
                            <span className="block text-[10px] text-[var(--color-muted)]">
                              {new Date(sn.created_at).toLocaleString()}
                            </span>
                          </span>
                          <button
                            className="j-btn j-btn-ghost !py-0 !px-2 text-xs"
                            disabled={busy}
                            onClick={() => void onRestore(sn)}
                          >
                            Go back
                          </button>
                          <button
                            className="j-btn j-btn-ghost !py-0 !px-2 text-xs"
                            aria-label={`Delete ${sn.name}`}
                            onClick={async () => {
                              await deleteSnapshot(sn.id);
                              setSnaps((ss) => ss.filter((x) => x.id !== sn.id));
                            }}
                          >
                            🗑
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {side === "build" && tiles && (
                <div className="j-card space-y-2 text-sm">
                  <div className="text-xs text-[var(--color-muted)]">
                    Pick a kind of ground, then use 🧱 or ▦ on the map.
                  </div>
                  <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Ground">
                    {TILE_TYPES.map((t) => (
                      <button
                        key={t.id}
                        role="radio"
                        aria-checked={buildType === t.id}
                        className={`flex items-center gap-1 rounded px-1 py-1 text-xs border ${buildType === t.id ? "border-[var(--color-ember,#ff6a00)]" : "border-transparent"}`}
                        onClick={() => {
                          setBuildType(t.id);
                          if (tool !== "build" && tool !== "buildBox") setTool("build");
                        }}
                      >
                        <span
                          className="inline-block w-4 h-4 rounded-sm shrink-0"
                          style={{ background: t.color }}
                        />
                        <span className="truncate">{t.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="text-xs">
                    Painting: <b>{tileById(buildType).name}</b>
                  </div>
                  <button
                    className="j-btn !py-1 text-xs"
                    disabled={busy || !tilesDirty}
                    onClick={() => void saveBuilt()}
                  >
                    {busy ? "Saving…" : tilesDirty ? "Save picture" : "Saved"}
                  </button>
                </div>
              )}

              {side === "grid" && gridPreview && (
                <div className="j-card space-y-2 text-sm">
                  <div className="text-xs text-[var(--color-muted)]">
                    Match the squares to the map's own grid. Turn on grid lines on the Board tab to
                    compare.
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-[var(--color-muted)]">
                      Square size (pixels)
                      <input
                        type="number"
                        className="j-input mt-1"
                        min={8}
                        max={2000}
                        value={grid.cell}
                        onChange={(e) => setGrid((g) => ({ ...g, cell: Number(e.target.value) }))}
                      />
                    </label>
                    <label className="block text-xs text-[var(--color-muted)]">
                      {unit === "mi" ? "Miles per square" : "Feet per square"}
                      <input
                        type="number"
                        className="j-input mt-1"
                        min={1}
                        max={1000}
                        value={grid.feet}
                        onChange={(e) => setGrid((g) => ({ ...g, feet: Number(e.target.value) }))}
                      />
                    </label>
                    <label className="block text-xs text-[var(--color-muted)]">
                      Shift right
                      <input
                        type="number"
                        className="j-input mt-1"
                        min={0}
                        value={grid.ox}
                        onChange={(e) => setGrid((g) => ({ ...g, ox: Number(e.target.value) }))}
                      />
                    </label>
                    <label className="block text-xs text-[var(--color-muted)]">
                      Shift down
                      <input
                        type="number"
                        className="j-input mt-1"
                        min={0}
                        value={grid.oy}
                        onChange={(e) => setGrid((g) => ({ ...g, oy: Number(e.target.value) }))}
                      />
                    </label>
                  </div>
                  <div className="text-xs">
                    Picture {map.width_px} × {map.height_px} px →{" "}
                    <b>
                      {gridPreview.cols} × {gridPreview.rows}
                    </b>{" "}
                    squares
                    {gridPreview.cols === 200 || gridPreview.rows === 200
                      ? " (200 is the most)"
                      : ""}
                    .
                  </div>
                  <button className="j-btn !py-1 text-xs" onClick={() => void applyGrid()}>
                    Save grid
                  </button>
                  <label className="block text-xs text-[var(--color-muted)]">
                    Measure in
                    <select
                      className="j-input mt-1"
                      value={unit}
                      onChange={(e) =>
                        void patchMap(
                          { unit: e.target.value as "ft" | "mi" },
                          e.target.value === "mi"
                            ? "Travel map: measuring and routes now show miles and days. Set miles per square above."
                            : "Battle map: measuring shows feet.",
                        )
                      }
                    >
                      <option value="ft">Feet (a battle map)</option>
                      <option value="mi">Miles (a travel or world map)</option>
                    </select>
                  </label>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ editors

function TokenEditor({
  token,
  party,
  combatants,
  onSave,
  onDelete,
  onClose,
}: {
  token: BattleToken;
  party: PartyMember[];
  combatants: CombatantLite[];
  onSave: (p: Partial<BattleToken>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(token.name);
  const [icon, setIcon] = useState(token.icon ?? "");
  const [height, setHeight] = useState(String(token.elevation_ft ?? 0));
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="inline-block w-4 h-4 rounded-full" style={{ background: token.color }} />
        <b className="flex-1 truncate">{token.name}</b>
        <button
          className="j-btn j-btn-ghost !py-0 !px-2 text-xs"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>
      <label className="block text-xs text-[var(--color-muted)]">
        Name
        <input
          className="j-input mt-1"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const n = name.trim();
            if (n && n !== token.name) onSave({ name: n });
          }}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-[var(--color-muted)]">
          Type
          <select
            className="j-input mt-1"
            value={token.kind}
            onChange={(e) => onSave({ kind: e.target.value as TokenKind })}
          >
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-[var(--color-muted)]">
          Size
          <select
            className="j-input mt-1"
            value={String(token.size)}
            onChange={(e) => onSave({ size: Number(e.target.value) })}
          >
            <option value="0.5">Tiny</option>
            <option value="1">Small / Medium</option>
            <option value="2">Large</option>
            <option value="3">Huge</option>
            <option value="4">Gargantuan</option>
          </select>
        </label>
        <label className="block text-xs text-[var(--color-muted)]">
          Picture (emoji or letters)
          <input
            className="j-input mt-1"
            value={icon}
            maxLength={8}
            placeholder="e.g. 🐉"
            onChange={(e) => setIcon(e.target.value)}
            onBlur={() => {
              if (icon !== (token.icon ?? "")) onSave({ icon });
            }}
          />
        </label>
        <label className="block text-xs text-[var(--color-muted)]">
          Colour
          <div className="flex flex-wrap gap-1 mt-1">
            {TOKEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                className="w-5 h-5 rounded-full border"
                style={{ background: c, borderColor: c === token.color ? "#fff" : "transparent" }}
                onClick={() => onSave({ color: c })}
              />
            ))}
          </div>
        </label>
      </div>
      <label className="block text-xs text-[var(--color-muted)]">
        Controlled by
        <select
          className="j-input mt-1"
          value={token.owner_user_id ?? ""}
          onChange={(e) => {
            const p = party.find((x) => x.user_id === e.target.value);
            onSave({
              owner_user_id: e.target.value || null,
              ...(p ? { character_id: p.character_id } : {}),
            });
          }}
        >
          <option value="">Only the DM</option>
          {party.map((p) => (
            <option key={p.user_id} value={p.user_id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs text-[var(--color-muted)]">
        In the fight as
        <select
          className="j-input mt-1"
          value={token.combatant_id ?? ""}
          onChange={(e) => onSave({ combatant_id: e.target.value || null })}
        >
          <option value="">Not linked</option>
          {combatants.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.is_defeated ? " (down)" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-[var(--color-muted)]">
          Light it gives off
          <select
            className="j-input mt-1"
            value={String(token.light_ft ?? 0)}
            onChange={(e) => onSave({ light_ft: Number(e.target.value) })}
          >
            <option value="0">None</option>
            <option value="5">Candle (5 ft)</option>
            <option value="20">Light spell (20 ft)</option>
            <option value="40">Torch (40 ft)</option>
            <option value="60">Lantern (60 ft)</option>
            <option value="120">Daylight spell (120 ft)</option>
          </select>
        </label>
        <label className="block text-xs text-[var(--color-muted)]">
          Sees in the dark
          <select
            className="j-input mt-1"
            value={String(token.vision_ft ?? 0)}
            onChange={(e) => onSave({ vision_ft: Number(e.target.value) })}
          >
            <option value="0">No</option>
            <option value="30">30 ft</option>
            <option value="60">Darkvision 60 ft</option>
            <option value="90">90 ft</option>
            <option value="120">120 ft</option>
            <option value="300">300 ft</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-[var(--color-muted)]">
          Height (ft, flying or below)
          <input
            type="number"
            className="j-input mt-1"
            step={5}
            min={-1000}
            max={10000}
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            onBlur={() => {
              const n = Math.round(Number(height) || 0);
              const v = Math.max(-1000, Math.min(10000, n));
              setHeight(String(v));
              if (v !== (token.elevation_ft ?? 0)) onSave({ elevation_ft: v });
            }}
          />
        </label>
        <label className="block text-xs text-[var(--color-muted)]">
          Aura or spell zone
          <div className="flex gap-1 mt-1">
            <select
              className="j-input flex-1"
              value={String(token.aura_ft ?? 0)}
              onChange={(e) => onSave({ aura_ft: Number(e.target.value) })}
            >
              <option value="0">None</option>
              <option value="5">5 ft</option>
              <option value="10">10 ft (Paladin)</option>
              <option value="15">15 ft (Spirit Guardians)</option>
              <option value="20">20 ft</option>
              <option value="30">30 ft (Paladin 18)</option>
              <option value="60">60 ft</option>
            </select>
            <input
              type="color"
              aria-label="Aura colour"
              className="h-8 w-8 bg-transparent"
              value={token.aura_color ?? "#7fd1ff"}
              onChange={(e) => onSave({ aura_color: e.target.value })}
            />
          </div>
        </label>
      </div>
      <div className="text-xs text-[var(--color-muted)]">
        Conditions (players see these)
        <div className="flex flex-wrap gap-1 mt-1" role="group" aria-label="Conditions">
          {CONDITIONS.map((c) => {
            const on = (token.conditions ?? []).includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-[var(--color-ember,#ff6a00)] bg-[rgba(255,106,0,0.18)] text-[var(--color-ink,#fff)]" : "border-[rgba(255,255,255,0.15)]"}`}
                onClick={() => {
                  const next = toggleCondition(token.conditions ?? [], c.id);
                  if (!on && next.length === (token.conditions ?? []).length) return;
                  onSave({ conditions: next });
                }}
              >
                {c.icon} {c.label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={!!token.hidden}
          onChange={(e) => onSave({ hidden: e.target.checked })}
        />{" "}
        Hidden from players
      </label>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={!!token.name_hidden}
          onChange={(e) => onSave({ name_hidden: e.target.checked })}
        />{" "}
        Players see "?" instead of the name
      </label>
      <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={onDelete}>
        🗑 Remove token
      </button>
    </div>
  );
}

function PinEditor({
  pin,
  lore,
  onSave,
  onDelete,
  onClose,
}: {
  pin: BattlePin;
  lore: { id: string; title: string; is_visible_to_players: boolean }[];
  onSave: (p: Partial<BattlePin>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(pin.title);
  const [note, setNote] = useState(pin.note ?? "");
  const [icon, setIcon] = useState(pin.icon ?? "📍");
  const page = lore.find((l) => l.id === pin.lore_page_id);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span>{pin.icon || "📍"}</span>
        <b className="flex-1 truncate">{pin.title}</b>
        <button
          className="j-btn j-btn-ghost !py-0 !px-2 text-xs"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>
      <div className="grid grid-cols-[4rem_1fr] gap-2">
        <label className="block text-xs text-[var(--color-muted)]">
          Icon
          <input
            className="j-input mt-1"
            value={icon}
            maxLength={8}
            onChange={(e) => setIcon(e.target.value)}
            onBlur={() => {
              if (icon !== pin.icon) onSave({ icon });
            }}
          />
        </label>
        <label className="block text-xs text-[var(--color-muted)]">
          Title
          <input
            className="j-input mt-1"
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              const t = title.trim();
              if (t && t !== pin.title) onSave({ title: t });
            }}
          />
        </label>
      </div>
      <label className="block text-xs text-[var(--color-muted)]">
        Note
        <textarea
          className="j-input mt-1"
          rows={3}
          value={note}
          maxLength={2000}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note !== (pin.note ?? "")) onSave({ note });
          }}
        />
      </label>
      <label className="block text-xs text-[var(--color-muted)]">
        Lore page
        <select
          className="j-input mt-1"
          value={pin.lore_page_id ?? ""}
          onChange={(e) => onSave({ lore_page_id: e.target.value || null })}
        >
          <option value="">None</option>
          {lore.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
              {l.is_visible_to_players ? "" : " (hidden)"}
            </option>
          ))}
        </select>
      </label>
      {page && !page.is_visible_to_players && !pin.dm_only && (
        <div className="text-xs text-[var(--color-muted)]">
          That Lore page is hidden, so players see the pin without the link.
        </div>
      )}
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={!!pin.dm_only}
          onChange={(e) => onSave({ dm_only: e.target.checked })}
        />{" "}
        Only me (players never see it)
      </label>
      <div className="text-xs text-[var(--color-muted)]">
        Players also don't see pins in hidden squares.
      </div>
      <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={onDelete}>
        🗑 Remove pin
      </button>
    </div>
  );
}

function FeatureEditor({
  feature,
  maps,
  onSave,
  onToggle,
  onGo,
  onDelete,
  onClose,
}: {
  feature: BattleFeature;
  maps: BattleMap[];
  onSave: (p: Partial<BattleFeature>) => void;
  onToggle: () => void;
  onGo: (mapId: string, show: boolean) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(feature.label ?? "");
  const [note, setNote] = useState(feature.dm_note ?? "");
  const isDoor = feature.kind === "door" || feature.kind === "secret_door";
  const target = maps.find((m) => m.id === feature.target_map_id) ?? null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <b className="flex-1 truncate">{FEATURE_LABEL[feature.kind]}</b>
        <button
          className="j-btn j-btn-ghost !py-0 !px-2 text-xs"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>
      {feature.kind === "wall" && (
        <div className="text-xs text-[var(--color-muted)]">
          Blocks sight for the party. Players never see walls.
        </div>
      )}
      {feature.kind !== "wall" && (
        <label className="block text-xs text-[var(--color-muted)]">
          Label players see
          <input
            className="j-input mt-1"
            value={label}
            maxLength={60}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => {
              if (label !== (feature.label ?? "")) onSave({ label: label.slice(0, 60) });
            }}
          />
        </label>
      )}
      {isDoor && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="j-input !w-auto !py-1"
            aria-label="Door state"
            value={feature.state ?? "closed"}
            onChange={(e) => onSave({ state: e.target.value as DoorState })}
          >
            <option value="closed">Closed</option>
            <option value="open">Open</option>
            <option value="locked">Locked</option>
          </select>
          <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={onToggle}>
            {feature.state === "open" ? "Close it" : "Open it"}
          </button>
        </div>
      )}
      {(feature.kind === "secret_door" || feature.kind === "trap") && (
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={!!feature.revealed}
            onChange={(e) => onSave({ revealed: e.target.checked })}
          />{" "}
          Players can see it (found)
        </label>
      )}
      {feature.kind === "link" && (
        <>
          <label className="block text-xs text-[var(--color-muted)]">
            Leads to
            <select
              className="j-input mt-1"
              value={feature.target_map_id ?? ""}
              onChange={(e) => onSave({ target_map_id: e.target.value || null })}
            >
              <option value="">Nowhere yet</option>
              {maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {target && (
            <div className="flex flex-wrap gap-2">
              <button
                className="j-btn j-btn-ghost !py-1 text-xs"
                onClick={() => onGo(target.id, false)}
              >
                Open {target.name}
              </button>
              <button className="j-btn !py-1 text-xs" onClick={() => onGo(target.id, true)}>
                Go there with the players
              </button>
            </div>
          )}
        </>
      )}
      <label className="block text-xs text-[var(--color-muted)]">
        Note (only you)
        <textarea
          className="j-input mt-1"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note !== (feature.dm_note ?? "")) onSave({ dm_note: note.slice(0, 500) });
          }}
        />
      </label>
      <button className="j-btn j-btn-ghost !py-1 text-xs" onClick={onDelete}>
        🗑 Remove
      </button>
    </div>
  );
}
