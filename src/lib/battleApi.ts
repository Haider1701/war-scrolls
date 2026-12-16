import { supabase } from "@/integrations/supabase/client";
import { fitGrid, fogFromHex, fogToHex, guessCellPx, newFog, cellOpen, type Pt } from "./battleMap";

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
  created_at: string;
  updated_at: string;
};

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

export type PlayerBattleView = {
  map: Omit<BattleMap, "image_path" | "shared" | "created_at" | "updated_at" | "campaign_id"> & {
    campaign_id: string;
  };
  active_combatant_id: string | null;
  tokens: BattleToken[];
  pins: BattlePin[];
  marks: BattleMark[];
};

function friendly(err: { message?: string } | null | undefined, fallback: string) {
  const m = err?.message ?? "";
  if (/row-level security|permission denied/i.test(m))
    return "Only this campaign's DM can do that.";
  if (/off the map/i.test(m)) return "That spot is off the map.";
  if (/own token/i.test(m)) return "You can only move your own token while the DM allows it.";
  if (/200 drawings/i.test(m)) return "You have 200 drawings on this map. Remove some first.";
  if (/battle_maps_one_shared/i.test(m)) return "Another map is already showing. Try again.";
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
): Promise<{ error?: string; map?: BattleMap }> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type))
    return { error: "Use a JPG, PNG or WEBP picture." };
  if (file.size > MAX_BATTLE_MAP_BYTES) return { error: "The picture must be under 15 MB." };
  const { w, h } = await readImageSize(file);
  if (!w || !h) return { error: "That picture couldn't be opened." };
  if (w > 12000 || h > 12000)
    return { error: "The picture is too big. Keep it under 12000 pixels a side." };

  const cell = guessCellPx(w, h);
  const { cols, rows } = fitGrid({ widthPx: w, heightPx: h, cellPx: cell });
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
  const paths = [map.image_path, map.player_image_path].filter(Boolean) as string[];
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
  const { data, error } = await db.rpc("player_battle_view", { _map_id: mapId });
  if (error || !data) return null;
  return data as PlayerBattleView;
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

export type PartyMember = { user_id: string; character_id: string | null; name: string };

/** The DM's list of players and their characters (for "Add the party"). */
export async function partyMembers(campaignId: string): Promise<PartyMember[]> {
  const { data } = await db
    .from("party_status")
    .select("player_user_id,character_id,name")
    .eq("campaign_id", campaignId)
    .order("name");
  return (data ?? []).map((m: any) => ({
    user_id: m.player_user_id,
    character_id: m.character_id,
    name: m.name || "Adventurer",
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
