import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Character } from "@/lib/types";
import { CampaignBadge } from "./CampaignBadge";
import { usePlayerNotifications } from "./PlayerNotifications";
import { MENU_PAGES, type MenuPageId } from "@/lib/menuPages";
import { openSide } from "@/lib/side";
import { replayTours } from "@/lib/tour";

/**
 * The ☰ menu: only a list of page titles. Each title opens its own full page
 * in the journal (or the Dungeon Master side), so nothing is crammed inside
 * the menu itself.
 */
export function JournalMenu({
  userId,
  characters,
  activeCharacterId,
  currentPage,
  isDm,
  dmBadge,
  onOpenPage,
  onClose,
  onSignOut,
}: {
  userId: string;
  characters: Character[];
  activeCharacterId: string;
  currentPage: MenuPageId | null;
  isDm: boolean;
  dmBadge?: number;
  onOpenPage: (page: MenuPageId, opts?: { highlightGm?: boolean }) => void;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const activeChar = characters.find((c) => c.id === activeCharacterId) ?? null;
  const { pending } = usePlayerNotifications(userId);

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

  function go(page: MenuPageId, opts?: { highlightGm?: boolean }) {
    onOpenPage(page, opts);
    requestClose();
  }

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

  // Render into <body>: the journal header uses a backdrop blur, and a blurred
  // parent traps "fixed" children inside its own box, which cut the menu down
  // to the header's height. Outside the header it covers the whole screen.
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[80] bg-black/60 j-backdrop"
        data-state={state}
        onClick={requestClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside
        ref={drawerRef as any}
        id="journal-menu-drawer"
        className="fixed right-0 top-0 bottom-0 z-[90] w-full md:w-[420px] j-page j-drawer shadow-2xl flex flex-col"
        data-state={state}
        style={{ borderRadius: 0 }}
        role="dialog"
        aria-modal="true"
        aria-label="Journal menu"
      >
        <div className="j-spine" />
        <div className="relative z-10 shrink-0 flex items-center justify-between px-5 py-4 pl-8 bg-[color-mix(in_oklab,var(--color-page)_92%,transparent)] border-b border-[rgba(255,106,0,0.2)]">
          <h2 className="j-h text-xl">Menu</h2>
          <button
            onClick={requestClose}
            aria-label="Close menu"
            className="j-btn j-btn-ghost !py-1 !px-3 text-xl"
          >✕</button>
        </div>

        {/* Only this part scrolls, so the scrollbar starts under the title. */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain j-scroll p-5 pl-8">
          {activeChar && activeChar.character_type === "player" && (
            <div className="mb-4"><CampaignBadge userId={userId} characterId={activeChar.id} /></div>
          )}
          <nav className="j-nav-group" aria-label="Journal pages">
            <button
              className="j-menu-item"
              onClick={() => {
                if (isDm) { requestClose(); openSide("dm"); }
                else go("settings", { highlightGm: true });
              }}
            >
              <span><span aria-hidden="true">🏰 </span>Dungeon Master Dashboard</span>
              {isDm && !!dmBadge && <span className="j-menu-count">{dmBadge}</span>}
            </button>
            {MENU_PAGES.map((p) => (
              <button
                key={p.id}
                className="j-menu-item"
                aria-current={currentPage === p.id ? "page" : undefined}
                onClick={() => go(p.id)}
              >
                <span><span aria-hidden="true">{p.icon} </span>{p.title}</span>
                {p.id === "notifications" && pending > 0 && <span className="j-menu-count">{pending}</span>}
              </button>
            ))}
            <button className="j-menu-item" onClick={() => { requestClose(); replayTours(); }}>
              <span><span aria-hidden="true">❔ </span>Quick Tour</span>
            </button>
          </nav>
          <div className="border-t border-[rgba(255,106,0,0.2)] my-4" />
          <nav className="j-nav-group" aria-label="Account">
            <button className="j-menu-item" onClick={onSignOut}>
              <span><span aria-hidden="true">🚪 </span>Sign Out</span>
            </button>
          </nav>
        </div>
      </aside>
    </>,
    document.body,
  );
}
