import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TOURS, TOUR_REPLAY_EVENT, hasSeenTour, markTourSeen, placeTip, type Box, type TourKind } from "@/lib/tour";

const LABEL: Record<TourKind, string> = { player: "Tip", dm: "DM tip", guest: "Tip" };

function findTarget(selector?: string): Box | null {
  if (!selector || typeof document === "undefined") return null;
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  if (r.bottom < 0 || r.top > window.innerHeight) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/**
 * A short tour shown the first time someone opens their journal, the DM Dashboard or
 * guest mode. A step with a target points at that part of the screen. Skip ends it.
 */
export function FirstRunTour({ kind }: { kind: TourKind }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const steps = TOURS[kind];

  useEffect(() => {
    // Wait a beat so the page has turned in before the tour appears.
    const t = window.setTimeout(() => { if (!hasSeenTour(kind)) setOpen(true); }, 600);
    const replay = () => { setStep(0); setOpen(true); };
    window.addEventListener(TOUR_REPLAY_EVENT, replay);
    return () => { window.clearTimeout(t); window.removeEventListener(TOUR_REPLAY_EVENT, replay); };
  }, [kind]);

  const s = steps[Math.min(step, steps.length - 1)];

  const measure = useCallback(() => {
    if (!open) return;
    const b = findTarget(s.target);
    setBox(b);
    const card = cardRef.current;
    if (b && card) {
      const p = placeTip(b, { width: card.offsetWidth, height: card.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      setPos({ top: p.top, left: p.left });
    } else setPos(null);
  }, [open, s]);

  useLayoutEffect(() => { measure(); }, [measure, step]);
  // The card's size is known only once it is drawn in its pointing form, so place it again.
  useLayoutEffect(() => { if (box && !pos) measure(); }, [box, pos, measure]);
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [open, measure]);

  useEffect(() => { if (open) nextRef.current?.focus(); }, [open, step]);

  if (!open) return null;
  const last = step === steps.length - 1;
  const close = () => { markTourSeen(kind); setOpen(false); };
  const width = "min(28rem, calc(100vw - 16px))";

  return (
    <div className={`fixed inset-0 z-[80] ${box ? "" : "flex items-end sm:items-center justify-center bg-black/55 p-3"}`} data-testid={`tour-${kind}`}>
      {box && (
        <div
          aria-hidden
          className="fixed rounded-lg pointer-events-none transition-all duration-200"
          style={{
            top: box.top - 6, left: box.left - 6, width: box.width + 12, height: box.height + 12,
            boxShadow: "0 0 0 3px var(--color-flame), 0 0 24px 6px rgba(255,106,0,0.55), 0 0 0 9999px rgba(0,0,0,0.55)",
          }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className={`j-page w-full max-w-md p-5 shadow-2xl ${box ? "fixed" : ""}`}
        style={box ? { top: pos?.top ?? 8, left: pos?.left ?? 8, width, visibility: pos ? "visible" : "hidden" } : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
          // Arrow keys page through the tips, like turning pages.
          if (e.key === "ArrowRight" && !last) { e.preventDefault(); setStep(step + 1); }
          if (e.key === "ArrowLeft" && step > 0) { e.preventDefault(); setStep(step - 1); }
          if (e.key === "Tab") {
            // Keep focus on the tour's own buttons.
            const btns = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
            const i = btns.indexOf(document.activeElement as HTMLButtonElement);
            e.preventDefault();
            btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
          }
        }}
      >
        <div className="text-sm text-[var(--color-muted)]">
          {LABEL[kind]} {step + 1} of {steps.length}
        </div>
        <h2 id="tour-title" className="j-h text-xl mt-1 j-glow-text">{s.title}</h2>
        <p id="tour-body" className="mt-2 text-[var(--color-ink)]">{s.body}</p>
        <div className="mt-3 flex gap-1" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-[var(--color-flame)]" : "bg-[rgba(255,255,255,0.15)]"}`} />
          ))}
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button className="wl-link text-sm px-1 py-1" onClick={close}>Skip tips</button>
          <div className="flex-1" />
          {step > 0 && <button className="j-btn j-btn-ghost !py-1.5 text-sm" onClick={() => setStep(step - 1)}>Back</button>}
          <button ref={nextRef} className="j-btn j-btn-primary !py-1.5 !px-5 text-sm" onClick={() => (last ? close() : setStep(step + 1))}>
            {last ? (kind === "guest" ? "Start exploring" : "Start playing") : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
