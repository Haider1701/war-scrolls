import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BattleBoard, type BoardTool } from "./BattleBoard";
import {
  activeCombat,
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

type Props = { campaignId: string; userId?: string };

const TOOLS: {
  id: BoardTool;
  icon: string;
  label: string;
  group: "play" | "fog" | "place" | "draw";
}[] = [
  { id: "move", icon: "✋", label: "Move and pan", group: "play" },
  { id: "measure", icon: "📏", label: "Measure", group: "play" },
  { id: "reveal", icon: "🔦", label: "Reveal (brush)", group: "fog" },
  { id: "hide", icon: "🌑", label: "Hide (brush)", group: "fog" },
  { id: "revealBox", icon: "⬚", label: "Reveal an area", group: "fog" },
  { id: "hideBox", icon: "⬛", label: "Hide an area", group: "fog" },
  { id: "token", icon: "🧍", label: "Place a token", group: "place" },
  { id: "pin", icon: "📍", label: "Place a pin", group: "place" },
  { id: "free", icon: "✏️", label: "Draw", group: "draw" },
  { id: "line", icon: "╱", label: "Line", group: "draw" },
  { id: "circle", icon: "◯", label: "Circle area", group: "draw" },
  { id: "cone", icon: "◺", label: "Cone area", group: "draw" },
  { id: "square", icon: "◻", label: "Square area", group: "draw" },
  { id: "ray", icon: "━", label: "Line area", group: "draw" },
];

const KIND_LABEL: Record<TokenKind, string> = {
  pc: "Player",
  npc: "NPC",
  monster: "Monster",
  object: "Object",
};

export function DmBattleMapPanel({ campaignId }: Props) {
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
  const [side, setSide] = useState<"board" | "tokens" | "pins" | "grid">("board");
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
    const l = await listDmLayers(id);
    if (mapRef.current?.id !== id) return;
    setTokens(l.tokens);
    setPins(l.pins);
    setMarks(l.marks);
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
  };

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
      </div>

      {(showUpload || maps.length === 0) && (
        <div className="j-card space-y-2">
          <div className="text-sm">
            Upload a battle map picture (JPG, PNG or WEBP, under 15 MB). Players only ever get a
            copy with the hidden parts blacked out.
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <input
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
            {TOOLS.map((t, i) => (
              <span key={t.id} className="contents">
                {i > 0 && TOOLS[i - 1].group !== t.group && <span className="w-2" aria-hidden />}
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
              {saving ? "Saving fog…" : ""}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-muted)] min-h-[1.75rem]">
            <span>{toolHelp[tool]}</span>
            {(tool === "reveal" || tool === "hide") && (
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
                geom={map}
                imageUrl={imageUrl}
                fog={fog}
                fogEnabled={map.fog_enabled}
                fogStyle="dm"
                tokens={tokens}
                pins={pins}
                marks={marks}
                activeCombatantId={activeId}
                selectedTokenId={selTokenId}
                tool={tool}
                brushRadius={brush}
                drawColor={drawColor}
                canDragToken={() => true}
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
                onPlace={(p) => void (tool === "pin" ? placePin(p) : placeToken(p))}
                onDraw={(k, pts) => void onDraw(k, pts)}
                onImageLoad={(img) => {
                  imgRef.current = img;
                }}
                onRetry={() => {
                  if (map) void pictureUrl(map.image_path).then(setImageUrl);
                }}
              />
              {selMark && (
                <div className="j-card mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span>Drawing{selMark.dm_only ? " (only you)" : ""}</span>
                  <input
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
                      Feet per square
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
