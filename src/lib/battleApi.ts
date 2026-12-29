import { supabase } from "@/lib/db";
import { distinctNames } from "./names";
import { fitGrid, fogFromHex, fogToHex, guessCellPx, newFog, cellOpen, type Pt } from "./battleMap";
import {
  drawTiles,
  MAX_BUILD_SIDE,
  newTiles,
  TILE_PX,
  tilesFromHex,
  tilesToHex,
} from "./battleTiles";
import {
  snapshotChanges,
  snapshotFeatures,
  snapshotTokens,
  type Move,
  type SnapFeature,
  type SnapToken,
} from "./battleStory";
import { drawObjects, objectsToJson, parseObjects, solidWalls, type MapObject } from "./mapObjects";
import { MAX_UVTT_BYTES, parseUvtt, storedSize, suggestLighting, type UvttMap } from "./uvtt";

const db = supabase as any;
const BUCKET = "battle-maps";

export type BattleMap = {
  id: string;
  campaign_id: string;
  name: string;
  image_path: string | null;
  player_image_path: string | null;
  width_px: number;
  height_px: number;
  cell_px: number;
  offset_x: number;
  offset_y: number;
  cols: number;
  rows: number;
  feet_per_cell: number;
  show_grid: boolean;
  fog_enabled: boolean;
  /** As Postgres sends a bytea: "\\x…". */
  fog: string;
  shared: boolean;
  players_move: boolean;
  rev: number;
  lighting?: Lighting;
  weather?: Weather;
  /** Round 3: "mi" makes it a travel map (feet_per_cell then means miles a square). */
  unit?: "ft" | "mi";
  auto_reveal?: boolean;
  created_at: string;
  updated_at: string;
};

export type Lighting = "day" | "dim" | "dark";
export type Weather = "none" | "rain" | "storm" | "snow" | "fog" | "ash" | "leaves";

export type TokenKind = "pc" | "npc" | "monster" | "object";

export type BattleToken = {
  id: string;
  map_id: string;
  name: string;
  kind: TokenKind;
  x: number;
  y: number;
  size: number;
  color: string;
  icon: string;
  character_id: string | null;
  combatant_id: string | null;
  owner_user_id?: string | null;
  hidden?: boolean;
  name_hidden?: boolean;
  /** How far this token's torch or lantern lights, in feet. */
  light_ft?: number;
  /** How far this token sees in the dark (darkvision), in feet. Players only get their own. */
  vision_ft?: number;
  /** Round 3 */
  elevation_ft?: number;
  conditions?: string[];
  aura_ft?: number;
  aura_color?: string;
  /** Player view only: this token is yours. */
  mine?: boolean;
};

export type BattlePin = {
  id: string;
  map_id?: string;
  x: number;
  y: number;
  title: string;
  note: string;
  icon: string;
  lore_page_id: string | null;
  lore_title?: string | null;
  dm_only?: boolean;
};

export type MarkKind = "free" | "line" | "circle" | "cone" | "square" | "ray";

export type BattleMark = {
  id: string;
  map_id?: string;
  author_id?: string;
  kind: MarkKind;
  points: [number, number][];
  color: string;
  width: number;
  label: string;
  dm_only?: boolean;
  mine?: boolean;
};

export type FeatureKind = "door" | "secret_door" | "trap" | "link" | "wall";
export type DoorState = "open" | "closed" | "locked";

export type BattleFeature = {
  id: string;
  map_id?: string;
  kind: FeatureKind;
  x: number;
  y: number;
  x2: number | null;
  y2: number | null;
  state: DoorState | null;
  revealed?: boolean;
  label: string;
  target_map_id?: string | null;
  dm_note?: string;
};

export type BattlePing = {
  id: string;
  map_id: string;
  author_id: string;
  x: number;
  y: number;
  color: string;
  created_at: string;
};

export type PlayerBattleView = {
  map: Omit<BattleMap, "image_path" | "shared" | "created_at" | "updated_at" | "campaign_id"> & {
    campaign_id: string;
  };
  active_combatant_id: string | null;
  tokens: BattleToken[];
  pins: BattlePin[];
  marks: BattleMark[];
  features?: BattleFeature[];
  /** Walls that stop light and darkvision near what the player can see (dim or dark maps). */
  sight_walls?: [number, number, number, number][];
};

function friendly(err: { message?: string } | null | undefined, fallback: string) {
  const m = err?.message ?? "";
  if (/row-level security|permission denied/i.test(m))
    return "Only this campaign's DM can do that.";
  if (/off the map/i.test(m)) return "That spot is off the map.";
  if (/own token/i.test(m)) return "You can only move your own token while the DM allows it.";
  if (/200 drawings/i.test(m)) return "You have 200 drawings on this map. Remove some first.";
  if (/battle_maps_one_shared/i.test(m)) return "Another map is already showing. Try again.";
  if (/door is locked/i.test(m)) return "That door is locked.";
  if (/door not found/i.test(m)) return "That door isn't there any more.";
  if (/slow down|too fast|1 second/i.test(m)) return "One ping a second, please.";
  if (/squares don't match/i.test(m)) return "The map size changed. Reload and try again.";
  if (/50 saved moments/i.test(m)) return "This map has 50 saved moments. Delete one first.";
  if (/battle_conditions_ok|conditions_ok/i.test(m)) return "A token can have up to 8 conditions.";
  return m || fallback;
}

// ---------------------------------------------------------------- maps

export async function listBattleMaps(campaignId: string): Promise<BattleMap[]> {
  const { data } = await db
    .from("battle_maps")
    .select("*")
    .eq("campaign_id", campaignId)
    .order("created_at");
  return (data ?? []) as BattleMap[];
}

export async function getBattleMap(id: string): Promise<BattleMap | null> {
  const { data } = await db.from("battle_maps").select("*").eq("id", id).maybeSingle();
  return (data ?? null) as BattleMap | null;
}

/** The map the DM is showing in one of these campaigns, if any. */
export async function findSharedMap(
  campaignIds: string[],
): Promise<{ id: string; campaign_id: string; rev: number } | null> {
  if (!campaignIds.length) return null;
  const { data } = await db
    .from("battle_maps")
    .select("id,campaign_id,rev")
    .in("campaign_id", campaignIds)
    .eq("shared", true)
    .limit(1);
  return (data?.[0] ?? null) as any;
}

export const MAX_BATTLE_MAP_BYTES = 15 * 1024 * 1024;

function readImageSize(file: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({ w: 0, h: 0 });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

export async function createBattleMap(
  campaignId: string,
  file: File,
  name: string,
  /** A grid that's already known (an imported UVTT map), instead of a guess. */
  grid?: { cellPx: number; cols: number; rows: number },
): Promise<{ error?: string; map?: BattleMap }> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type))
    return { error: "Use a JPG, PNG or WEBP picture." };
  if (file.size > MAX_BATTLE_MAP_BYTES) return { error: "The picture must be under 15 MB." };
  const { w, h } = await readImageSize(file);
  if (!w || !h) return { error: "That picture couldn't be opened." };
  if (w > 12000 || h > 12000)
    return { error: "The picture is too big. Keep it under 12000 pixels a side." };

  const cell = grid ? grid.cellPx : guessCellPx(w, h);
  const { cols, rows } = grid
    ? { cols: grid.cols, rows: grid.rows }
    : fitGrid({ widthPx: w, heightPx: h, cellPx: cell });
  const { data: row, error } = await db
    .from("battle_maps")
    .insert({
      campaign_id: campaignId,
      name: (name.trim() || file.name.replace(/\.[^.]+$/, "") || "Battle map").slice(0, 80),
      width_px: w,
      height_px: h,
      cell_px: cell,
      cols,
      rows,
      fog: fogToHex(newFog(cols, rows, false)),
    })
    .select("*")
    .single();
  if (error || !row) return { error: friendly(error, "Couldn't make the map.") };

  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${campaignId}/${row.id}/map-${Date.now()}.${ext}`;
  const up = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) {
    await db.from("battle_maps").delete().eq("id", row.id);
    return { error: friendly(up.error, "Upload failed.") };
  }
  const { data: done } = await db
    .from("battle_maps")
    .update({ image_path: path })
    .eq("id", row.id)
    .select("*")
    .single();
  return { map: (done ?? { ...row, image_path: path }) as BattleMap };
}

export async function updateBattleMap(
  id: string,
  patch: Partial<BattleMap>,
): Promise<string | null> {
  const { error } = await db.from("battle_maps").update(patch).eq("id", id);
  return error ? friendly(error, "Couldn't save.") : null;
}

export async function deleteBattleMap(map: BattleMap) {
  const paths = [map.image_path, map.player_image_path, objectsPath(map)].filter(
    Boolean,
  ) as string[];
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
  await db.from("battle_maps").delete().eq("id", map.id);
}

export async function shareBattleMap(id: string, on: boolean): Promise<string | null> {
  const { error } = await db.rpc("share_battle_map", { _map_id: id, _on: on });
  return error ? friendly(error, "Couldn't change who sees the map.") : null;
}

// ---------------------------------------------------------------- pictures

const urlCache = new Map<string, { url: string; until: number }>();

/** A short-lived link to a stored picture (the original for the DM, the fogged copy for players). */
export async function pictureUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const hit = urlCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  if (!data?.signedUrl) return null;
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The map picture couldn't be loaded."));
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

/**
 * Make the picture players download: the map with every hidden cell painted
 * black, at most 2048 px on its longest side. The original never leaves the DM.
 */
export async function buildPlayerPicture(
  map: BattleMap,
  fog: Uint8Array,
  img?: HTMLImageElement,
): Promise<Blob | null> {
  const url = img ? null : await pictureUrl(map.image_path);
  const pic = img ?? (url ? await loadImage(url) : null);
  if (!pic) return null;
  const scale = Math.min(1, 2048 / Math.max(map.width_px, map.height_px));
  const w = Math.max(1, Math.round(map.width_px * scale));
  const h = Math.max(1, Math.round(map.height_px * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(pic, 0, 0, w, h);
  if (map.fog_enabled) {
    ctx.fillStyle = "#000";
    const cell = map.cell_px * scale;
    const ox = map.offset_x * scale;
    const oy = map.offset_y * scale;
    // Everything outside the grid stays hidden too.
    const gw = map.cols * cell;
    const gh = map.rows * cell;
    ctx.fillRect(0, 0, w, oy);
    ctx.fillRect(0, oy + gh, w, h - oy - gh);
    ctx.fillRect(0, oy, ox, gh);
    ctx.fillRect(ox + gw, oy, w - ox - gw, gh);
    for (let y = 0; y < map.rows; y++) {
      let run = -1;
      for (let x = 0; x <= map.cols; x++) {
        const hidden = x < map.cols && !cellOpen(fog, map.cols, map.rows, x, y);
        if (hidden && run < 0) run = x;
        if (!hidden && run >= 0) {
          // Overlap by half a pixel so no seams show between cells.
          ctx.fillRect(
            Math.floor(ox + run * cell),
            Math.floor(oy + y * cell),
            Math.ceil((x - run) * cell) + 1,
            Math.ceil(cell) + 1,
          );
          run = -1;
        }
      }
    }
  }
  return (
    (await canvasToBlob(canvas, "image/webp", 0.82)) ??
    (await canvasToBlob(canvas, "image/jpeg", 0.85))
  );
}

/** Save the fog and replace the players' picture to match. */
export async function saveFog(
  map: BattleMap,
  fog: Uint8Array,
  img?: HTMLImageElement,
): Promise<{ error?: string; map?: BattleMap }> {
  const blob = map.image_path ? await buildPlayerPicture(map, fog, img).catch(() => null) : null;
  // A map with a picture needs a fresh players' picture to match the fog. Saving the fog
  // without it would leave players looking at the old picture: newly shown areas stay
  // black, and hidden-again areas stay visible to anyone who has the old link.
  if (map.image_path && !blob) {
    return { error: "Couldn't build the players' picture, so the fog wasn't saved. Try again." };
  }
  let newPath: string | null = map.player_image_path;
  if (blob) {
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    newPath = `${map.campaign_id}/${map.id}/view-${Date.now()}.${ext}`;
    const up = await supabase.storage
      .from(BUCKET)
      .upload(newPath, blob, { contentType: blob.type, upsert: false });
    if (up.error) return { error: friendly(up.error, "Couldn't save the players' picture.") };
  }
  const { data, error } = await db
    .from("battle_maps")
    .update({ fog: fogToHex(fog), player_image_path: newPath })
    .eq("id", map.id)
    .select("*")
    .single();
  if (error) return { error: friendly(error, "Couldn't save the fog.") };
  if (blob && map.player_image_path && map.player_image_path !== newPath) {
    await supabase.storage.from(BUCKET).remove([map.player_image_path]);
  }
  return { map: data as BattleMap };
}

export function mapFog(map: Pick<BattleMap, "fog" | "cols" | "rows">) {
  return fogFromHex(map.fog, map.cols, map.rows);
}

// ---------------------------------------------------------------- tokens, pins, marks (DM)

export async function listDmLayers(mapId: string) {
  const [t, p, m] = await Promise.all([
    db.from("battle_tokens").select("*").eq("map_id", mapId).order("created_at"),
    db.from("battle_pins").select("*").eq("map_id", mapId).order("created_at"),
    db.from("battle_marks").select("*").eq("map_id", mapId).order("created_at"),
  ]);
  return {
    tokens: (t.data ?? []) as BattleToken[],
    pins: (p.data ?? []) as BattlePin[],
    marks: (m.data ?? []) as BattleMark[],
  };
}

export async function addToken(
  map: BattleMap,
  t: Partial<BattleToken> & { name: string; x: number; y: number },
) {
  const { data, error } = await db
    .from("battle_tokens")
    .insert({ ...t, map_id: map.id, campaign_id: map.campaign_id })
    .select("*")
    .single();
  return {
    token: data as BattleToken | null,
    error: error ? friendly(error, "Couldn't add the token.") : null,
  };
}

export async function updateToken(id: string, patch: Partial<BattleToken>) {
  const { error } = await db.from("battle_tokens").update(patch).eq("id", id);
  return error ? friendly(error, "Couldn't save the token.") : null;
}

export async function deleteToken(id: string) {
  await db.from("battle_tokens").delete().eq("id", id);
}

/** Move a token. Works for the DM (any token) and for players (their own token). */
export async function moveToken(id: string, p: Pt) {
  const { error } = await db.rpc("move_battle_token", { _token_id: id, _x: p.x, _y: p.y });
  return error ? friendly(error, "Couldn't move the token.") : null;
}

export async function addPin(
  map: BattleMap,
  pin: Partial<BattlePin> & { x: number; y: number; title: string },
) {
  const { data, error } = await db
    .from("battle_pins")
    .insert({ ...pin, map_id: map.id, campaign_id: map.campaign_id })
    .select("*")
    .single();
  return {
    pin: data as BattlePin | null,
    error: error ? friendly(error, "Couldn't add the pin.") : null,
  };
}

export async function updatePin(id: string, patch: Partial<BattlePin>) {
  const { error } = await db.from("battle_pins").update(patch).eq("id", id);
  return error ? friendly(error, "Couldn't save the pin.") : null;
}

export async function deletePin(id: string) {
  await db.from("battle_pins").delete().eq("id", id);
}

/** DM drawing (can be DM-only). */
export async function addDmMark(map: BattleMap, mark: Omit<BattleMark, "id">) {
  const { data, error } = await db
    .from("battle_marks")
    .insert({ ...mark, map_id: map.id, campaign_id: map.campaign_id })
    .select("*")
    .single();
  return {
    mark: data as BattleMark | null,
    error: error ? friendly(error, "Couldn't save the drawing.") : null,
  };
}

/** Player drawing: always visible to the table. */
export async function addPlayerMark(
  mapId: string,
  mark: Pick<BattleMark, "kind" | "points" | "color" | "width" | "label">,
) {
  const { data, error } = await db.rpc("add_battle_mark", {
    _map_id: mapId,
    _kind: mark.kind,
    _points: mark.points,
    _color: mark.color,
    _width: mark.width,
    _label: mark.label,
  });
  return {
    id: (data as string | null) ?? null,
    error: error ? friendly(error, "Couldn't save the drawing.") : null,
  };
}

export async function removeMark(id: string) {
  const { error } = await db.rpc("remove_battle_mark", { _mark_id: id });
  return error ? friendly(error, "Couldn't remove the drawing.") : null;
}

export async function clearMarks(mapId: string) {
  await db.from("battle_marks").delete().eq("map_id", mapId);
}

// ---------------------------------------------------------------- players

export async function playerView(mapId: string): Promise<PlayerBattleView | null> {
  const [view, walls] = await Promise.all([
    db.rpc("player_battle_view", { _map_id: mapId }),
    db.rpc("player_sight_walls", { _map_id: mapId }),
  ]);
  if (view.error || !view.data) return null;
  const out = view.data as PlayerBattleView;
  // Before the database update this call doesn't exist yet: lights just aren't cut by walls.
  if (!walls.error && Array.isArray(walls.data)) out.sight_walls = walls.data;
  return out;
}

// ---------------------------------------------------------------- combat link

export type CombatantLite = {
  id: string;
  name: string;
  combatant_type: string;
  character_id: string | null;
  player_user_id: string | null;
  turn_order: number;
  color: string;
  is_defeated: boolean;
};

export async function activeCombat(
  campaignId: string,
): Promise<{ sessionId: string; turnIndex: number; combatants: CombatantLite[] } | null> {
  const { data: s } = await db
    .from("combat_sessions")
    .select("id,current_turn_index")
    .eq("campaign_id", campaignId)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(1);
  const session = s?.[0];
  if (!session) return null;
  const { data: c } = await db
    .from("combat_combatants")
    .select("id,name,combatant_type,character_id,player_user_id,turn_order,color,is_defeated")
    .eq("combat_session_id", session.id)
    .order("turn_order");
  return {
    sessionId: session.id,
    turnIndex: session.current_turn_index,
    combatants: (c ?? []) as CombatantLite[],
  };
}

/** name is the character's own name; label adds the player when two characters share a name. */
export type PartyMember = { user_id: string; character_id: string | null; name: string; label: string };

/** The DM's list of players and their characters (for "Add the party"). */
export async function partyMembers(campaignId: string): Promise<PartyMember[]> {
  const { data } = await db
    .from("party_status")
    .select("player_user_id,character_id,name")
    .eq("campaign_id", campaignId)
    .order("name");
  const rows = (data ?? []) as any[];
  const ids = Array.from(new Set(rows.map((m) => m.player_user_id).filter(Boolean)));
  const { data: profiles } = ids.length
    ? await db.from("user_profiles").select("user_id,display_name").in("user_id", ids)
    : { data: [] };
  const playerName = new Map<string, string>(((profiles ?? []) as any[]).map((p) => [p.user_id, p.display_name]));
  const labels = distinctNames(
    rows.map((m) => ({ key: m.player_user_id, name: m.name || "Adventurer", player: playerName.get(m.player_user_id) })),
  );
  return rows.map((m) => ({
    user_id: m.player_user_id,
    character_id: m.character_id,
    name: m.name || "Adventurer",
    label: labels[m.player_user_id] ?? (m.name || "Adventurer"),
  }));
}

export async function lorePages(
  campaignId: string,
): Promise<{ id: string; title: string; is_visible_to_players: boolean }[]> {
  const { data } = await db
    .from("lore_pages")
    .select("id,title,is_visible_to_players")
    .eq("campaign_id", campaignId)
    .order("title");
  return data ?? [];
}

// ---------------------------------------------------------------- round 2: doors, traps, stairs

/** Rows the server sends at most per request. */
const PAGE = 1000;

export async function listFeatures(mapId: string): Promise<BattleFeature[]> {
  // Imported maps can have thousands of walls, more than one request returns.
  const out: BattleFeature[] = [];
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data } = await db
      .from("battle_features")
      .select("*")
      .eq("map_id", mapId)
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    const rows = (data ?? []) as BattleFeature[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export async function addFeature(
  map: BattleMap,
  f: Partial<BattleFeature> & { kind: FeatureKind; x: number; y: number },
) {
  const { data, error } = await db
    .from("battle_features")
    .insert({ ...f, map_id: map.id, campaign_id: map.campaign_id })
    .select("*")
    .single();
  return {
    feature: data as BattleFeature | null,
    error: error ? friendly(error, "Couldn't add that.") : null,
  };
}

export async function updateFeature(id: string, patch: Partial<BattleFeature>) {
  const { error } = await db.from("battle_features").update(patch).eq("id", id);
  return error ? friendly(error, "Couldn't save.") : null;
}

export async function deleteFeature(id: string) {
  await db.from("battle_features").delete().eq("id", id);
}

/** Open or close a door. Players can't open a locked one. */
export async function toggleDoor(id: string): Promise<{ state?: DoorState; error?: string }> {
  const { data, error } = await db.rpc("toggle_battle_door", { _feature_id: id });
  if (error) return { error: friendly(error, "Couldn't move the door.") };
  return { state: data as DoorState };
}

// ---------------------------------------------------------------- round 2: ping

export async function pingMap(mapId: string, p: Pt, color: string) {
  const { error } = await db.rpc("ping_battle_map", {
    _map_id: mapId,
    _x: p.x,
    _y: p.y,
    _color: color,
  });
  return error ? friendly(error, "Couldn't ping.") : null;
}

// ---------------------------------------------------------------- round 2: maps built square by square

export async function getTiles(
  map: Pick<BattleMap, "id" | "cols" | "rows">,
): Promise<Uint8Array | null> {
  const { data } = await db
    .from("battle_map_tiles")
    .select("tiles")
    .eq("map_id", map.id)
    .maybeSingle();
  return tilesFromHex(data?.tiles ?? null, map.cols, map.rows);
}

/** Which of these maps were made in the Map Builder (they have squares saved). */
export async function listBuiltMapIds(mapIds: string[]): Promise<Set<string>> {
  if (!mapIds.length) return new Set();
  const { data } = await db.from("battle_map_tiles").select("map_id").in("map_id", mapIds);
  return new Set(((data ?? []) as { map_id: string }[]).map((r) => r.map_id));
}

export async function saveTiles(map: BattleMap, tiles: Uint8Array) {
  const { error } = await db
    .from("battle_map_tiles")
    .upsert({ map_id: map.id, campaign_id: map.campaign_id, tiles: tilesToHex(tiles) });
  return error ? friendly(error, "Couldn't save the squares.") : null;
}

/** Pixels a square for the picture of a built map, so it stays under 4096 px a side. */
export function builtCellPx(cols: number, rows: number) {
  return Math.max(16, Math.min(TILE_PX, Math.floor(4096 / Math.max(cols, rows))));
}

async function renderTiles(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  objects: MapObject[] = [],
): Promise<Blob | null> {
  const px = builtCellPx(cols, rows);
  const canvas = document.createElement("canvas");
  canvas.width = cols * px;
  canvas.height = rows * px;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawTiles(ctx, tiles, cols, rows, px);
  drawObjects(ctx, objects, px);
  return (
    (await canvasToBlob(canvas, "image/webp", 0.88)) ??
    (await canvasToBlob(canvas, "image/jpeg", 0.88))
  );
}

/** Make a new map built from squares instead of an uploaded picture. */
export async function createBuiltMap(
  campaignId: string,
  name: string,
  cols: number,
  rows: number,
  fill = 1,
  opts: {
    unit?: "ft" | "mi";
    feetPerCell?: number;
    tiles?: Uint8Array;
    objects?: MapObject[];
  } = {},
): Promise<{ error?: string; map?: BattleMap }> {
  cols = Math.max(4, Math.min(MAX_BUILD_SIDE, Math.round(cols)));
  rows = Math.max(4, Math.min(MAX_BUILD_SIDE, Math.round(rows)));
  const px = builtCellPx(cols, rows);
  const { data: row, error } = await db
    .from("battle_maps")
    .insert({
      campaign_id: campaignId,
      name: (name.trim() || "Built map").slice(0, 80),
      width_px: cols * px,
      height_px: rows * px,
      cell_px: px,
      cols,
      rows,
      fog: fogToHex(newFog(cols, rows, false)),
      ...(opts.unit === "mi" ? { unit: "mi" } : {}),
      ...(opts.feetPerCell ? { feet_per_cell: opts.feetPerCell } : {}),
    })
    .select("*")
    .single();
  if (error || !row) return { error: friendly(error, "Couldn't make the map.") };
  const tiles =
    opts.tiles && opts.tiles.length === cols * rows
      ? new Uint8Array(opts.tiles)
      : newTiles(cols, rows, fill);
  const err = await saveTiles(row as BattleMap, tiles);
  if (err) {
    await db.from("battle_maps").delete().eq("id", row.id);
    return { error: err };
  }
  if (opts.objects?.length) {
    const oe = await saveObjects(row as BattleMap, opts.objects);
    if (oe) return { error: oe, map: row as BattleMap };
  }
  return savePictureFromTiles(row as BattleMap, tiles, opts.objects ?? []);
}

// ---------------------------------------------------------------- Map Builder: objects on built maps

/**
 * Objects (houses, trees, campfires…) live in a small JSON file next to the
 * map's picture in the private bucket, so only the DM and co-DMs can read
 * them. Players only ever see them drawn into the fogged picture.
 */
export function objectsPath(map: Pick<BattleMap, "id" | "campaign_id">) {
  return `${map.campaign_id}/${map.id}/objects.json`;
}

export async function getObjects(
  map: Pick<BattleMap, "id" | "campaign_id" | "cols" | "rows">,
): Promise<MapObject[]> {
  const { data, error } = await supabase.storage.from(BUCKET).download(objectsPath(map));
  if (error || !data) return [];
  try {
    return parseObjects(JSON.parse(await data.text()), map.cols, map.rows);
  } catch {
    return [];
  }
}

export async function saveObjects(
  map: Pick<BattleMap, "id" | "campaign_id">,
  objects: MapObject[],
) {
  const blob = new Blob([objectsToJson(objects)], { type: "application/json" });
  const { error } = await supabase.storage.from(BUCKET).upload(objectsPath(map), blob, {
    contentType: "application/json",
    upsert: true,
    cacheControl: "0",
  });
  return error ? friendly(error, "Couldn't save the objects.") : null;
}

/** Walls the Map Builder made carry this DM note (the server blanks a wall's label). */
export const BUILDER_WALL_NOTE = "Made by the Map Builder from objects that block sight.";

/**
 * Objects marked "blocks sight" become hidden walls on a battle map, so fog
 * reveals and darkvision stop at houses, boulders and castle walls. The walls
 * the Map Builder made before are replaced; walls the DM drew stay.
 */
export async function syncObjectWalls(
  map: BattleMap,
  objects: MapObject[],
): Promise<string | null> {
  const { data: old, error: readErr } = await db
    .from("battle_features")
    .select("id,x,y,x2,y2")
    .eq("map_id", map.id)
    .eq("kind", "wall")
    .eq("dm_note", BUILDER_WALL_NOTE);
  if (readErr) return friendly(readErr, "Couldn't update the walls.");
  const want = map.unit === "mi" ? [] : solidWalls(objects, map.cols, map.rows);
  const key = (x: number, y: number, x2: number, y2: number) => `${x},${y},${x2},${y2}`;
  const wanted = new Set(want.map(([x, y, x2, y2]) => key(x, y, x2, y2)));
  const have = new Set<string>();
  const drop: string[] = [];
  for (const r of (old ?? []) as { id: string; x: number; y: number; x2: number; y2: number }[]) {
    const k = key(Number(r.x), Number(r.y), Number(r.x2), Number(r.y2));
    if (wanted.has(k) && !have.has(k)) have.add(k);
    else drop.push(r.id);
  }
  // Only what changed, so players' screens don't refresh for every wall again.
  for (let i = 0; i < drop.length; i += 200) {
    const { error } = await db
      .from("battle_features")
      .delete()
      .in("id", drop.slice(i, i + 200));
    if (error) return friendly(error, "Couldn't update the walls.");
  }
  const add = want
    .filter(([x, y, x2, y2]) => !have.has(key(x, y, x2, y2)))
    .map(([x, y, x2, y2]) => ({
      map_id: map.id,
      campaign_id: map.campaign_id,
      kind: "wall",
      x,
      y,
      x2,
      y2,
      dm_note: BUILDER_WALL_NOTE,
    }));
  for (let i = 0; i < add.length; i += 200) {
    const { error } = await db.from("battle_features").insert(add.slice(i, i + 200));
    if (error) return friendly(error, "Couldn't save the walls.");
  }
  return null;
}

/** Save everything the Map Builder changed: squares, objects, walls, then the picture. */
export async function saveBuiltMap(
  map: BattleMap,
  tiles: Uint8Array,
  objects: MapObject[],
): Promise<{ error?: string; map?: BattleMap }> {
  const te = await saveTiles(map, tiles);
  if (te) return { error: te };
  const oe = await saveObjects(map, objects);
  if (oe) return { error: oe };
  const we = await syncObjectWalls(map, objects);
  const res = await savePictureFromTiles(map, tiles, objects);
  if (res.error) return res;
  return we
    ? { error: `Map saved, but ${we.charAt(0).toLowerCase()}${we.slice(1)}`, map: res.map }
    : res;
}

/** A copy of a built map with its squares and objects (not its tokens, fog or notes). */
export async function copyBuiltMap(
  map: BattleMap,
  name?: string,
): Promise<{ error?: string; map?: BattleMap }> {
  const tiles = await getTiles(map);
  if (!tiles) return { error: "Only maps made in the Map Builder can be copied." };
  const objects = await getObjects(map);
  const res = await createBuiltMap(
    map.campaign_id,
    (name ?? `${map.name} (copy)`).slice(0, 80),
    map.cols,
    map.rows,
    1,
    { unit: map.unit, feetPerCell: map.feet_per_cell, tiles, objects },
  );
  if (res.map && objects.some((o) => o.solid)) await syncObjectWalls(res.map, objects);
  return res;
}

/** Draw the built map, store it as the map's picture, and rebuild the players' copy. */
export async function savePictureFromTiles(
  map: BattleMap,
  tiles: Uint8Array,
  objects: MapObject[] = [],
): Promise<{ error?: string; map?: BattleMap }> {
  const blob = await renderTiles(tiles, map.cols, map.rows, objects);
  if (!blob) return { error: "Couldn't draw the map." };
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${map.campaign_id}/${map.id}/built-${Date.now()}.${ext}`;
  const up = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) return { error: friendly(up.error, "Upload failed.") };
  const { data, error } = await db
    .from("battle_maps")
    .update({ image_path: path })
    .eq("id", map.id)
    .select("*")
    .single();
  if (error || !data) return { error: friendly(error, "Couldn't save the map.") };
  if (map.image_path && map.image_path !== path)
    await supabase.storage.from(BUCKET).remove([map.image_path]);
  const pic = await createImageBitmapSafe(blob);
  const res = await saveFog(data as BattleMap, mapFog(data as BattleMap), pic ?? undefined);
  return res.error ? { error: res.error, map: data as BattleMap } : { map: res.map };
}

async function createImageBitmapSafe(blob: Blob): Promise<HTMLImageElement | null> {
  try {
    const url = URL.createObjectURL(blob);
    const img = await loadImage(url);
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- round 3: replay

export async function listMoves(mapId: string): Promise<Move[]> {
  const { data } = await db
    .from("battle_moves")
    .select("id,token_id,x0,y0,x1,y1,round,at")
    .eq("map_id", mapId)
    .order("id", { ascending: true })
    .limit(3000);
  return ((data ?? []) as Move[]).map((m) => ({ ...m, id: Number(m.id) }));
}

export async function clearMoves(mapId: string) {
  const { error } = await db.from("battle_moves").delete().eq("map_id", mapId);
  return error ? friendly(error, "Couldn't clear the replay.") : null;
}

// ---------------------------------------------------------------- round 3: saved moments

export type BattleSnapshot = {
  id: string;
  map_id: string;
  name: string;
  fog: string;
  cols: number;
  rows: number;
  tokens: SnapToken[];
  features: SnapFeature[];
  lighting: Lighting;
  weather: Weather;
  created_at: string;
};

export async function listSnapshots(mapId: string): Promise<BattleSnapshot[]> {
  const { data } = await db
    .from("battle_snapshots")
    .select("*")
    .eq("map_id", mapId)
    .order("created_at", { ascending: false });
  return (data ?? []) as BattleSnapshot[];
}

export async function saveSnapshot(
  map: BattleMap,
  name: string,
  fog: Uint8Array,
  tokens: BattleToken[],
  features: BattleFeature[],
) {
  const { data, error } = await db
    .from("battle_snapshots")
    .insert({
      map_id: map.id,
      campaign_id: map.campaign_id,
      name: (name.trim() || "Saved moment").slice(0, 80),
      fog: fogToHex(fog),
      cols: map.cols,
      rows: map.rows,
      tokens: snapshotTokens(tokens),
      features: snapshotFeatures(features),
      lighting: map.lighting ?? "day",
      weather: map.weather ?? "none",
    })
    .select("*")
    .single();
  return {
    snapshot: data as BattleSnapshot | null,
    error: error ? friendly(error, "Couldn't save this moment.") : null,
  };
}

export async function deleteSnapshot(id: string) {
  await db.from("battle_snapshots").delete().eq("id", id);
}

/** Put the map back the way it was: fog, token spots, doors, light and weather. */
export async function restoreSnapshot(
  map: BattleMap,
  snap: BattleSnapshot,
  now: { tokens: BattleToken[]; features: BattleFeature[] },
  img?: HTMLImageElement,
): Promise<{ error?: string; map?: BattleMap }> {
  if (snap.cols !== map.cols || snap.rows !== map.rows)
    return { error: "The map's grid changed since this moment was saved, so it can't go back." };
  const ch = snapshotChanges(snap, now);
  for (const t of ch.tokens) {
    const err = await updateToken(t.id, { x: t.x, y: t.y, hidden: t.hidden });
    if (err) return { error: err };
  }
  for (const f of ch.features) {
    const err = await updateFeature(f.id, {
      state: f.state as DoorState | null,
      revealed: f.revealed,
    });
    if (err) return { error: err };
  }
  const { data, error } = await db
    .from("battle_maps")
    .update({ lighting: snap.lighting, weather: snap.weather })
    .eq("id", map.id)
    .select("*")
    .single();
  if (error || !data) return { error: friendly(error, "Couldn't restore.") };
  return saveFog(data as BattleMap, fogFromHex(snap.fog, map.cols, map.rows), img);
}

// ---------------------------------------------------------------- round 3: cut a handout from the map

export type CutMode = "players" | "all";

/**
 * Cut a box out of the map and file it as a map handout. "players" uses what the
 * players can see now (hidden squares black); "all" uses the DM's full picture.
 */
export async function cutHandout(
  map: BattleMap,
  a: Pt,
  b: Pt,
  opts: { title: string; mode: CutMode; show: boolean; fog: Uint8Array; img?: HTMLImageElement },
): Promise<{ error?: string; id?: string }> {
  const x0 = Math.max(0, Math.min(a.x, b.x));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(map.cols, Math.max(a.x, b.x));
  const y1 = Math.min(map.rows, Math.max(a.y, b.y));
  if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return { error: "Drag a bigger box." };
  let source: CanvasImageSource | null = null;
  let scale = 1;
  if (opts.mode === "players") {
    const blob = map.image_path ? await buildPlayerPicture(map, opts.fog, opts.img) : null;
    if (!blob) return { error: "Couldn't draw the map." };
    source = await createImageBitmapSafe(blob);
    scale = Math.min(1, 2048 / Math.max(map.width_px, map.height_px));
  } else {
    const url = opts.img ? null : await pictureUrl(map.image_path);
    source = opts.img ?? (url ? await loadImage(url).catch(() => null) : null);
  }
  if (!source) return { error: "Couldn't draw the map." };
  const sx = (map.offset_x + x0 * map.cell_px) * scale;
  const sy = (map.offset_y + y0 * map.cell_px) * scale;
  const sw = (x1 - x0) * map.cell_px * scale;
  const sh = (y1 - y0) * map.cell_px * scale;
  const k = Math.min(1, 1600 / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * k));
  canvas.height = Math.max(1, Math.round(sh * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) return { error: "Couldn't draw the map." };
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const blob =
    (await canvasToBlob(canvas, "image/webp", 0.86)) ??
    (await canvasToBlob(canvas, "image/jpeg", 0.86));
  if (!blob) return { error: "Couldn't draw the map." };
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${map.campaign_id}/${Date.now()}_map-cut.${ext}`;
  const up = await supabase.storage
    .from("handouts")
    .upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) return { error: friendly(up.error, "Upload failed.") };
  const { data, error } = await db
    .from("handouts")
    .insert({
      campaign_id: map.campaign_id,
      title: (opts.title.trim() || `Part of ${map.name}`).slice(0, 120),
      handout_type: "map",
      content: null,
      image_url: path,
      is_revealed: opts.show,
      revealed_at: opts.show ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error || !data) {
    await supabase.storage.from("handouts").remove([path]);
    return { error: friendly(error, "Couldn't save the handout.") };
  }
  return { id: data.id as string };
}

// ---------------------------------------------------------------- UVTT import (Dungeondraft and others)

/** Walls and doors that came from a UVTT file carry this DM note. */
export const UVTT_NOTE = "Imported from a Universal VTT file.";

/** Turn base64 into bytes a megabyte at a time, so a big picture never becomes one huge string twice. */
function base64ToBlob(b64: string, type: string): Blob {
  const parts: Uint8Array[] = [];
  const step = 1024 * 1024; // a multiple of 4
  for (let i = 0; i < b64.length; i += step) {
    const bin = atob(b64.slice(i, i + step));
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    parts.push(bytes);
  }
  return new Blob(parts as BlobPart[], { type });
}

async function decodeScaled(blob: Blob, w: number, h: number): Promise<CanvasImageSource | null> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
    } catch {
      try {
        return await createImageBitmap(blob);
      } catch {
        /* fall back to an <img> below */
      }
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } catch {
    return null;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Shrink the file's picture to the size Ember stores, as WEBP under the upload limit. */
async function shrinkPicture(m: UvttMap): Promise<{ blob?: Blob; cellPx?: number; error?: string }> {
  const { cellPx, widthPx, heightPx } = storedSize(m.cols, m.rows, m.pixelsPerGrid);
  const src = await decodeScaled(base64ToBlob(m.imageBase64, m.imageType), widthPx, heightPx);
  if (!src) return { error: "The map picture inside the file couldn't be opened on this device." };
  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { error: "This device can't resize the map picture. Try on a laptop." };
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, widthPx, heightPx);
  if ("close" in src && typeof src.close === "function") src.close();
  for (const q of [0.85, 0.75, 0.65, 0.5]) {
    const b =
      (await canvasToBlob(canvas, "image/webp", q)) ?? (await canvasToBlob(canvas, "image/jpeg", q));
    if (b && b.size <= MAX_BATTLE_MAP_BYTES) return { blob: b, cellPx };
  }
  return { error: "The map picture is still too big after shrinking. Export it at a lower Grid PPI." };
}

export type UvttStep = "reading" | "picture" | "saving" | "walls" | "done";

/**
 * Make a battle map from a Universal VTT file: the picture (shrunk to fit),
 * the grid lined up exactly, walls and doors placed, and the light guessed.
 * Everything runs on the DM's device; the raw file is never uploaded.
 */
export async function importUvttMap(
  campaignId: string,
  file: File,
  name: string,
  onStep?: (s: UvttStep) => void,
): Promise<{ error?: string; map?: BattleMap; summary?: string; notes?: string[] }> {
  if (file.size > MAX_UVTT_BYTES)
    return { error: "That file is over 150 MB. Export it at a lower Grid PPI and try again." };
  onStep?.("reading");
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { error: "That file couldn't be opened on this device. Try on a laptop." };
  }
  const parsed = parseUvtt(text);
  text = "";
  if (!parsed.map) return { error: parsed.error ?? "That file couldn't be read." };
  const m = parsed.map;

  onStep?.("picture");
  const pic = await shrinkPicture(m);
  if (!pic.blob || !pic.cellPx) return { error: pic.error ?? "The map picture couldn't be made." };
  m.imageBase64 = "";

  onStep?.("saving");
  const ext = pic.blob.type === "image/webp" ? "webp" : "jpg";
  const base = file.name.replace(/\.[^.]+$/, "") || "Imported map";
  const made = await createBattleMap(
    campaignId,
    new File([pic.blob], `${base}.${ext}`, { type: pic.blob.type }),
    name || base,
    { cellPx: pic.cellPx, cols: m.cols, rows: m.rows },
  );
  if (made.error || !made.map) return { error: made.error ?? "Couldn't make the map." };
  const map = made.map;

  onStep?.("walls");
  const rows = [
    ...m.walls.map(([x, y, x2, y2]) => ({ kind: "wall", x, y, x2, y2 })),
    ...m.doors.map((d) => ({
      kind: "door",
      x: d.x,
      y: d.y,
      x2: d.x2,
      y2: d.y2,
      state: d.closed ? "closed" : "open",
    })),
  ].map((r) => ({ ...r, map_id: map.id, campaign_id: map.campaign_id, dm_note: UVTT_NOTE }));
  let wallError: string | null = null;
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await db.from("battle_features").insert(rows.slice(i, i + 200));
    if (error) {
      wallError = friendly(error, "Couldn't save the walls.");
      break;
    }
  }

  const lighting = suggestLighting(m);
  let saved = map;
  if (lighting !== "day") {
    const err = await updateBattleMap(map.id, { lighting });
    if (!err) saved = { ...map, lighting };
  }
  onStep?.("done");

  const summary =
    `${map.name}: ${m.cols} × ${m.rows} squares, ${m.walls.length} walls, ${m.doors.length} doors` +
    (lighting === "day" ? "." : `, light set to ${lighting}.`);
  if (wallError)
    return {
      error: `The map was saved, but some walls and doors didn't: ${wallError}`,
      map: saved,
      summary,
      notes: m.notes,
    };
  return { map: saved, summary, notes: m.notes };
}
