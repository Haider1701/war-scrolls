import { openSide, type Side } from "@/lib/side";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

/**
 * Player | Dungeon Master switch for the top bar. The two sides are separate
 * screens, so neither is reached through the hamburger menu.
 */
export function SideSwitch({ current, compact = false, badge = 0 }: { current: Side; compact?: boolean; badge?: number }) {
  const sides: { id: Side; icon: string; label: string }[] = [
    { id: "player", icon: "🎭", label: "Player" },
    { id: "dm", icon: "🏰", label: "Dungeon Master" },
  ];
  return (
    <div className="j-side-switch shrink-0" role="group" aria-label="Switch between player and Dungeon Master">
      {sides.map((s) => {
        const active = s.id === current;
        return (
          <button
            key={s.id}
            type="button"
            className="j-side-btn"
            aria-pressed={active}
            title={s.id === "dm" ? "Dungeon Master side" : "Player side"}
            onClick={() => { if (!active) openSide(s.id); }}
          >
            <span aria-hidden="true"><Glyph g={s.icon} /></span>
            <span className={compact ? "hidden md:inline" : ""}><GlyphLabel text={s.label} /></span>
            {s.id === "dm" && badge > 0 && !active && <span className="j-menu-count" aria-label={`${badge} new`}>{badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
