import { useRef, useState } from "react";
import { PlusIcon } from "lucide-react";

const MIN = 1;
const MAX = 5;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A picture you can zoom (buttons, mouse wheel, pinch) and drag around. Used for maps and picture handouts. */
export function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ dist: number; scale: number } | null>(null);

  function zoomTo(next: number) {
    const s = clamp(next, MIN, MAX);
    setScale(s);
    if (s === 1) setPos({ x: 0, y: 0 });
  }
  function onPointerDown(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchStart.current.dist > 0) zoomTo(pinchStart.current.scale * (dist / pinchStart.current.dist));
      return;
    }
    if (scale > 1) setPos((p) => ({ x: p.x + (e.clientX - prev.x), y: p.y + (e.clientY - prev.y) }));
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
  }

  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-md bg-[rgba(0,0,0,.35)]"
      style={{ touchAction: "none", cursor: scale > 1 ? "grab" : "zoom-in" }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onWheel={(e) => zoomTo(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15))}
      onDoubleClick={() => zoomTo(scale > 1 ? 1 : 2.5)}>
      <img src={src} alt={alt} draggable={false} className="absolute inset-0 h-full w-full select-none object-contain"
        style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`, transformOrigin: "center", transition: pointers.current.size ? "none" : "transform .12s ease-out" }} />
    </div>
    <div className="flex items-center justify-center gap-2 text-xs">
      <button className="j-btn j-btn-ghost !py-1 !px-3" onClick={() => zoomTo(scale / 1.4)} disabled={scale <= MIN} aria-label="Zoom out">−</button>
      <span className="w-12 text-center text-[var(--color-muted)]" aria-live="polite">{Math.round(scale * 100)}%</span>
      <button className="j-btn j-btn-ghost !py-1 !px-3" onClick={() => zoomTo(scale * 1.4)} disabled={scale >= MAX} aria-label="Zoom in"><PlusIcon aria-hidden="true" className="j-ico" /></button>
      <button className="j-btn j-btn-ghost !py-1 !px-3" onClick={() => zoomTo(1)} disabled={scale === 1}>Fit</button>
      <span className="hidden sm:inline text-[var(--color-muted)]">Scroll or pinch to zoom, drag to move</span>
    </div>
  </div>;
}
