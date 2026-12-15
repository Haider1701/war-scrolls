import { useEffect, useRef, useState } from "react";
import { TOURS, TOUR_REPLAY_EVENT, hasSeenTour, markTourSeen, type TourKind } from "@/lib/tour";

/** A short welcome shown the first time someone opens their journal or the DM Dashboard. */
export function FirstRunTour({ kind }: { kind: TourKind }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const steps = TOURS[kind];

  useEffect(() => {
    // Wait a beat so the page has turned in before the tour appears.
    const t = window.setTimeout(() => { if (!hasSeenTour(kind)) setOpen(true); }, 600);
    const replay = () => { setStep(0); setOpen(true); };
    window.addEventListener(TOUR_REPLAY_EVENT, replay);
    return () => { window.clearTimeout(t); window.removeEventListener(TOUR_REPLAY_EVENT, replay); };
  }, [kind]);

  useEffect(() => { if (open) nextRef.current?.focus(); }, [open, step]);

  if (!open) return null;
  const last = step === steps.length - 1;
  const close = () => { markTourSeen(kind); setOpen(false); };
  const s = steps[step];

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55 p-3">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="j-page w-full max-w-md p-5 shadow-2xl"
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
          if (e.key === "Tab") {
            // Keep focus on the tour's own buttons.
            const btns = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
            const i = btns.indexOf(document.activeElement as HTMLButtonElement);
            e.preventDefault();
            btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
          }
        }}
      >
        <div className="text-xs uppercase tracking-widest text-[var(--color-muted)]">
          {kind === "dm" ? "DM tour" : "Quick tour"} · {step + 1} of {steps.length}
        </div>
        <h2 id="tour-title" className="j-h text-xl mt-1 j-glow-text">{s.title}</h2>
        <p id="tour-body" className="mt-2 text-[var(--color-ink)]">{s.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <button className="j-btn j-btn-ghost !py-1 text-sm" onClick={close}>Skip</button>
          <div className="flex-1" />
          {step > 0 && <button className="j-btn j-btn-ghost !py-1 text-sm" onClick={() => setStep(step - 1)}>Back</button>}
          <button ref={nextRef} className="j-btn !py-1 text-sm" onClick={() => (last ? close() : setStep(step + 1))}>
            {last ? "Start playing" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
