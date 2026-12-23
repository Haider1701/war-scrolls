import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "lucide-react";

/**
 * The slide-in drawer behind every ☰ menu (journal and Dungeon Master side):
 * backdrop, close button, Escape, focus trap and arrow keys across rows.
 * The menu's rows come from `children`, which gets a `close` to call after a pick.
 */
export function MenuDrawer({
  id,
  label,
  onClose,
  children,
}: {
  id: string;
  label: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const drawerRef = useRef<HTMLElement | null>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closing) return;
    const reduced = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, reduced ? 0 : 240);
  }, [closing, onClose]);

  useEffect(() => () => { if (closeTimer.current) window.clearTimeout(closeTimer.current); }, []);

  function focusables(): HTMLElement[] {
    const root = drawerRef.current;
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
  }

  // Initial focus inside the drawer
  useEffect(() => {
    const first = focusables()[0];
    first?.focus();
  }, []);

  // Escape to close, Tab focus trap, arrow-key navigation across menu rows
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const root = drawerRef.current;
      if (!root) return;
      if (e.key === "Escape") { e.stopPropagation(); requestClose(); return; }

      if (e.key === "Tab") {
        const items = focusables();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !root.contains(active)) { e.preventDefault(); first.focus(); return; }
        if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const rows = Array.from(root.querySelectorAll<HTMLElement>(".j-menu-item"));
        if (rows.length === 0) return;
        const i = rows.indexOf(document.activeElement as HTMLElement);
        if (i === -1) return;
        e.preventDefault();
        const next = e.key === "ArrowDown"
          ? rows[(i + 1) % rows.length]
          : rows[(i - 1 + rows.length) % rows.length];
        next.focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [requestClose]);

  const state = closing ? "closed" : "open";

  // Render into <body>: a header with a backdrop blur traps "fixed" children
  // inside its own box, which cut the menu down to the header's height.
  // Outside the header it covers the whole screen.
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[80] bg-black/60 j-backdrop"
        data-state={state}
        onClick={requestClose}
        aria-hidden="true"
      />
      <aside
        ref={drawerRef}
        id={id}
        className="fixed right-0 top-0 bottom-0 z-[90] w-full md:w-[420px] j-page j-drawer shadow-2xl flex flex-col"
        data-state={state}
        style={{ borderRadius: 0 }}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <div className="j-spine" />
        <div className="relative z-10 shrink-0 flex items-center justify-between px-5 py-4 pl-8 bg-[color-mix(in_oklab,var(--color-page)_92%,transparent)] border-b border-[rgba(255,106,0,0.2)]">
          <h2 className="j-h text-xl">Menu</h2>
          <button
            onClick={requestClose}
            aria-label="Close menu"
            className="j-btn j-btn-ghost !py-1 !px-3 text-xl j-icon-btn"
          ><XIcon aria-hidden="true" className="j-ico" /></button>
        </div>
        {/* Only this part scrolls, so the scrollbar starts under the title. */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain j-scroll p-5 pl-8">
          {children(requestClose)}
        </div>
      </aside>
    </>,
    document.body,
  );
}
