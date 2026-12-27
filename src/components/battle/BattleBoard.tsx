import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  BattleFeature,
  BattleMark,
  BattlePin,
  BattleToken,
  Lighting,
  Weather,
} from "@/lib/battleApi";
import { drawTiles } from "@/lib/battleTiles";
import { conditionInfo, elevationLabel, formatDistance, routeLength } from "@/lib/battleStory";
import { WeatherLayer } from "./WeatherLayer";
import { blockingSegments, visibilityPolygon, type Seg } from "@/lib/battleSight";
import {
  areaCells,
  clamp,
  conePoints,
  describeArea,
  distanceFeet,
  formatFeet,
  fromStoredPoints,
  rayPoints,
  snapDoor,
  type AreaKind,
  type DistanceRule,
  type Pt,
} from "@/lib/battleMap";
import { EyeIcon, FootprintsIcon, LockIcon, MapIcon, MapPinIcon, MaximizeIcon, PlusIcon, RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

export type BoardTool =
  | "move"
  | "measure"
  | "reveal"
  | "hide"
  | "revealBox"
  | "hideBox"
  | "token"
  | "pin"
  | "free"
  | "line"
  | "door"
  | "secretDoor"
  | "trap"
  | "link"
  | "ping"
  | "build"
  | "buildBox"
  | "wall"
  | "cut"
  | "route"
  | AreaKind;

export type BoardPing = { id: string; x: number; y: number; color: string };

/** Tools where a tap puts something on the map (handled by onPlace). */
const PLACE_TOOLS = new Set<BoardTool>(["token", "pin", "trap", "link", "ping", "route"]);
/** Tools you drag along grid lines. */
const EDGE_TOOLS = new Set<BoardTool>(["door", "secretDoor", "wall"]);

export type BoardGeom = {
  width_px: number;
  height_px: number;
  cell_px: number;
  offset_x: number;
  offset_y: number;
  cols: number;
  rows: number;
  show_grid: boolean;
  feet_per_cell: number;
};

type Props = {
  geom: BoardGeom;
  imageUrl: string | null;
  fog: Uint8Array | null;
  fogEnabled: boolean;
  /** "dm" draws the fog see-through so the DM can still read the map. */
  fogStyle: "dm" | "player";
  tokens: BattleToken[];
  pins: BattlePin[];
  marks: BattleMark[];
  activeCombatantId?: string | null;
  selectedTokenId?: string | null;
  tool: BoardTool;
  brushRadius?: number;
  drawColor?: string;
  distanceRule?: DistanceRule;
  canDragToken?: (t: BattleToken) => boolean;
  onTokenMove?: (t: BattleToken, p: Pt) => void;
  onTokenTap?: (t: BattleToken) => void;
  onPinTap?: (p: BattlePin) => void;
  onMarkTap?: (m: BattleMark) => void;
  onFogPaint?: (p: Pt, open: boolean) => void;
  onFogPaintEnd?: () => void;
  onFogBox?: (a: Pt, b: Pt, open: boolean) => void;
  onPlace?: (p: Pt) => void;
  onDraw?: (kind: "free" | "line" | AreaKind, points: Pt[]) => void;
  onImageLoad?: (img: HTMLImageElement) => void;
  onRetry?: () => void;
  /** Round 2 */
  lighting?: Lighting;
  weather?: Weather;
  features?: BattleFeature[];
  pings?: BoardPing[];
  /** A map being built: draw these squares over the picture. */
  tiles?: Uint8Array | null;
  tilesVersion?: number;
  /** Players: light holes come from these tokens' vision too. */
  ownVision?: boolean;
  /** Walls that stop light and darkvision, as [x, y, x2, y2] in squares (players get these from the server). */
  sightWalls?: [number, number, number, number][];
  onFeatureTap?: (f: BattleFeature) => void;
  onDoor?: (a: Pt, b: Pt) => void;
  onTilePaint?: (p: Pt) => void;
  onTilePaintEnd?: () => void;
  onTileBox?: (a: Pt, b: Pt) => void;
  /** Round 3 */
  /** "mi" on a travel map: measuring shows miles. */
  unit?: "ft" | "mi";
  /** What the party can see, drawn for the DM. */
  sight?: Pt[][] | null;
  /** A route being planned on a travel map. */
  route?: Pt[];
  routeLabel?: string;
  onCut?: (a: Pt, b: Pt) => void;
  /** Character portraits by character id: player tokens show the face. */
  portraits?: Record<string, string>;
};

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
const AREA_TOOLS = new Set<BoardTool>(["circle", "cone", "square", "ray"]);

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** The shared battle map surface: picture, grid, fog, drawings, pins and tokens. */
export function BattleBoard(props: Props) {
  const {
    geom,
    imageUrl,
    fog,
    fogEnabled,
    fogStyle,
    tokens,
    pins,
    marks,
    activeCombatantId,
    selectedTokenId,
    tool,
    brushRadius = 1.5,
    drawColor = "#ff6a00",
    distanceRule = "5e",
    canDragToken,
    onTokenMove,
    onTokenTap,
    onPinTap,
    onMarkTap,
    onFogPaint,
    onFogPaintEnd,
    onFogBox,
    onPlace,
    onDraw,
    onImageLoad,
    onRetry,
    lighting = "day",
    weather = "none",
    features = [],
    pings = [],
    tiles = null,
    tilesVersion = 0,
    ownVision = false,
    sightWalls,
    onFeatureTap,
    onDoor,
    onTilePaint,
    onTilePaintEnd,
    onTileBox,
    unit = "ft",
    sight = null,
    route = [],
    routeLabel,
    onCut,
  } = props;
  const uid = useId().replace(/:/g, "");
  const tilesRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const fogRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const view = useRef({ zoom, pan });
  view.current = { zoom, pan };
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // What the finger or mouse is doing right now.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{
    dist: number;
    zoom: number;
    mid: { x: number; y: number };
    pan: { x: number; y: number };
  } | null>(null);
  const gesture = useRef<
    | { kind: "pan"; id: number; x: number; y: number; moved: boolean }
    | { kind: "token"; id: number; token: BattleToken; start: Pt; moved: boolean }
    | { kind: "paint"; id: number; open: boolean }
    | { kind: "tile"; id: number }
    | { kind: "shape"; id: number; start: Pt }
    | { kind: "free"; id: number }
    | null
  >(null);
  const [dragPos, setDragPos] = useState<{ id: string; p: Pt } | null>(null);
  const [shape, setShape] = useState<{ a: Pt; b: Pt; kind: BoardTool } | null>(null);
  const [freePts, setFreePts] = useState<Pt[]>([]);
  const [hoverCell, setHoverCell] = useState<Pt | null>(null);

  const { cell_px: cell, offset_x: ox, offset_y: oy, cols, rows } = geom;
  const toPx = useCallback((p: Pt) => ({ x: ox + p.x * cell, y: oy + p.y * cell }), [ox, oy, cell]);

  /** Screen position to map cells. */
  const toCell = useCallback(
    (clientX: number, clientY: number): Pt => {
      const r = frameRef.current!.getBoundingClientRect();
      const { zoom: z, pan: p } = view.current;
      const px = (clientX - r.left - p.x) / z;
      const py = (clientY - r.top - p.y) / z;
      return { x: (px - ox) / cell, y: (py - oy) / cell };
    },
    [ox, oy, cell],
  );

  const fit = useCallback(() => {
    const el = frameRef.current;
    if (!el || !geom.width_px) return;
    const z = clamp(
      Math.min(el.clientWidth / geom.width_px, el.clientHeight / geom.height_px),
      MIN_ZOOM,
      MAX_ZOOM,
    );
    setZoom(z);
    setPan({
      x: (el.clientWidth - geom.width_px * z) / 2,
      y: (el.clientHeight - geom.height_px * z) / 2,
    });
  }, [geom.width_px, geom.height_px]);

  useLayoutEffect(() => {
    fit();
  }, [fit]);
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [imageUrl]);

  useEffect(() => {
    const onFs = () => {
      setFullscreen(!!document.fullscreenElement);
      setTimeout(fit, 60);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [fit]);

  const zoomAt = useCallback((next: number, sx: number, sy: number) => {
    const { zoom: z, pan: p } = view.current;
    const nz = clamp(next, MIN_ZOOM, MAX_ZOOM);
    const k = nz / z;
    setZoom(nz);
    setPan({ x: sx - (sx - p.x) * k, y: sy - (sy - p.y) * k });
  }, []);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      zoomAt(view.current.zoom * Math.exp(-dy * 0.0018), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Fog: one canvas pixel per cell, stretched over the grid. Cheap on weak phones.
  useEffect(() => {
    const c = fogRef.current;
    if (!c) return;
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, cols, rows);
    if (!fogEnabled || !fog) return;
    const img = ctx.createImageData(cols, rows);
    const alpha = fogStyle === "dm" ? 150 : 255;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const n = y * cols + x;
        const open = ((fog[n >> 3] ?? 0) >> (n & 7)) & 1;
        if (!open) {
          const i = n * 4;
          img.data[i] = 8;
          img.data[i + 1] = 5;
          img.data[i + 2] = 3;
          img.data[i + 3] = alpha;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [fog, fogEnabled, fogStyle, cols, rows]);

  // ------------------------------------------------------------ pointer handling

  function startPinch() {
    const [a, b] = Array.from(pointers.current.values());
    const r = frameRef.current!.getBoundingClientRect();
    pinch.current = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      zoom: view.current.zoom,
      mid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
      pan: view.current.pan,
    };
    // A second finger cancels whatever the first one was doing.
    if (gesture.current?.kind === "paint") onFogPaintEnd?.();
    if (gesture.current?.kind === "tile") onTilePaintEnd?.();
    gesture.current = null;
    setDragPos(null);
    setShape(null);
    setFreePts([]);
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (pointers.current.size >= 2) {
      startPinch();
      return;
    }
    const p = toCell(e.clientX, e.clientY);
    const target = (e.target as HTMLElement).closest("[data-token-id]") as HTMLElement | null;
    if (target && tool === "move") {
      const t = tokens.find((x) => x.id === target.dataset.tokenId);
      if (t) {
        gesture.current = { kind: "token", id: e.pointerId, token: t, start: p, moved: false };
        return;
      }
    }
    if (
      (e.target as HTMLElement).closest("[data-pin-id],[data-mark-id],[data-feature-id],[data-ui]")
    )
      return;
    switch (tool) {
      case "move":
      case "token":
      case "pin":
      case "trap":
      case "link":
      case "ping":
      case "route":
        gesture.current = {
          kind: "pan",
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          moved: false,
        };
        break;
      case "reveal":
      case "hide":
        gesture.current = { kind: "paint", id: e.pointerId, open: tool === "reveal" };
        onFogPaint?.(p, tool === "reveal");
        break;
      case "build":
        gesture.current = { kind: "tile", id: e.pointerId };
        onTilePaint?.(p);
        break;
      case "free":
        gesture.current = { kind: "free", id: e.pointerId };
        setFreePts([p]);
        break;
      default:
        gesture.current = { kind: "shape", id: e.pointerId, start: p };
        setShape({ a: p, b: p, kind: tool });
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pointers.current.has(e.pointerId))
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = Array.from(pointers.current.values());
      const r = frameRef.current!.getBoundingClientRect();
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const s = pinch.current;
      const nz = clamp(s.zoom * (dist / s.dist), MIN_ZOOM, MAX_ZOOM);
      const k = nz / s.zoom;
      setZoom(nz);
      setPan({ x: mid.x - (s.mid.x - s.pan.x) * k, y: mid.y - (s.mid.y - s.pan.y) * k });
      return;
    }
    const g = gesture.current;
    if (e.pointerType === "mouse" && !g) {
      const c = toCell(e.clientX, e.clientY);
      setHoverCell(c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows ? c : null);
    }
    if (!g || g.id !== e.pointerId) return;
    const p = toCell(e.clientX, e.clientY);
    switch (g.kind) {
      case "pan": {
        const dx = e.clientX - g.x;
        const dy = e.clientY - g.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
        g.x = e.clientX;
        g.y = e.clientY;
        setPan((o) => ({ x: o.x + dx, y: o.y + dy }));
        break;
      }
      case "token": {
        if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > 0.15) g.moved = true;
        if (g.moved && (canDragToken?.(g.token) ?? false)) {
          setDragPos({ id: g.token.id, p: { x: clamp(p.x, 0, cols), y: clamp(p.y, 0, rows) } });
        }
        break;
      }
      case "paint":
        onFogPaint?.(p, g.open);
        break;
      case "tile":
        onTilePaint?.(p);
        break;
      case "free":
        setFreePts((pts) => {
          const last = pts[pts.length - 1];
          if (last && Math.hypot(last.x - p.x, last.y - p.y) < 0.05) return pts;
          return pts.length > 4000
            ? pts
            : [...pts, { x: clamp(p.x, 0, cols), y: clamp(p.y, 0, rows) }];
        });
        break;
      case "shape":
        setShape({ a: g.start, b: { x: clamp(p.x, 0, cols), y: clamp(p.y, 0, rows) }, kind: tool });
        break;
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    const p = toCell(e.clientX, e.clientY);
    const cancelled = e.type === "pointercancel";
    switch (g.kind) {
      case "pan":
        if (
          !g.moved &&
          !cancelled &&
          PLACE_TOOLS.has(tool) &&
          p.x >= 0 &&
          p.y >= 0 &&
          p.x <= cols &&
          p.y <= rows
        ) {
          onPlace?.(p);
        }
        break;
      case "token":
        if (!g.moved) {
          onTokenTap?.(g.token);
          break;
        }
        if (!cancelled && dragPos && dragPos.id === g.token.id) onTokenMove?.(g.token, dragPos.p);
        setDragPos(null);
        break;
      case "paint":
        onFogPaintEnd?.();
        break;
      case "tile":
        onTilePaintEnd?.();
        break;
      case "free": {
        const pts = freePts;
        setFreePts([]);
        if (!cancelled && pts.length >= 2) onDraw?.("free", pts);
        break;
      }
      case "shape": {
        const s = shape;
        if (tool !== "measure") setShape(null);
        if (cancelled || !s) break;
        const tiny = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 0.2;
        if (tool === "revealBox" || tool === "hideBox") onFogBox?.(s.a, s.b, tool === "revealBox");
        else if (tool === "buildBox") onTileBox?.(s.a, s.b);
        else if (tool === "cut") {
          if (!tiny) onCut?.(s.a, s.b);
        } else if (EDGE_TOOLS.has(tool)) {
          const d = snapDoor(s.a, s.b, cols, rows);
          if (d) onDoor?.(d.a, d.b);
        } else if (!tiny && (tool === "line" || AREA_TOOLS.has(tool)))
          onDraw?.(tool as "line" | AreaKind, [s.a, s.b]);
        else if (tiny && tool === "measure") setShape(null);
        break;
      }
    }
  }

  // Clear a kept measuring line when the tool changes.
  useEffect(() => {
    setShape(null);
    setFreePts([]);
  }, [tool]);

  // ------------------------------------------------------------ drawing helpers

  const pathD = (pts: Pt[]) =>
    pts
      .map((p, i) => {
        const q = toPx(p);
        return `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
      })
      .join(" ");

  function areaShape(
    kind: AreaKind | "line" | "free",
    pts: Pt[],
    color: string,
    width: number,
    key?: string,
    extra?: React.SVGProps<SVGElement>,
  ) {
    const a = pts[0];
    const b = pts[1] ?? pts[0];
    const stroke = {
      stroke: color,
      strokeWidth: Math.max(1.5, width * cell),
      fill: "none",
    } as const;
    const fillArea = {
      stroke: color,
      strokeWidth: Math.max(1.5, cell * 0.05),
      fill: color,
      fillOpacity: 0.22,
    } as const;
    switch (kind) {
      case "free":
      case "line":
        return (
          <path
            key={key}
            d={pathD(pts)}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...stroke}
            {...(extra as any)}
          />
        );
      case "circle": {
        const c = toPx(a);
        return (
          <circle
            key={key}
            cx={c.x}
            cy={c.y}
            r={Math.hypot(b.x - a.x, b.y - a.y) * cell}
            {...fillArea}
            {...(extra as any)}
          />
        );
      }
      case "square": {
        const p = toPx({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) });
        return (
          <rect
            key={key}
            x={p.x}
            y={p.y}
            width={Math.abs(b.x - a.x) * cell}
            height={Math.abs(b.y - a.y) * cell}
            {...fillArea}
            {...(extra as any)}
          />
        );
      }
      case "cone":
        return (
          <path key={key} d={pathD(conePoints(a, b)) + " Z"} {...fillArea} {...(extra as any)} />
        );
      case "ray":
        return (
          <path key={key} d={pathD(rayPoints(a, b)) + " Z"} {...fillArea} {...(extra as any)} />
        );
    }
  }

  const shapeCells = useMemo(() => {
    if (!shape || !AREA_TOOLS.has(shape.kind)) return [];
    return areaCells(shape.kind as AreaKind, shape.a, shape.b, cols, rows);
  }, [shape, cols, rows]);

  const label = (() => {
    if (!shape) return null;
    const { a, b, kind } = shape;
    if (kind === "measure" || kind === "line")
      return unit === "mi"
        ? formatDistance(routeLength([a, b], geom.feet_per_cell), "mi")
        : formatFeet(distanceFeet(a, b, geom.feet_per_cell, distanceRule));
    if (AREA_TOOLS.has(kind)) return describeArea(kind as AreaKind, a, b, geom.feet_per_cell);
    if (kind === "revealBox") return "Show this area";
    if (kind === "hideBox") return "Hide this area";
    if (kind === "cut") return "Cut out as a handout";
    if (EDGE_TOOLS.has(kind)) {
      const d = snapDoor(a, b, cols, rows);
      const n = d ? Math.abs(d.b.x - d.a.x) + Math.abs(d.b.y - d.a.y) : 0;
      return n > 1 ? `${n} squares wide` : null;
    }
    return null;
  })();

  const cursor = tool === "move" ? "grab" : PLACE_TOOLS.has(tool) ? "copy" : "crosshair";

  // Light: holes in the darkness around every light, and (for players) around their own eyes.
  const lights = useMemo(() => {
    if (lighting === "day") return [];
    const out: { id: string; x: number; y: number; r: number; soft: boolean }[] = [];
    for (const t of tokens) {
      const lf = t.light_ft ?? 0;
      const vf = ownVision && t.mine ? (t.vision_ft ?? 0) : 0;
      const ft = Math.max(lf, vf);
      if (ft <= 0) continue;
      out.push({
        id: t.id,
        x: t.x,
        y: t.y,
        r: ft / Math.max(1, geom.feet_per_cell),
        soft: lf < vf,
      });
    }
    return out;
  }, [tokens, lighting, ownVision, geom.feet_per_cell]);

  // Walls stop light and darkvision: each hole is cut to what its centre can see.
  const lightShapes = useMemo(() => {
    if (!lights.length) return new Map<string, string>();
    const segs: Seg[] = blockingSegments(cols, rows, features, tiles);
    for (const w of sightWalls ?? []) {
      if (w.length === 4 && w.every((n) => Number.isFinite(n)))
        segs.push({ a: { x: w[0], y: w[1] }, b: { x: w[2], y: w[3] } });
    }
    const out = new Map<string, string>();
    if (segs.length <= 4) return out; // only the map's edge: nothing to cut
    // Each light only needs the walls it can reach, which keeps big imported maps fast.
    for (const l of lights) {
      const poly = visibilityPolygon({ x: l.x, y: l.y }, segs, { range: l.r + 1 });
      if (poly.length < 3) continue;
      out.set(
        l.id,
        poly.map((p) => `${(ox + p.x * cell).toFixed(1)},${(oy + p.y * cell).toFixed(1)}`).join(" "),
      );
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lights, features, tiles, tilesVersion, sightWalls, cols, rows, ox, oy, cell]);
  const darkness =
    lighting === "day"
      ? 0
      : fogStyle === "dm"
        ? lighting === "dark"
          ? 0.45
          : 0.22
        : lighting === "dark"
          ? 0.9
          : 0.5;

  // A map being built: draw the squares over the picture.
  useEffect(() => {
    const c = tilesRef.current;
    if (!c || !tiles) return;
    const px = Math.max(8, Math.min(24, Math.floor(1600 / Math.max(cols, rows))));
    c.width = cols * px;
    c.height = rows * px;
    const ctx = c.getContext("2d");
    if (ctx) drawTiles(ctx, tiles, cols, rows, px);
  }, [tiles, tilesVersion, cols, rows]);
  const gridW = cols * cell;
  const gridH = rows * cell;
  const counter = 1 / zoom;

  const toggleFullscreen = () => {
    const el = frameRef.current?.parentElement;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  return (
    <div className={`relative flex flex-col ${fullscreen ? "h-screen bg-black" : ""}`}>
      <div
        ref={frameRef}
        className="bt-frame relative overflow-hidden rounded-xl touch-none select-none"
        style={{
          cursor,
          height: fullscreen ? "100%" : undefined,
          // Lets phones size the frame to the map's shape instead of a tall box with empty bands.
          ["--bt-ratio" as string]: geom.width_px ? geom.height_px / geom.width_px : undefined,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHoverCell(null)}
        role="application"
        aria-label="Battle map"
      >
        {failed ? (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6"
            data-ui
          >
            <div className="text-3xl"><MapIcon aria-hidden="true" className="j-ico" /></div>
            <div className="text-sm text-[var(--color-muted)] italic">
              The map picture couldn't be loaded.
            </div>
            {onRetry && (
              <button
                className="j-btn !py-1 !px-3 text-xs"
                onClick={() => {
                  setFailed(false);
                  onRetry();
                }}
              >
                <RotateCwIcon aria-hidden="true" className="j-ico" /> Try again
              </button>
            )}
          </div>
        ) : (
          <div
            className="absolute left-0 top-0"
            style={{
              width: geom.width_px,
              height: geom.height_px,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "0 0",
              willChange: "transform",
            }}
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt=""
                crossOrigin="anonymous"
                draggable={false}
                className="absolute inset-0 w-full h-full pointer-events-none"
                onLoad={(e) => {
                  setLoaded(true);
                  onImageLoad?.(e.currentTarget);
                }}
                onError={() => setFailed(true)}
              />
            ) : (
              <div className="absolute inset-0" style={{ background: "#120d08" }} />
            )}

            {tiles && (
              <canvas
                ref={tilesRef}
                className="absolute pointer-events-none"
                style={{ left: ox, top: oy, width: gridW, height: gridH }}
                aria-hidden
              />
            )}

            {darkness > 0 && (
              <svg
                className="absolute inset-0 pointer-events-none"
                width={geom.width_px}
                height={geom.height_px}
                aria-hidden
                data-testid="battle-darkness"
              >
                <defs>
                  <radialGradient id={`bl-${uid}`}>
                    <stop offset="0%" stopColor="#000" />
                    <stop offset="55%" stopColor="#000" />
                    <stop offset="100%" stopColor="#fff" />
                  </radialGradient>
                  <radialGradient id={`bs-${uid}`}>
                    <stop offset="0%" stopColor="#555" />
                    <stop offset="70%" stopColor="#666" />
                    <stop offset="100%" stopColor="#fff" />
                  </radialGradient>
                  {lights.map((l) =>
                    lightShapes.has(l.id) ? (
                      <clipPath key={l.id} id={`bc-${uid}-${l.id}`}>
                        <polygon points={lightShapes.get(l.id)} />
                      </clipPath>
                    ) : null,
                  )}
                  <mask id={`bm-${uid}`}>
                    <rect width={geom.width_px} height={geom.height_px} fill="#fff" />
                    {lights.map((l) => {
                      const c = toPx(l);
                      return (
                        <circle
                          key={l.id}
                          cx={c.x}
                          cy={c.y}
                          r={l.r * cell}
                          fill={`url(#${l.soft ? "bs" : "bl"}-${uid})`}
                          clipPath={lightShapes.has(l.id) ? `url(#bc-${uid}-${l.id})` : undefined}
                        />
                      );
                    })}
                  </mask>
                </defs>
                <rect
                  width={geom.width_px}
                  height={geom.height_px}
                  fill={lighting === "dark" ? "#02030a" : "#0b0d1c"}
                  opacity={darkness}
                  mask={`url(#bm-${uid})`}
                />
                {fogStyle === "dm" &&
                  lights.map((l) => {
                    const c = toPx(l);
                    return (
                      <circle
                        key={l.id}
                        cx={c.x}
                        cy={c.y}
                        r={l.r * cell}
                        fill="none"
                        stroke="rgba(255,200,90,0.55)"
                        strokeWidth={Math.max(1, counter)}
                        strokeDasharray={`${5 * counter} ${4 * counter}`}
                      />
                    );
                  })}
              </svg>
            )}

            {fogStyle === "player" && fogEnabled && (
              // Outside the grid stays dark for players.
              <svg
                className="absolute inset-0 pointer-events-none"
                width={geom.width_px}
                height={geom.height_px}
                aria-hidden
              >
                <path
                  fillRule="evenodd"
                  fill="rgb(8,5,3)"
                  d={`M0 0H${geom.width_px}V${geom.height_px}H0Z M${ox} ${oy}V${oy + gridH}H${ox + gridW}V${oy}Z`}
                />
              </svg>
            )}

            <canvas
              ref={fogRef}
              className="absolute pointer-events-none"
              style={{
                left: ox,
                top: oy,
                width: gridW,
                height: gridH,
                imageRendering: "pixelated",
              }}
              aria-hidden
            />

            <svg
              className="absolute inset-0 overflow-visible"
              width={geom.width_px}
              height={geom.height_px}
              viewBox={`0 0 ${geom.width_px} ${geom.height_px}`}
            >
              {geom.show_grid && (
                <g
                  pointerEvents="none"
                  stroke="rgba(255,240,220,0.28)"
                  strokeWidth={Math.max(0.6, counter)}
                >
                  {Array.from({ length: cols + 1 }, (_, i) => (
                    <line
                      key={`v${i}`}
                      x1={ox + i * cell}
                      y1={oy}
                      x2={ox + i * cell}
                      y2={oy + gridH}
                    />
                  ))}
                  {Array.from({ length: rows + 1 }, (_, i) => (
                    <line
                      key={`h${i}`}
                      x1={ox}
                      y1={oy + i * cell}
                      x2={ox + gridW}
                      y2={oy + i * cell}
                    />
                  ))}
                </g>
              )}

              {hoverCell && tool !== "move" && (
                <rect
                  pointerEvents="none"
                  x={ox + Math.floor(hoverCell.x) * cell}
                  y={oy + Math.floor(hoverCell.y) * cell}
                  width={cell}
                  height={cell}
                  fill="rgba(255,106,0,0.12)"
                  stroke="rgba(255,106,0,0.6)"
                  strokeWidth={counter}
                />
              )}

              {(tool === "reveal" || tool === "hide" || tool === "build") && hoverCell && (
                <circle
                  pointerEvents="none"
                  cx={ox + hoverCell.x * cell}
                  cy={oy + hoverCell.y * cell}
                  r={brushRadius * cell}
                  fill="none"
                  stroke={tool === "reveal" ? "#ffd27a" : "#8aa0b8"}
                  strokeDasharray={`${4 * counter} ${4 * counter}`}
                  strokeWidth={1.5 * counter}
                />
              )}

              {marks.map((m) => {
                const pts = fromStoredPoints(m.points);
                if (!pts.length) return null;
                const tappable = !!onMarkTap && (tool === "move" || tool === "measure");
                return (
                  <g
                    key={m.id}
                    data-mark-id={m.id}
                    opacity={m.dm_only ? 0.75 : 1}
                    style={{
                      cursor: tappable ? "pointer" : undefined,
                      pointerEvents: tappable ? "auto" : "none",
                    }}
                    onClick={
                      tappable
                        ? (e) => {
                            e.stopPropagation();
                            onMarkTap!(m);
                          }
                        : undefined
                    }
                  >
                    {areaShape(
                      m.kind,
                      pts,
                      m.color,
                      m.width,
                      undefined,
                      m.dm_only
                        ? ({ strokeDasharray: `${cell * 0.15} ${cell * 0.1}` } as any)
                        : undefined,
                    )}
                    {m.label && (
                      <text
                        x={toPx(pts[0]).x}
                        y={toPx(pts[0]).y - cell * 0.25}
                        fill={m.color}
                        fontSize={Math.max(10, cell * 0.32)}
                        stroke="rgba(0,0,0,0.7)"
                        strokeWidth={Math.max(2, cell * 0.06)}
                        paintOrder="stroke"
                        textAnchor="middle"
                      >
                        {m.label}
                        {m.dm_only ? " 🔒" : ""}
                      </text>
                    )}
                  </g>
                );
              })}

              {features
                .filter((f) => f.x2 != null && f.y2 != null)
                .map((f) => {
                  const a = toPx(f);
                  const b = toPx({ x: f.x2!, y: f.y2! });
                  const secret = f.kind === "secret_door";
                  const wall = f.kind === "wall";
                  const color = wall
                    ? "#9aa3ad"
                    : f.state === "locked"
                      ? "#b3261e"
                      : secret
                        ? "#b48cff"
                        : f.state === "open"
                          ? "#e8c07a"
                          : "#7a4a1e";
                  const tappable = !!onFeatureTap && tool === "move";
                  const w = Math.max(3, cell * 0.16);
                  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
                  return (
                    <g
                      key={f.id}
                      data-feature-id={f.id}
                      style={{
                        cursor: tappable ? "pointer" : undefined,
                        pointerEvents: tappable ? "auto" : "none",
                      }}
                      onClick={
                        tappable
                          ? (e) => {
                              e.stopPropagation();
                              onFeatureTap!(f);
                            }
                          : undefined
                      }
                      role={tappable ? "button" : undefined}
                      aria-label={
                        wall
                          ? "Wall (only you see it)"
                          : `${secret ? "Secret door" : "Door"}${f.label ? ` ${f.label}` : ""}, ${f.state ?? "closed"}${secret && !f.revealed ? ", players can't see it" : ""}`
                      }
                    >
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="transparent"
                        strokeWidth={cell * 0.6}
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="rgba(0,0,0,0.7)"
                        strokeWidth={w + Math.max(2, cell * 0.05)}
                        strokeLinecap="round"
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={color}
                        strokeWidth={w}
                        strokeLinecap="round"
                        strokeDasharray={
                          wall
                            ? `${cell * 0.3} ${cell * 0.08}`
                            : f.state === "open"
                              ? `${cell * 0.12} ${cell * 0.5}`
                              : secret && !f.revealed
                                ? `${cell * 0.1} ${cell * 0.12}`
                                : undefined
                        }
                      />
                      {!wall && f.state === "locked" && (
                        <text
                          x={mid.x}
                          y={mid.y + cell * 0.12}
                          fontSize={cell * 0.35}
                          textAnchor="middle"
                        >
                           </text>
                      )}
                    </g>
                  );
                })}

              {sight && sight.length > 0 && (
                <g pointerEvents="none" data-testid="battle-sight">
                  {sight.map((poly, i) => (
                    <path
                      key={i}
                      d={pathD(poly) + " Z"}
                      fill="rgba(120,200,255,0.10)"
                      stroke="rgba(120,200,255,0.55)"
                      strokeWidth={Math.max(1, 1.5 * counter)}
                    />
                  ))}
                </g>
              )}

              {tokens.some((t) => (t.aura_ft ?? 0) > 0) && (
                <g pointerEvents="none" data-testid="battle-auras">
                  {tokens.map((t) => {
                    const ft = t.aura_ft ?? 0;
                    if (ft <= 0) return null;
                    const pos = dragPos?.id === t.id ? dragPos.p : t;
                    const c = toPx(pos);
                    const r =
                      (ft / Math.max(1, geom.feet_per_cell) + Math.max(0.5, t.size) / 2) * cell;
                    const color = t.aura_color || "#7fd1ff";
                    return (
                      <circle
                        key={t.id}
                        cx={c.x}
                        cy={c.y}
                        r={r}
                        fill={color}
                        fillOpacity={0.13}
                        stroke={color}
                        strokeOpacity={0.7}
                        strokeWidth={Math.max(1, 2 * counter)}
                        strokeDasharray={`${6 * counter} ${4 * counter}`}
                      />
                    );
                  })}
                </g>
              )}

              {route.length > 0 && (
                <g pointerEvents="none" data-testid="battle-route">
                  <path
                    d={pathD(route)}
                    fill="none"
                    stroke="rgba(0,0,0,0.7)"
                    strokeWidth={Math.max(4, 7 * counter)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={pathD(route)}
                    fill="none"
                    stroke="#ffd27a"
                    strokeWidth={Math.max(2, 4 * counter)}
                    strokeDasharray={`${10 * counter} ${6 * counter}`}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {route.map((p, i) => (
                    <circle
                      key={i}
                      cx={toPx(p).x}
                      cy={toPx(p).y}
                      r={Math.max(3, 6 * counter)}
                      fill={i === 0 ? "#7fd18b" : "#ffd27a"}
                      stroke="#000"
                      strokeWidth={counter}
                    />
                  ))}
                  {routeLabel && (
                    <text
                      x={toPx(route[route.length - 1]).x + 10 * counter}
                      y={toPx(route[route.length - 1]).y - 10 * counter}
                      fontSize={16 * counter}
                      fill="#ffe7b8"
                      stroke="rgba(0,0,0,0.85)"
                      strokeWidth={4 * counter}
                      paintOrder="stroke"
                      fontWeight={700}
                    >
                      {routeLabel}
                    </text>
                  )}
                </g>
              )}

              {pings.map((pg) => {
                const c = toPx(pg);
                return (
                  <g key={pg.id} pointerEvents="none" className="bt-ping">
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={cell * 0.6}
                      fill="none"
                      stroke={pg.color}
                      strokeWidth={Math.max(2, 3 * counter)}
                    />
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={cell * 0.6}
                      fill="none"
                      stroke={pg.color}
                      strokeWidth={Math.max(2, 3 * counter)}
                    />
                    <circle cx={c.x} cy={c.y} r={Math.max(3, cell * 0.12)} fill={pg.color} />
                  </g>
                );
              })}

              {shapeCells.length > 0 && (
                <g pointerEvents="none" fill="rgba(255,106,0,0.28)">
                  {shapeCells.map((n) => (
                    <rect
                      key={n}
                      x={ox + (n % cols) * cell}
                      y={oy + Math.floor(n / cols) * cell}
                      width={cell}
                      height={cell}
                    />
                  ))}
                </g>
              )}

              {freePts.length > 1 && (
                <path
                  pointerEvents="none"
                  d={pathD(freePts)}
                  stroke={drawColor}
                  strokeWidth={Math.max(1.5, 0.12 * cell)}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {shape && (
                <g pointerEvents="none">
                  {shape.kind === "cut" ? (
                    <rect
                      x={ox + Math.min(shape.a.x, shape.b.x) * cell}
                      y={oy + Math.min(shape.a.y, shape.b.y) * cell}
                      width={Math.abs(shape.b.x - shape.a.x) * cell}
                      height={Math.abs(shape.b.y - shape.a.y) * cell}
                      fill="rgba(180,140,255,0.12)"
                      stroke="#b48cff"
                      strokeWidth={2 * counter}
                      strokeDasharray={`${3 * counter} ${3 * counter}`}
                    />
                  ) : shape.kind === "revealBox" || shape.kind === "hideBox" ? (
                    <rect
                      x={ox + Math.min(shape.a.x, shape.b.x) * cell}
                      y={oy + Math.min(shape.a.y, shape.b.y) * cell}
                      width={Math.abs(shape.b.x - shape.a.x) * cell}
                      height={Math.abs(shape.b.y - shape.a.y) * cell}
                      fill={
                        shape.kind === "revealBox"
                          ? "rgba(255,210,122,0.15)"
                          : "rgba(30,40,55,0.45)"
                      }
                      stroke={shape.kind === "revealBox" ? "#ffd27a" : "#8aa0b8"}
                      strokeWidth={2 * counter}
                      strokeDasharray={`${6 * counter} ${4 * counter}`}
                    />
                  ) : shape.kind === "buildBox" ? (
                    <rect
                      x={ox + Math.floor(Math.min(shape.a.x, shape.b.x)) * cell}
                      y={oy + Math.floor(Math.min(shape.a.y, shape.b.y)) * cell}
                      width={
                        (Math.ceil(Math.max(shape.a.x, shape.b.x)) -
                          Math.floor(Math.min(shape.a.x, shape.b.x))) *
                        cell
                      }
                      height={
                        (Math.ceil(Math.max(shape.a.y, shape.b.y)) -
                          Math.floor(Math.min(shape.a.y, shape.b.y))) *
                        cell
                      }
                      fill="rgba(255,210,122,0.15)"
                      stroke="#ffd27a"
                      strokeWidth={2 * counter}
                    />
                  ) : EDGE_TOOLS.has(shape.kind) ? (
                    (() => {
                      const d = snapDoor(shape.a, shape.b, cols, rows);
                      if (!d) return null;
                      return (
                        <line
                          x1={toPx(d.a).x}
                          y1={toPx(d.a).y}
                          x2={toPx(d.b).x}
                          y2={toPx(d.b).y}
                          stroke={
                            shape.kind === "door"
                              ? "#e8c07a"
                              : shape.kind === "wall"
                                ? "#9aa3ad"
                                : "#b48cff"
                          }
                          strokeWidth={Math.max(3, cell * 0.16)}
                          strokeLinecap="round"
                        />
                      );
                    })()
                  ) : shape.kind === "measure" ? (
                    <line
                      x1={toPx(shape.a).x}
                      y1={toPx(shape.a).y}
                      x2={toPx(shape.b).x}
                      y2={toPx(shape.b).y}
                      stroke="#ffd27a"
                      strokeWidth={3 * counter}
                      strokeDasharray={`${8 * counter} ${5 * counter}`}
                    />
                  ) : (
                    areaShape(shape.kind as AreaKind | "line", [shape.a, shape.b], drawColor, 0.12)
                  )}
                  {label && (
                    <text
                      x={toPx(shape.b).x + 10 * counter}
                      y={toPx(shape.b).y - 10 * counter}
                      fontSize={16 * counter}
                      fill="#ffe7b8"
                      stroke="rgba(0,0,0,0.85)"
                      strokeWidth={4 * counter}
                      paintOrder="stroke"
                      fontWeight={700}
                    >
                      {label}
                    </text>
                  )}
                </g>
              )}
            </svg>

            {pins.map((p) => {
              const q = toPx(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  data-pin-id={p.id}
                  className="bt-pin"
                  style={{
                    left: q.x,
                    top: q.y,
                    transform: `translate(-50%, -100%) scale(${counter})`,
                    opacity: p.dm_only ? 0.75 : 1,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPinTap?.(p);
                  }}
                  aria-label={`Pin: ${p.title}${p.dm_only ? " (only you can see this)" : ""}`}
                >
                  <span aria-hidden>{p.icon || <MapPinIcon aria-hidden="true" className="j-ico" />}</span>
                  {p.dm_only && (
                    <span className="bt-pin-lock" aria-hidden>
                      <LockIcon aria-hidden="true" className="j-ico" />
                    </span>
                  )}
                </button>
              );
            })}

            {features
              .filter((f) => f.x2 == null || f.y2 == null)
              .map((f) => {
                const q = toPx(f);
                const tappable = !!onFeatureTap && (tool === "move" || tool === "measure");
                const hiddenTrap = f.kind === "trap" && f.revealed === false;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-feature-id={f.id}
                    className={`bt-pin bt-feature ${hiddenTrap ? "is-secret" : ""}`}
                    style={{
                      left: q.x,
                      top: q.y,
                      transform: `translate(-50%, -50%) scale(${counter})`,
                      pointerEvents: tappable ? "auto" : "none",
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onFeatureTap?.(f);
                    }}
                    aria-label={`${f.kind === "trap" ? "Trap" : "Stairs or way out"}${f.label ? `: ${f.label}` : ""}${hiddenTrap ? " (players can't see it)" : ""}`}
                  >
                    <span aria-hidden>{f.kind === "trap" ? <TriangleAlertIcon aria-hidden="true" className="j-ico" /> : <FootprintsIcon aria-hidden="true" className="j-ico" />}</span>
                    {f.label && <span className="bt-feature-label"><GlyphLabel text={f.label} /></span>}
                  </button>
                );
              })}

            {tokens.map((t) => {
              const pos = dragPos?.id === t.id ? dragPos.p : t;
              const q = toPx(pos);
              const d = Math.max(0.5, t.size) * cell;
              const active = !!activeCombatantId && t.combatant_id === activeCombatantId;
              const selected = selectedTokenId === t.id;
              const draggable = tool === "move" && (canDragToken?.(t) ?? false);
              return (
                <div
                  key={t.id}
                  data-token-id={t.id}
                  className={`bt-token ${active ? "is-active" : ""} ${selected ? "is-selected" : ""} ${t.hidden ? "is-hidden" : ""} ${dragPos?.id === t.id ? "is-dragging" : ""}`}
                  style={{
                    left: q.x,
                    top: q.y,
                    width: d,
                    height: d,
                    ["--tok" as any]: t.color,
                    fontSize: Math.max(8, d * 0.36),
                    cursor: draggable ? "grab" : tool === "move" ? "pointer" : undefined,
                    pointerEvents: tool === "move" ? "auto" : "none",
                  }}
                  role="button"
                  tabIndex={tool === "move" ? 0 : -1}
                  aria-label={`${t.name}${active ? ", their turn" : ""}${t.hidden ? ", hidden from players" : ""}${t.elevation_ft ? `, ${elevationLabel(t.elevation_ft)}` : ""}${t.conditions?.length ? `, ${t.conditions.map((c) => conditionInfo(c)?.label ?? c).join(", ")}` : ""}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onTokenTap?.(t);
                    }
                  }}
                >
                  <span className="bt-token-face" aria-hidden>
                    {!t.icon && t.character_id && props.portraits?.[t.character_id] ? (
                      <img
                        className="bt-token-portrait"
                        src={props.portraits[t.character_id]}
                        alt=""
                        draggable={false}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : null}
                    {t.icon || initials(t.name)}
                  </span>
                  {!!t.elevation_ft && (
                    <span
                      className={`bt-token-elev ${t.elevation_ft < 0 ? "is-down" : ""}`}
                      style={{ transform: `scale(${Math.min(1.6, Math.max(1, counter))})` }}
                      aria-hidden
                    >
                      {t.elevation_ft > 0 ? "↑" : "↓"}
                      {Math.abs(t.elevation_ft)}
                    </span>
                  )}
                  {!!t.conditions?.length && (
                    <span
                      className="bt-token-conds"
                      style={{
                        transform: `translateX(-50%) scale(${Math.min(1.6, Math.max(1, counter))})`,
                      }}
                      aria-hidden
                    >
                      {t.conditions.slice(0, 4).map((c) => (
                        <span key={c} title={conditionInfo(c)?.label ?? c}>
                          {conditionInfo(c)?.icon ?? "•"}
                        </span>
                      ))}
                      {t.conditions.length > 4 && <span>+{t.conditions.length - 4}</span>}
                    </span>
                  )}
                  <span
                    className="bt-token-name"
                    style={{
                      fontSize:
                        Math.max(9, Math.min(14, d * 0.22)) * Math.min(1.6, Math.max(1, counter)),
                    }}
                  >
                    {t.name}
                    {t.hidden ? <> <EyeIcon aria-hidden="true" className="j-ico" /></> : ""}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {weather !== "none" && !failed && <WeatherLayer weather={weather} />}

        {!failed && imageUrl && !loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-xs italic text-[var(--color-muted)] pointer-events-none">
            Unrolling the map…
          </div>
        )}

        <div
          className="absolute right-2 bottom-2 flex gap-1 z-10"
          data-ui
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            className="j-map-tool"
            onClick={() => {
              const el = frameRef.current!;
              zoomAt(zoom * 1.3, el.clientWidth / 2, el.clientHeight / 2);
            }}
            aria-label="Zoom in"
          >
            <PlusIcon aria-hidden="true" className="j-ico" />
          </button>
          <button
            className="j-map-tool"
            onClick={() => {
              const el = frameRef.current!;
              zoomAt(zoom / 1.3, el.clientWidth / 2, el.clientHeight / 2);
            }}
            aria-label="Zoom out"
          >
            －
          </button>
          <button className="j-map-tool" onClick={fit} aria-label="Fit the map on screen">
            ⊙
          </button>
          <button
            className="j-map-tool"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "Leave full screen" : "Full screen"}
          >
            <MaximizeIcon aria-hidden="true" className="j-ico" />
          </button>
        </div>
      </div>
    </div>
  );
}
