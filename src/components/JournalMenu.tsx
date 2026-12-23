import type { Character } from "@/lib/types";
import { CampaignBadge } from "./CampaignBadge";
import { usePlayerNotifications } from "./PlayerNotifications";
import { MENU_PAGES, type MenuPageId } from "@/lib/menuPages";
import { openSide } from "@/lib/side";
import { replayTours } from "@/lib/tour";
import { MenuDrawer } from "./MenuDrawer";
import { CastleIcon, CircleHelpIcon, DoorOpenIcon } from "lucide-react";
import { Glyph } from "@/components/ui/Glyph";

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

  return (
    <MenuDrawer id="journal-menu-drawer" label="Journal menu" onClose={onClose}>
      {(close) => {
        const go = (page: MenuPageId, opts?: { highlightGm?: boolean }) => { onOpenPage(page, opts); close(); };
        return (
          <>
          {activeChar && activeChar.character_type === "player" && (
            <div className="mb-4"><CampaignBadge userId={userId} characterId={activeChar.id} /></div>
          )}
          <nav className="j-nav-group" aria-label="Journal pages">
            <button
              className="j-menu-item"
              onClick={() => { close(); openSide("dm"); }}
            >
              <span><span aria-hidden="true"><CastleIcon aria-hidden="true" className="j-ico" /> </span>Dungeon Master Dashboard</span>
              {isDm && !!dmBadge && <span className="j-menu-count">{dmBadge}</span>}
            </button>
            {MENU_PAGES.map((p) => (
              <button
                key={p.id}
                className="j-menu-item"
                aria-current={currentPage === p.id ? "page" : undefined}
                onClick={() => go(p.id)}
              >
                <span><span aria-hidden="true"><Glyph g={p.icon} /> </span>{p.title}</span>
                {p.id === "notifications" && pending > 0 && <span className="j-menu-count">{pending}</span>}
              </button>
            ))}
            <button className="j-menu-item" onClick={() => { close(); replayTours(); }}>
              <span><span aria-hidden="true"><CircleHelpIcon aria-hidden="true" className="j-ico" /> </span>Quick Tour</span>
            </button>
          </nav>
          <div className="border-t border-[rgba(255,106,0,0.2)] my-4" />
          <nav className="j-nav-group" aria-label="Account">
            <button className="j-menu-item" onClick={onSignOut}>
              <span><span aria-hidden="true"><DoorOpenIcon aria-hidden="true" className="j-ico" /> </span>Sign Out</span>
            </button>
          </nav>
          </>
        );
      }}
    </MenuDrawer>
  );
}
