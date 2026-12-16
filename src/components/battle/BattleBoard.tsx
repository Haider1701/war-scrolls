import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BattleMark, BattlePin, BattleToken } from "@/lib/battleApi";
import {
  areaCells,
  clamp,
  conePoints,
  describeArea,
  distanceFeet,
  formatFeet,
  fromStoredPoints,
  rayPoints,
  type AreaKind,
  type DistanceRule,
  type Pt,
} from "@/lib/battleMap";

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
  | AreaKind;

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
  } = props;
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
    if ((e.target as HTMLElement).closest("[data-pin-id],[data-mark-id],[data-ui]")) return;
    switch (tool) {
      case "move":
      case "token":
      case "pin":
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
          (tool === "token" || tool === "pin") &&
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
        else if (!tiny && (tool === "line" || AREA_TOOLS.has(tool)))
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
      return formatFeet(distanceFeet(a, b, geom.feet_per_cell, distanceRule));
    if (AREA_TOOLS.has(kind)) return describeArea(kind as AreaKind, a, b, geom.feet_per_cell);
    if (kind === "revealBox") return "Show this area";
    if (kind === "hideBox") return "Hide this area";
    return null;
  })();

  const cursor =
    tool === "move" ? "grab" : tool === "token" || tool === "pin" ? "copy" : "crosshair";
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
        style={{ cursor, height: fullscreen ? "100%" : undefined }}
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
            <div className="text-3xl">🗺️</div>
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
                ⟳ Try again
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

              {(tool === "reveal" || tool === "hide") && hoverCell && (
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
                  {shape.kind === "revealBox" || shape.kind === "hideBox" ? (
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
                  <span aria-hidden>{p.icon || "📍"}</span>
                  {p.dm_only && (
                    <span className="bt-pin-lock" aria-hidden>
                      🔒
                    </span>
                  )}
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
                  aria-label={`${t.name}${active ? ", their turn" : ""}${t.hidden ? ", hidden from players" : ""}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onTokenTap?.(t);
                    }
                  }}
                >
                  <span className="bt-token-face" aria-hidden>
                    {t.icon || initials(t.name)}
                  </span>
                  <span
                    className="bt-token-name"
                    style={{
                      fontSize:
                        Math.max(9, Math.min(14, d * 0.22)) * Math.min(1.6, Math.max(1, counter)),
                    }}
                  >
                    {t.name}
                    {t.hidden ? " 👁️" : ""}
                  </span>
                </div>
              );
            })}
          </div>
        )}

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
            ＋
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
            ⛶
          </button>
        </div>
      </div>
    </div>
  );
}
