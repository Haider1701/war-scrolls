/**
 * The Map Builder: its own page in the DM dashboard, away from the live game.
 * The DM makes battle maps and world maps square by square, drops houses,
 * trees, campfires and the rest on them, and saves. Saved maps show up in the
 * Battle Map and the live table, where one tap shows a map to the players.
 *
 * Players never load anything from here: saving turns the squares and objects
 * into the same picture (with fog painted on) that every map already uses.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  copyBuiltMap,
  createBattleMap,
  createBuiltMap,
  deleteBattleMap,
  getObjects,
  getTiles,
  importUvttMap,
  listBattleMaps,
  listBuiltMapIds,
  pictureUrl,
  saveBuiltMap,
  shareBattleMap,
  updateBattleMap,
  type BattleMap,
  type UvttStep,
} from "@/lib/battleApi";
import { isUvttName, MAX_IMPORT_WALLS, UVTT_EXTENSIONS } from "@/lib/uvtt";
import {
  drawTiles,
  fillTilesRect,
  MAX_BUILD_SIDE,
  paintTiles,
  TILE_GROUPS,
  TILE_TYPES,
  tileById,
  tileGroup,
} from "@/lib/battleTiles";
import {
  drawObjectPreview,
  drawObjects,
  fitObject,
  footprint,
  makeObject,
  MAX_OBJECT_SIDE,
  MAX_OBJECTS,
  newObjectId,
  OBJECT_CATEGORIES,
  objectAt,
  objectDef,
  searchObjects,
  type MapObject,
  type ObjectCategory,
  type ObjectDef,
} from "@/lib/mapObjects";
import { ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, CopyIcon, Redo2Icon, Undo2Icon, EyeIcon, EyeOffIcon, ImageIcon, MapIcon, PencilIcon, PlayIcon, PlusIcon, RotateCwIcon, SaveIcon, SwordsIcon, Trash2Icon, WrenchIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

type Props = {
  campaignId: string;
  /** Opens the Battle Map with this map picked. */
  onUseInGame?: (mapId: string) => void;
};

type Tool = "pan" | "paint" | "box" | "place" | "select" | "erase";

const TOOLS: { id: Tool; icon: string; label: string; help: string }[] = [
  {
    id: "select",
    icon: "👆",
    label: "Pick",
    help: "Tap an object to change it. Drag it to move it. Drag empty ground to look around.",
  },
  {
    id: "place",
    icon: "🏠",
    label: "Place",
    help: "Tap the map to drop the chosen object. Tap a placed object to pick it and drag it to move it; tap it again to drop the new object on top. Drag empty ground to look around.",
  },
  {
    id: "paint",
    icon: "🖌️",
    label: "Paint",
    help: "Paint squares with the chosen ground. To look around, drag with the right mouse button or hold Space.",
  },
  {
    id: "box",
    icon: "▦",
    label: "Fill box",
    help: "Drag a box to fill it with the chosen ground. To look around, drag with the right mouse button or hold Space.",
  },
  {
    id: "erase",
    icon: "🧽",
    label: "Remove",
    help: "Tap an object to take it off the map. Drag empty ground to look around.",
  },
  { id: "pan", icon: "✋", label: "Look around", help: "Drag to move around the map." },
];

type Snapshot = { tiles: Uint8Array; objects: MapObject[] };
const HISTORY = 60;

// Little pictures for the object library, drawn once.
const thumbCache = new Map<string, string>();
function thumb(def: ObjectDef): string {
  const hit = thumbCache.get(def.id);
  if (hit) return hit;
  if (typeof document === "undefined") return "";
  const size = 96;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  const px = (size - 6) / Math.max(def.w, def.h);
  ctx.translate(size / 2, size / 2);
  try {
    drawObjectPreview(ctx, def, def.w * px, def.h * px);
  } catch {
    /* a broken drawing just shows an empty box */
  }
  const url = c.toDataURL();
  thumbCache.set(def.id, url);
  return url;
}

function cellPxFor(cols: number, rows: number, zoom: number) {
  const base = Math.max(14, Math.min(40, Math.floor(1600 / Math.max(cols, rows))));
  // Browsers can't draw canvases much past 8000 px a side.
  return Math.max(6, Math.min(Math.floor(8000 / Math.max(cols, rows)), Math.round(base * zoom)));
}

export function MapBuilder({ campaignId, onUseInGame }: Props) {
  const [maps, setMaps] = useState<BattleMap[]>([]);
  const [built, setBuilt] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<BattleMap | null>(null);

  const say = useCallback((text: string, bad = false) => setMsg({ text, bad }), []);

  const load = useCallback(async () => {
    const list = await listBattleMaps(campaignId);
    setMaps(list);
    setBuilt(await listBuiltMapIds(list.map((m) => m.id)));
    setLoading(false);
  }, [campaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (editing) {
    return (
      <Editor
        key={editing.id}
        map={editing}
        onClose={(changed) => {
          setEditing(null);
          if (changed) setMaps((list) => list.map((m) => (m.id === changed.id ? changed : m)));
          void load();
        }}
        onUseInGame={onUseInGame}
      />
    );
  }

  return (
    <MapList
      campaignId={campaignId}
      maps={maps}
      built={built}
      loading={loading}
      busy={busy}
      setBusy={setBusy}
      msg={msg}
      say={say}
      reload={load}
      onEdit={setEditing}
      onUseInGame={onUseInGame}
    />
  );
}


// ---------------------------------------------------------------- saved maps

const UVTT_STEP_LABEL: Record<UvttStep, string> = {
  reading: "Reading the file…",
  picture: "Shrinking the picture…",
  saving: "Saving the map…",
  walls: "Placing walls and doors…",
  done: "Done",
};

function MapList(props: {
  campaignId: string;
  maps: BattleMap[];
  built: Set<string>;
  loading: boolean;
  busy: boolean;
  setBusy: (b: boolean) => void;
  msg: { text: string; bad?: boolean } | null;
  say: (text: string, bad?: boolean) => void;
  reload: () => Promise<void>;
  onEdit: (m: BattleMap) => void;
  onUseInGame?: (mapId: string) => void;
}) {
  const { campaignId, maps, built, loading, busy, setBusy, msg, say, reload, onEdit } = props;
  const [showNew, setShowNew] = useState(false);
  const [draft, setDraft] = useState({
    name: "",
    kind: "battle" as "battle" | "world",
    cols: 30,
    rows: 20,
    fill: 4,
  });
  const [showUpload, setShowUpload] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [showImport, setShowImport] = useState(false);
  const [importName, setImportName] = useState("");
  const [importStep, setImportStep] = useState<UvttStep | null>(null);
  const [importNotes, setImportNotes] = useState<string[]>([]);
  const uvttRef = useRef<HTMLInputElement>(null);

  async function make() {
    setBusy(true);
    const res = await createBuiltMap(
      campaignId,
      draft.name || (draft.kind === "world" ? "World map" : "Battle map"),
      draft.cols,
      draft.rows,
      draft.fill,
      {
        unit: draft.kind === "world" ? "mi" : "ft",
      },
    );
    setBusy(false);
    if (res.error || !res.map) return say(res.error ?? "Couldn't make the map.", true);
    setShowNew(false);
    setDraft((d) => ({ ...d, name: "" }));
    await reload();
    onEdit(res.map);
  }

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return say("Pick a picture first.", true);
    setBusy(true);
    const res = await createBattleMap(
      campaignId,
      file,
      uploadName || file.name.replace(/\.[^.]+$/, ""),
    );
    setBusy(false);
    if (res.error) return say(res.error, true);
    setShowUpload(false);
    setUploadName("");
    say("Picture map saved. Open it in the Battle Map to line up the grid.");
    await reload();
  }

  async function importUvtt() {
    const file = uvttRef.current?.files?.[0];
    if (!file) return say("Pick a Dungeondraft (.dd2vtt) or other UVTT file first.", true);
    if (!isUvttName(file.name))
      return say(`That isn't a UVTT file. Use one ending in ${UVTT_EXTENSIONS.join(", ")}.`, true);
    setBusy(true);
    setImportNotes([]);
    const res = await importUvttMap(campaignId, file, importName.trim(), setImportStep);
    setBusy(false);
    setImportStep(null);
    if (res.error && !res.map) return say(res.error, true);
    setImportNotes(res.notes ?? []);
    if (uvttRef.current) uvttRef.current.value = "";
    setImportName("");
    if (res.error) say(res.error, true);
    else
      say(
        `Imported ${res.summary ?? "the map"} The grid is already lined up. Open it in the Battle Map to place tokens.`,
      );
    await reload();
  }

  async function act(fn: () => Promise<string | null | undefined>, ok: string) {
    setBusy(true);
    const err = await fn();
    setBusy(false);
    if (err) say(err, true);
    else say(ok);
    await reload();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="j-h text-xl mr-auto"><WrenchIcon aria-hidden="true" className="j-ico" /> Map Builder</h2>
        <button className="j-btn !py-1 !px-3 text-sm" onClick={() => setShowNew((v) => !v)}>
          <PlusIcon aria-hidden="true" className="j-ico" /> Build a new map
        </button>
        <button
          className="j-btn j-btn-ghost !py-1 !px-3 text-sm"
          onClick={() => setShowUpload((v) => !v)}
        >
          <ImageIcon aria-hidden="true" className="j-ico" /> Upload a picture
        </button>
        <button
          className="j-btn j-btn-ghost !py-1 !px-3 text-sm"
          onClick={() => setShowImport((v) => !v)}
          aria-expanded={showImport}
        >
          <MapIcon aria-hidden="true" className="j-ico" /> Import Dungeondraft (UVTT)
        </button>
      </div>
      <p className="text-sm text-[var(--color-muted)]">
        Make battle maps and world maps here, before the game. Saved maps show up in the Battle Map
        and the live table, ready to show your players.
      </p>

      {msg && (
        <div
          role="status"
          className={`text-sm ${msg.bad ? "text-red-300" : "text-[var(--color-flame)]"}`}
        >
          {msg.text}
        </div>
      )}

      {showNew && (
        <div className="j-card space-y-2">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kind of map">
            {(
              [
                ["battle", "⚔️ Battle map", "Squares of 5 feet. Houses and walls can block sight."],
                ["world", "🗺️ World map", "Squares of miles, for travel. Mountains, towns, ports."],
              ] as const
            ).map(([id, label, help]) => (
              <button
                key={id}
                role="radio"
                aria-checked={draft.kind === id}
                className="j-chip flex-col items-start text-left !py-2 flex-1 min-w-[12rem]"
                aria-pressed={draft.kind === id}
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    kind: id,
                    fill: id === "world" ? 7 : 4,
                    cols: id === "world" ? 50 : 30,
                    rows: id === "world" ? 36 : 20,
                  }))
                }
              >
                <div className="text-sm"><GlyphLabel text={label} /></div>
                <div className="text-xs text-[var(--color-muted)]">{help}</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="block text-xs text-[var(--color-muted)] col-span-2 sm:col-span-1">
              Name
              <input
                className="j-input mt-1"
                value={draft.name}
                maxLength={80}
                placeholder={
                  draft.kind === "world" ? "e.g. The Ember Coast" : "e.g. Crossroads tavern"
                }
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              Squares across
              <input
                type="number"
                className="j-input mt-1"
                min={4}
                max={MAX_BUILD_SIDE}
                value={draft.cols}
                onChange={(e) => setDraft((d) => ({ ...d, cols: Number(e.target.value) }))}
              />
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              Squares down
              <input
                type="number"
                className="j-input mt-1"
                min={4}
                max={MAX_BUILD_SIDE}
                value={draft.rows}
                onChange={(e) => setDraft((d) => ({ ...d, rows: Number(e.target.value) }))}
              />
            </label>
            <label className="block text-xs text-[var(--color-muted)]">
              Start as
              <select
                className="j-input mt-1"
                value={draft.fill}
                onChange={(e) => setDraft((d) => ({ ...d, fill: Number(e.target.value) }))}
              >
                {TILE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="j-btn !py-1 text-sm" disabled={busy} onClick={() => void make()}>
            {busy ? "Making the map…" : "Make it and start building"}
          </button>
          <div className="text-xs text-[var(--color-muted)]">
            Up to {MAX_BUILD_SIDE} × {MAX_BUILD_SIDE} squares.
          </div>
        </div>
      )}

      {showUpload && (
        <div className="j-card space-y-2">
          <div className="text-sm">
            Already have a map picture? Upload it (JPG, PNG or WEBP, under 15 MB). Players only ever
            get a copy with the hidden parts blacked out.
          </div>
          <input
            className="j-input"
            placeholder="Name"
            maxLength={80}
            value={uploadName}
            onChange={(e) => setUploadName(e.target.value)}
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="text-sm"
          />
          <button className="j-btn !py-1 text-sm" disabled={busy} onClick={() => void upload()}>
            {busy ? "Uploading…" : "Upload"}
          </button>
        </div>
      )}

      {showImport && (
        <div className="j-card space-y-2">
          <div className="text-sm">
            Bring in a map from Dungeondraft (.dd2vtt), DungeonFog (.df2vtt) or any Universal VTT
            file. The grid lines up by itself, and its walls and doors are placed so fog and
            darkvision stop at them.
          </div>
          <ul className="text-xs text-[var(--color-muted)] list-disc pl-5 space-y-0.5">
            <li>In Dungeondraft, export as Universal VTT with the grid and lighting turned off.</li>
            <li>A Grid PPI of about 100 to 140 keeps the file small. Big pictures are shrunk to fit.</li>
            <li>
              Up to 200 squares a side and {MAX_IMPORT_WALLS.toLocaleString()} wall pieces. Large
              files work best on a laptop.
            </li>
          </ul>
          <input
            className="j-input"
            placeholder="Name (optional)"
            maxLength={80}
            value={importName}
            onChange={(e) => setImportName(e.target.value)}
          />
          <input
            ref={uvttRef}
            type="file"
            className="text-sm"
            aria-label="Universal VTT file"
          />
          <button className="j-btn !py-1 text-sm" disabled={busy} onClick={() => void importUvtt()}>
            {importStep ? UVTT_STEP_LABEL[importStep] : busy ? "Working…" : "Import"}
          </button>
          {importNotes.length > 0 && (
            <ul className="text-xs text-[var(--color-muted)] list-disc pl-5 space-y-0.5" role="status">
              {importNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-[var(--color-muted)]">Loading your maps…</div>
      ) : maps.length === 0 ? (
        <div className="j-card text-sm">
          No maps yet. Tap <b>Build a new map</b> to make your first one.
        </div>
      ) : (
        <ul className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {maps.map((m) => (
            <MapCard
              key={m.id}
              map={m}
              isBuilt={built.has(m.id)}
              busy={busy}
              onEdit={() => onEdit(m)}
              onCopy={() =>
                void act(async () => (await copyBuiltMap(m)).error, `Made a copy of ${m.name}.`)
              }
              onRename={(name) => void act(() => updateBattleMap(m.id, { name }), "Renamed.")}
              onDelete={() =>
                void act(async () => {
                  await deleteBattleMap(m);
                  return null;
                }, `Deleted ${m.name}.`)
              }
              onShow={() =>
                void act(
                  () => shareBattleMap(m.id, !m.shared),
                  m.shared ? `Players no longer see ${m.name}.` : `Players now see ${m.name}.`,
                )
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function MapCard({
  map,
  isBuilt,
  busy,
  onEdit,
  onCopy,
  onRename,
  onDelete,
  onShow,
}: {
  map: BattleMap;
  isBuilt: boolean;
  busy: boolean;
  onEdit: () => void;
  onCopy: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onShow: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void pictureUrl(map.image_path).then((u) => live && setSrc(u));
    return () => {
      live = false;
    };
  }, [map.image_path]);
  const world = map.unit === "mi";
  return (
    <li className="j-card !p-2 space-y-2">
      <button
        className="block w-full aspect-video rounded overflow-hidden bg-black/40"
        onClick={isBuilt ? onEdit : undefined}
        aria-label={isBuilt ? `Edit ${map.name}` : map.name}
        disabled={!isBuilt}
      >
        {src ? (
          <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <span className="text-xs text-[var(--color-muted)]">No picture yet</span>
        )}
      </button>
      <div className="flex items-center gap-2">
        <div className="mr-auto min-w-0">
          <div className="truncate font-semibold">{map.name}</div>
          <div className="text-xs text-[var(--color-muted)]">
            {world ? <><MapIcon aria-hidden="true" className="j-ico" /> World map</> : <><SwordsIcon aria-hidden="true" className="j-ico" /> Battle map</>} · {map.cols} × {map.rows}
            {isBuilt ? "" : " · picture"}
            {map.shared ? <> · <EyeIcon aria-hidden="true" className="j-ico" /> players see it</> : ""}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {isBuilt && (
          <button className="j-btn !py-1 !px-2 text-xs" disabled={busy} onClick={onEdit}>
            <PencilIcon aria-hidden="true" className="j-ico" /> Edit
          </button>
        )}
        <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" disabled={busy} onClick={onShow}>
          {map.shared ? <><EyeOffIcon aria-hidden="true" className="j-ico" /> Hide from players</> : <><EyeIcon aria-hidden="true" className="j-ico" /> Show to players</>}
        </button>
        {isBuilt && (
          <button
            className="j-btn j-btn-ghost !py-1 !px-2 text-xs"
            disabled={busy}
            onClick={onCopy}
          >
            <CopyIcon aria-hidden="true" className="j-ico" /> Copy
          </button>
        )}
        <button
          className="j-btn j-btn-ghost !py-1 !px-2 text-xs"
          disabled={busy}
          onClick={() => {
            const name = window.prompt("New name for this map", map.name)?.trim();
            if (name) onRename(name.slice(0, 80));
          }}
        >
          Rename
        </button>
        <button
          className="j-btn j-btn-ghost !py-1 !px-2 text-xs"
          disabled={busy}
          onClick={() => {
            if (
              window.confirm(
                `Delete "${map.name}"? Its tokens, fog and notes go too. This can't be undone.`,
              )
            )
              onDelete();
          }}
        >
          <Trash2Icon aria-hidden="true" className="j-ico" /> Delete
        </button>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- the editor

function Editor({
  map: startMap,
  onClose,
  onUseInGame,
}: {
  map: BattleMap;
  onClose: (changed: BattleMap | null) => void;
  onUseInGame?: (mapId: string) => void;
}) {
  const [map, setMap] = useState(startMap);
  const { cols, rows } = map;
  const world = map.unit === "mi";
  const [tiles, setTiles] = useState<Uint8Array | null>(null);
  const [objects, setObjects] = useState<MapObject[]>([]);
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [tool, setTool] = useState<Tool>("place");
  const [ground, setGround] = useState(world ? 4 : 1);
  const [brush, setBrush] = useState(1);
  const [kind, setKind] = useState(world ? "w_mountain" : "house");
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panel, setPanel] = useState<"objects" | "ground" | "map">("objects");
  const [category, setCategory] = useState<ObjectCategory | "all">(world ? "world" : "buildings");
  const [query, setQuery] = useState("");
  const [box, setBox] = useState<{
    a: { x: number; y: number };
    b: { x: number; y: number };
  } | null>(null);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);

  // The latest squares, so a fast brush stroke never paints over an older copy.
  const tilesRef = useRef<Uint8Array | null>(null);
  tilesRef.current = tiles;
  const groundRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<
    | { mode: "paint"; last: { x: number; y: number } }
    | { mode: "box"; a: { x: number; y: number } }
    | {
        mode: "move";
        id: string;
        dx: number;
        dy: number;
        moved: boolean;
        /** A tap (no drag) on the already-picked object drops the chosen one on top. */
        tapPlaces?: boolean;
        at?: { x: number; y: number };
      }
    | {
        mode: "pan";
        sx: number;
        sy: number;
        left: number;
        top: number;
        moved: boolean;
        /** What a tap (no drag) on empty ground does. */
        tap?: { place: { x: number; y: number } } | { clear: true };
      }
    | null
  >(null);
  // Holding Space turns any tool into "look around" for a moment.
  const spaceHeld = useRef(false);
  const [panning, setPanning] = useState(false);

  const px = cellPxFor(cols, rows, zoom);
  const sel = objects.find((o) => o.id === selected) ?? null;

  useEffect(() => {
    let live = true;
    void (async () => {
      const [t, o] = await Promise.all([getTiles(map), getObjects(map)]);
      if (!live) return;
      setTiles(t);
      setObjects(o);
      setReady(true);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id]);

  // Warn before leaving the page with changes not saved.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const remember = useCallback(() => {
    if (!tiles) return;
    setPast((p) => [...p.slice(-(HISTORY - 1)), { tiles: new Uint8Array(tiles), objects }]);
    setFuture([]);
    setDirty(true);
  }, [tiles, objects]);

  function undo() {
    if (!past.length || !tiles) return;
    const prev = past[past.length - 1];
    setFuture((f) => [{ tiles: new Uint8Array(tiles), objects }, ...f].slice(0, HISTORY));
    setPast((p) => p.slice(0, -1));
    setTiles(prev.tiles);
    setObjects(prev.objects);
    setDirty(true);
  }
  function redo() {
    if (!future.length || !tiles) return;
    const next = future[0];
    setPast((p) => [...p, { tiles: new Uint8Array(tiles), objects }].slice(-HISTORY));
    setFuture((f) => f.slice(1));
    setTiles(next.tiles);
    setObjects(next.objects);
    setDirty(true);
  }

  // ---- drawing
  useEffect(() => {
    const c = groundRef.current;
    if (!c || !tiles) return;
    const id = requestAnimationFrame(() => {
      c.width = cols * px;
      c.height = rows * px;
      const ctx = c.getContext("2d");
      if (ctx) drawTiles(ctx, tiles, cols, rows, px);
    });
    return () => cancelAnimationFrame(id);
  }, [tiles, cols, rows, px]);

  useEffect(() => {
    const c = topRef.current;
    if (!c) return;
    const id = requestAnimationFrame(() => {
      c.width = cols * px;
      c.height = rows * px;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      drawObjects(ctx, objects, px);
      // grid
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= cols; x++) {
        ctx.moveTo(x * px + 0.5, 0);
        ctx.lineTo(x * px + 0.5, rows * px);
      }
      for (let y = 0; y <= rows; y++) {
        ctx.moveTo(0, y * px + 0.5);
        ctx.lineTo(cols * px, y * px + 0.5);
      }
      ctx.stroke();
      if (sel) {
        const fp = footprint(sel);
        ctx.strokeStyle = "#ff6a00";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(sel.x * px + 1.5, sel.y * px + 1.5, fp.w * px - 3, fp.h * px - 3);
        ctx.setLineDash([]);
      }
      if (box) {
        const x0 = Math.floor(Math.min(box.a.x, box.b.x));
        const y0 = Math.floor(Math.min(box.a.y, box.b.y));
        const x1 = Math.ceil(Math.max(box.a.x, box.b.x));
        const y1 = Math.ceil(Math.max(box.a.y, box.b.y));
        ctx.fillStyle = tileById(ground).color + "99";
        ctx.fillRect(x0 * px, y0 * px, (x1 - x0) * px, (y1 - y0) * px);
        ctx.strokeStyle = "#ff6a00";
        ctx.lineWidth = 2;
        ctx.strokeRect(x0 * px + 1, y0 * px + 1, (x1 - x0) * px - 2, (y1 - y0) * px - 2);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [objects, sel, box, cols, rows, px, ground]);

  // ---- pointer
  function cell(e: React.PointerEvent) {
    const r = topRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(cols - 0.001, ((e.clientX - r.left) / r.width) * cols)),
      y: Math.max(0, Math.min(rows - 0.001, ((e.clientY - r.top) / r.height) * rows)),
    };
  }

  function startPan(
    e: React.PointerEvent,
    tap?: { place: { x: number; y: number } } | { clear: true },
  ) {
    const s = scrollRef.current!;
    drag.current = {
      mode: "pan",
      sx: e.clientX,
      sy: e.clientY,
      left: s.scrollLeft,
      top: s.scrollTop,
      moved: !tap,
      tap,
    };
    if (!tap) setPanning(true);
  }

  function placeAt(p: { x: number; y: number }) {
    if (objects.length >= MAX_OBJECTS) {
      setMsg({ text: `A map can hold up to ${MAX_OBJECTS} objects.`, bad: true });
      return;
    }
    const o = makeObject(kind, p, cols, rows);
    if (!o) return;
    if (world) o.solid = false;
    remember();
    setObjects((list) => [...list, o]);
    setSelected(o.id);
  }

  function onDown(e: React.PointerEvent) {
    if (!tiles || busy) return;
    const p = cell(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    // Right or middle mouse button, Space held, or the hand tool: move around the map.
    if (tool === "pan" || e.button === 1 || e.button === 2 || spaceHeld.current) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (tool === "paint") {
      remember();
      const next = new Uint8Array(tiles);
      paintTiles(next, cols, rows, p, brush / 2, ground);
      tilesRef.current = next;
      setTiles(next);
      drag.current = { mode: "paint", last: p };
      return;
    }
    if (tool === "box") {
      drag.current = { mode: "box", a: p };
      setBox({ a: p, b: p });
      return;
    }
    const hit = objectAt(objects, p);
    if (tool === "erase") {
      if (hit) {
        remember();
        setObjects((list) => list.filter((o) => o.id !== hit.id));
        if (selected === hit.id) setSelected(null);
      } else startPan(e, { clear: true });
      return;
    }
    if (tool === "place") {
      if (hit) {
        // Tapping something already there picks it, so it can be moved or changed.
        // A second tap on the picked one (without dragging) drops the new object on top,
        // for a table inside a tavern or a campfire on a camp.
        const again = hit.id === selected;
        setSelected(hit.id);
        drag.current = {
          mode: "move",
          id: hit.id,
          dx: p.x - hit.x,
          dy: p.y - hit.y,
          moved: false,
          tapPlaces: again,
          at: p,
        };
        return;
      }
      startPan(e, { place: p });
      return;
    }
    // select
    if (hit) {
      setSelected(hit.id);
      drag.current = { mode: "move", id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, moved: false };
    } else startPan(e, { clear: true });
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || !tiles) return;
    if (d.mode === "pan") {
      const s = scrollRef.current!;
      if (!d.moved) {
        // A small wobble is still a tap.
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
        d.moved = true;
        setPanning(true);
      }
      s.scrollLeft = d.left - (e.clientX - d.sx);
      s.scrollTop = d.top - (e.clientY - d.sy);
      return;
    }
    const p = cell(e);
    if (d.mode === "paint") {
      // Fill the gap between pointer events so fast strokes don't skip squares.
      const steps = Math.max(1, Math.ceil(Math.hypot(p.x - d.last.x, p.y - d.last.y) * 2));
      const cur = tilesRef.current ?? tiles;
      let next: Uint8Array | null = null;
      for (let i = 1; i <= steps; i++) {
        const q = {
          x: d.last.x + ((p.x - d.last.x) * i) / steps,
          y: d.last.y + ((p.y - d.last.y) * i) / steps,
        };
        next ??= new Uint8Array(cur);
        paintTiles(next, cols, rows, q, brush / 2, ground);
      }
      if (next) {
        tilesRef.current = next;
        setTiles(next);
      }
      d.last = p;
      return;
    }
    if (d.mode === "box") {
      setBox({ a: d.a, b: p });
      return;
    }
    if (d.mode === "move") {
      const o = objects.find((x) => x.id === d.id);
      if (!o) return;
      const nx = Math.round(p.x - d.dx);
      const ny = Math.round(p.y - d.dy);
      if (nx === o.x && ny === o.y) return;
      if (!d.moved) {
        remember();
        d.moved = true;
      }
      setObjects((list) =>
        list.map((x) => (x.id === d.id ? fitObject({ ...x, x: nx, y: ny }, cols, rows) : x)),
      );
    }
  }

  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d?.mode === "pan" && !d.moved && d.tap) {
      if ("place" in d.tap) placeAt(d.tap.place);
      else setSelected(null);
      return;
    }
    if (d?.mode === "move" && !d.moved && d.tapPlaces && d.at) {
      placeAt(d.at);
      return;
    }
    if (d?.mode === "box" && tiles) {
      const p = cell(e);
      remember();
      setTiles(fillTilesRect(tiles, cols, rows, d.a, p, ground));
      setBox(null);
    }
  }

  // ---- the chosen object
  function change(patch: Partial<MapObject>) {
    if (!sel) return;
    remember();
    setObjects((list) =>
      list.map((o) => (o.id === sel.id ? fitObject({ ...o, ...patch }, cols, rows) : o)),
    );
  }
  function removeSel() {
    if (!sel) return;
    remember();
    setObjects((list) => list.filter((o) => o.id !== sel.id));
    setSelected(null);
  }
  function duplicate() {
    if (!sel || objects.length >= MAX_OBJECTS) return;
    remember();
    const fp = footprint(sel);
    const copy = fitObject({ ...sel, id: newObjectId(), x: sel.x + fp.w, y: sel.y }, cols, rows);
    setObjects((list) => [...list, copy]);
    setSelected(copy.id);
  }
  function layer(dir: 1 | -1) {
    if (!sel) return;
    remember();
    setObjects((list) => {
      const rest = list.filter((o) => o.id !== sel.id);
      return dir === 1 ? [...rest, sel] : [sel, ...rest];
    });
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        removeSel();
      } else if (e.key.toLowerCase() === "r" && sel) {
        change({ rot: sel.rot + 90 });
      } else if (e.key === "Escape") {
        setSelected(null);
      } else if ((e.key === " " || e.code === "Space") && t?.tagName !== "BUTTON") {
        e.preventDefault();
        spaceHeld.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " " || e.code === "Space") spaceHeld.current = false;
    };
    const blur = () => {
      spaceHeld.current = false;
    };
    window.addEventListener("keydown", h);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", h);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  });

  async function save(): Promise<BattleMap | null> {
    if (!tiles) return null;
    setBusy(true);
    setMsg(null);
    const res = await saveBuiltMap(map, tiles, objects);
    setBusy(false);
    if (res.map) setMap(res.map);
    if (res.error) {
      setMsg({ text: res.error, bad: true });
      return res.map ?? null;
    }
    setDirty(false);
    setMsg({ text: map.shared ? "Saved. Your players see the new map." : "Saved." });
    return res.map ?? map;
  }

  async function sendToGame() {
    const saved = dirty ? await save() : map;
    if (!saved) return;
    if (!saved.shared) {
      const err = await shareBattleMap(saved.id, true);
      if (err) return setMsg({ text: err, bad: true });
    }
    onUseInGame?.(saved.id);
  }

  function close() {
    if (
      dirty &&
      !window.confirm("Leave without saving? Your changes since the last save will be lost.")
    )
      return;
    onClose(map);
  }

  async function setWorld(on: boolean) {
    setBusy(true);
    const err = await updateBattleMap(map.id, { unit: on ? "mi" : "ft" });
    setBusy(false);
    if (err) return setMsg({ text: err, bad: true });
    setMap((m) => ({ ...m, unit: on ? "mi" : "ft" }));
    setDirty(true);
    setMsg({
      text: on ? "Now a world map. Save to update it." : "Now a battle map. Save to update it.",
    });
  }

  const library = useMemo(() => searchObjects(query, category), [query, category]);
  const help = TOOLS.find((t) => t.id === tool)?.help;
  const selDef = sel ? objectDef(sel.kind) : null;

  // The header and tools stick to the top while the page scrolls. Their
  // height goes into --mb-bar, so the map can size itself to the space left.
  const barRef = useRef<HTMLDivElement>(null);
  const [barH, setBarH] = useState(0);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBarH(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready, tiles]);

  // Zoom so the whole map shows at once, first thing and on "Fit".
  const fitMap = useCallback(() => {
    const el = scrollRef.current;
    if (!el || typeof window === "undefined") return;
    // Fit the room left on screen under the map's top edge, so the whole map
    // shows without scrolling. If the page is scrolled past it, fall back to
    // the space under the sticky bar.
    const bar = barRef.current?.getBoundingClientRect().height ?? 0;
    const top = el.getBoundingClientRect().top;
    const w = el.clientWidth - 2;
    const room = top > bar ? window.innerHeight - top - 16 : window.innerHeight - bar - 32;
    // On phones the header leaves little room, so allow a short scroll there
    // rather than a tiny map.
    const h = Math.max(200, room, window.innerHeight * 0.55);
    const target = Math.floor(Math.min(w / cols, h / rows));
    const base = cellPxFor(cols, rows, 1);
    if (target < 1 || !base) return;
    setZoom(Math.max(0.2, Math.min(3, (target - 0.4) / base)));
  }, [cols, rows]);
  const fitted = useRef(false);
  useEffect(() => {
    if (!ready || !tiles || fitted.current) return;
    fitted.current = true;
    requestAnimationFrame(fitMap);
  }, [ready, tiles, fitMap]);

  if (!ready) return <div className="text-sm text-[var(--color-muted)]">Opening {map.name}…</div>;
  if (!tiles)
    return (
      <div className="j-card space-y-2 text-sm">
        <div>{map.name} is an uploaded picture, so it can't be edited square by square.</div>
        <button className="j-btn !py-1 text-sm" onClick={() => onClose(null)}>
          <ArrowLeftIcon aria-hidden="true" className="j-ico" /> All maps
        </button>
      </div>
    );

  return (
    <div className="space-y-3 mb-builder" style={{ ["--mb-bar" as string]: `${barH}px` }}>
      <div ref={barRef} className="mb-bar sticky top-0 z-20 space-y-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <button className="j-btn j-btn-ghost !py-1 !px-2 text-sm" onClick={close}>
          <ArrowLeftIcon aria-hidden="true" className="j-ico" /> All maps
        </button>
        <h2 className="j-h text-lg mr-auto truncate min-w-0">
          {world ? <MapIcon aria-hidden="true" className="j-ico" /> : <SwordsIcon aria-hidden="true" className="j-ico" />} {map.name}
          {dirty && <span className="text-xs text-[var(--color-muted)]"> · not saved</span>}
        </h2>
        <button
          className="j-btn j-btn-ghost !py-1 !px-2 text-sm"
          disabled={!past.length}
          onClick={undo}
          aria-label="Undo"
        >
          <Undo2Icon aria-hidden="true" className="j-ico" />
        </button>
        <button
          className="j-btn j-btn-ghost !py-1 !px-2 text-sm"
          disabled={!future.length}
          onClick={redo}
          aria-label="Redo"
        >
          <Redo2Icon aria-hidden="true" className="j-ico" />
        </button>
        <button
          className="j-btn !py-1 !px-3 text-sm"
          disabled={busy || !dirty}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : dirty ? <><SaveIcon aria-hidden="true" className="j-ico" /> Save</> : "Saved"}
        </button>
        {onUseInGame && (
          <button
            className="j-btn j-btn-ghost !py-1 !px-2 text-sm"
            disabled={busy}
            onClick={() => void sendToGame()}
          >
            <PlayIcon aria-hidden="true" className="j-ico" /> Use in game
          </button>
        )}
      </div>

      {msg && (
        <div
          role="status"
          className={`text-sm ${msg.bad ? "text-red-300" : "text-[var(--color-flame)]"}`}
        >
          {msg.text}
        </div>
      )}

      <div className="mb-tools flex items-center gap-1" role="toolbar" aria-label="Tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className="j-chip !px-2 !py-1 text-xs shrink-0 whitespace-nowrap"
            aria-pressed={tool === t.id}
            title={t.help}
            onClick={() => {
              setTool(t.id);
              if (t.id === "paint" || t.id === "box") setPanel("ground");
              if (t.id === "place") setPanel("objects");
            }}
          >
            <Glyph g={t.icon} /> <GlyphLabel text={t.label} />
          </button>
        ))}
        <span className="mb-zoom ml-auto flex shrink-0 items-center gap-1 pl-1">
          <button
            className="j-chip !px-2 !py-1 text-xs whitespace-nowrap"
            onClick={fitMap}
            title="Zoom so the whole map shows"
          >
            Fit
          </button>
          <button
            className="j-chip !px-2 !py-1 text-xs"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.2, +(z - 0.2).toFixed(1)))}
          >
            −
          </button>
          <span className="text-xs w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            className="j-chip !px-2 !py-1 text-xs"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(1)))}
          >
            <PlusIcon aria-hidden="true" className="j-ico" />
          </button>
        </span>
      </div>
      {help && <div className="text-xs text-[var(--color-muted)] line-clamp-2">{help}</div>}
      </div>

      <div className="space-y-3">
        <div
          ref={scrollRef}
          className="relative overflow-auto rounded border border-[rgba(255,106,0,0.25)] bg-black/60 max-h-[calc(100dvh-var(--mb-bar)-5rem)] min-h-[200px] w-full"
        >
          <div className="relative mx-auto" style={{ width: cols * px, height: rows * px }}>
            <canvas ref={groundRef} className="absolute inset-0" aria-hidden="true" />
            <canvas
              ref={topRef}
              className="absolute inset-0"
              role="img"
              aria-label={`${map.name}, ${cols} by ${rows} squares, ${objects.length} objects`}
              style={{
                touchAction: "none",
                cursor: panning ? "grabbing" : tool === "pan" ? "grab" : "crosshair",
              }}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={() => {
                drag.current = null;
                setPanning(false);
                setBox(null);
              }}
            />
          </div>
        </div>

        <div className="grid gap-3 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <div className="space-y-2 min-w-0 order-first lg:order-last lg:sticky lg:top-[calc(var(--mb-bar)+0.5rem)]">
          {sel && selDef ? (
            <div className="j-card space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <img src={thumb(selDef)} alt="" className="w-8 h-8" />
                <b className="mr-auto">{selDef.name}</b>
                <button
                  className="j-chip !px-2 !py-1 text-xs"
                  onClick={() => setSelected(null)}
                  aria-label="Done with this object"
                >
                  <XIcon aria-hidden="true" className="j-ico" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  className="j-chip !px-2 !py-1 text-xs"
                  onClick={() => change({ rot: sel.rot + 90 })}
                >
                  <RotateCwIcon aria-hidden="true" className="j-ico" /> Turn
                </button>
                <button className="j-chip !px-2 !py-1 text-xs" onClick={duplicate}>
                  <CopyIcon aria-hidden="true" className="j-ico" /> Copy
                </button>
                <button className="j-chip !px-2 !py-1 text-xs" onClick={() => layer(1)}>
                  <ArrowUpIcon aria-hidden="true" className="j-ico" /> To front
                </button>
                <button className="j-chip !px-2 !py-1 text-xs" onClick={() => layer(-1)}>
                  <ArrowDownIcon aria-hidden="true" className="j-ico" /> To back
                </button>
                <button className="j-chip !px-2 !py-1 text-xs" onClick={removeSel}>
                  <Trash2Icon aria-hidden="true" className="j-ico" /> Remove
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Stepper label="Width" value={sel.w} onChange={(w) => change({ w })} />
                <Stepper label="Length" value={sel.h} onChange={(h) => change({ h })} />
              </div>
              <label className="block text-xs text-[var(--color-muted)]">
                Name on the map
                <input
                  className="j-input mt-1"
                  maxLength={40}
                  value={sel.label ?? ""}
                  placeholder={world ? "e.g. Port Ashby" : "e.g. The Prancing Pony"}
                  onChange={(e) => {
                    const label = e.target.value;
                    setObjects((list) =>
                      list.map((o) => (o.id === sel.id ? { ...o, label: label || undefined } : o)),
                    );
                    setDirty(true);
                  }}
                />
              </label>
              {!world && (
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={!!sel.solid}
                    onChange={(e) => change({ solid: e.target.checked })}
                  />
                  Blocks sight (players can't see past it)
                </label>
              )}
            </div>
          ) : (
            <div className="hidden lg:block j-card text-xs text-[var(--color-muted)]">
              Pick a tool above, then choose an object or a ground below. With Pick, tap
              an object on the map to turn, copy, resize or name it here.
            </div>
          )}
        </div>

        <div className="space-y-2 min-w-0">
          <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Builder panels">
            {(
              [
                ["objects", "🏠 Objects"],
                ["ground", "🟫 Ground"],
                ["map", "⚙️ Map"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={panel === id}
                className={`j-tab !text-sm ${panel === id ? "active" : ""}`}
                onClick={() => setPanel(id)}
              >
                <GlyphLabel text={label} />
              </button>
            ))}
          </div>

          {panel === "objects" && (
            <div className="j-card space-y-2 text-sm">
              <input
                className="j-input"
                type="search"
                placeholder="Search: tavern, tree, stairs…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search objects"
              />
              <div className="flex flex-wrap gap-1">
                <button
                  className="j-chip !px-2 !py-0.5 text-xs"
                  aria-pressed={category === "all"}
                  onClick={() => setCategory("all")}
                >
                  All
                </button>
                {OBJECT_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    className="j-chip !px-2 !py-0.5 text-xs"
                    aria-pressed={category === c.id}
                    onClick={() => setCategory(c.id)}
                  >
                    <Glyph g={c.icon} /> <GlyphLabel text={c.label} />
                  </button>
                ))}
              </div>
              <div
                className="grid grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] gap-1 max-h-[46vh] overflow-auto"
                role="radiogroup"
                aria-label="Objects"
              >
                {library.map((d) => (
                  <button
                    key={d.id}
                    role="radio"
                    aria-checked={kind === d.id}
                    title={d.name}
                    className={`flex flex-col items-center gap-0.5 rounded p-1 border text-[11px] leading-tight bg-black/25 ${kind === d.id ? "border-[var(--color-ember,#ff6a00)] bg-[rgba(255,106,0,0.12)]" : "border-transparent"}`}
                    onClick={() => {
                      setKind(d.id);
                      setTool("place");
                    }}
                  >
                    <img src={thumb(d)} alt="" className="w-16 h-16" loading="lazy" />
                    <span className="line-clamp-2 text-center break-words w-full">{d.name}</span>
                  </button>
                ))}
                {!library.length && (
                  <div className="col-span-full text-xs text-[var(--color-muted)]">
                    Nothing matches.
                  </div>
                )}
              </div>
              {category === "monsters" && (
                <div className="text-xs text-[var(--color-muted)]">
                  Monsters here are painted into the map picture, like statues. Players see them
                  once that spot is revealed. For monsters that move or fight, add tokens on the
                  Battle Map instead.
                </div>
              )}
              <div className="text-xs text-[var(--color-muted)]">
                Placing: <b>{objectDef(kind)?.name}</b>. {objects.length} of {MAX_OBJECTS} objects
                used.
              </div>
            </div>
          )}

          {panel === "ground" && (
            <div className="j-card space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {TILE_GROUPS.map((g) => {
                const list = TILE_TYPES.filter((t) => tileGroup(t) === g.id);
                if (!list.length) return null;
                return (
                  <div key={g.id}>
                    <div className="text-xs text-[var(--color-muted)] mb-1"><GlyphLabel text={g.label} /></div>
                    <div
                      className="grid grid-cols-2 sm:grid-cols-2 gap-1"
                      role="radiogroup"
                      aria-label={g.label}
                    >
                      {list.map((t) => (
                        <button
                          key={t.id}
                          role="radio"
                          aria-checked={ground === t.id}
                          className={`flex items-center gap-1 rounded px-1 py-1 text-xs border ${ground === t.id ? "border-[var(--color-ember,#ff6a00)]" : "border-transparent"}`}
                          onClick={() => {
                            setGround(t.id);
                            if (tool !== "paint" && tool !== "box") setTool("paint");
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
                  </div>
                );
              })}
              </div>
              <label className="block text-xs text-[var(--color-muted)] max-w-sm">
                Brush size: {brush} {brush === 1 ? "square" : "squares"}
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={brush}
                  onChange={(e) => setBrush(Number(e.target.value))}
                  className="w-full"
                />
              </label>
            </div>
          )}

          {panel === "map" && (
            <div className="j-card space-y-2 text-sm">
              <label className="block text-xs text-[var(--color-muted)]">
                Name
                <input
                  className="j-input mt-1"
                  maxLength={80}
                  defaultValue={map.name}
                  onBlur={(e) => {
                    const name = e.target.value.trim().slice(0, 80);
                    if (!name || name === map.name) return;
                    void updateBattleMap(map.id, { name }).then((err) => {
                      if (err) setMsg({ text: err, bad: true });
                      else setMap((m) => ({ ...m, name }));
                    });
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-1">
                <button
                  className="j-chip !px-2 !py-1 text-xs"
                  aria-pressed={!world}
                  disabled={busy}
                  onClick={() => world && void setWorld(false)}
                >
                  <SwordsIcon aria-hidden="true" className="j-ico" /> Battle map
                </button>
                <button
                  className="j-chip !px-2 !py-1 text-xs"
                  aria-pressed={world}
                  disabled={busy}
                  onClick={() => !world && void setWorld(true)}
                >
                  <MapIcon aria-hidden="true" className="j-ico" /> World map
                </button>
              </div>
              <div className="text-xs text-[var(--color-muted)]">
                {cols} × {rows} squares.{" "}
                {world
                  ? "On a world map, objects never block sight."
                  : "Objects that block sight become hidden walls when you save, so fog and darkvision stop at them."}
              </div>
              <button
                className="j-btn j-btn-ghost !py-1 !px-2 text-xs"
                onClick={() => {
                  if (!objects.length || !window.confirm("Take every object off this map?")) return;
                  remember();
                  setObjects([]);
                  setSelected(null);
                }}
              >
                Clear all objects
              </button>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="text-xs text-[var(--color-muted)]">
      <GlyphLabel text={label} />
      <div className="mt-1 flex items-center gap-1">
        <button
          className="j-chip !px-2 !py-0.5"
          aria-label={`Less ${label.toLowerCase()}`}
          disabled={value <= 1}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <span className="w-6 text-center text-[var(--color-text,inherit)]">{value}</span>
        <button
          className="j-chip !px-2 !py-0.5"
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= MAX_OBJECT_SIDE}
          onClick={() => onChange(value + 1)}
        >
          <PlusIcon aria-hidden="true" className="j-ico" />
        </button>
      </div>
    </div>
  );
}
