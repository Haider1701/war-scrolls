import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  readNavCollapsed,
  saveNavCollapsed,
  saveNavLayout,
  splitTabLabel,
  type NavGroup,
  type NavItem,
} from "@/lib/navLayout";
import { Glyph } from "@/components/ui/Glyph";

export type SidebarItem = NavItem & { badge?: ReactNode };

/**
 * The list of pages on the left, for tablets and laptops (hidden on phones,
 * which keep the row of tabs). Pages come in groups; the open page is lit.
 * It folds down to a strip of icons, and that choice is saved on the device.
 */
export function PageSidebar({
  groups,
  active,
  onSelect,
  label,
  top = 0,
  fill = false,
  header,
}: {
  groups: NavGroup<SidebarItem>[];
  /** The open page, or null when something else (a menu page) is showing. */
  active: string | null;
  onSelect: (id: string) => void;
  /** Accessible name, e.g. "Journal pages". */
  label: string;
  /** Distance from the top of the window to stick at (the sticky header's height). */
  top?: number;
  /** Fill the parent's height instead of sticking under a header. */
  fill?: boolean;
  /** Shown above the groups when the sidebar is wide (e.g. the campaign's name). */
  header?: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const update = () => setCollapsed(readNavCollapsed());
    update();
    window.addEventListener("ember:nav-layout", update);
    return () => window.removeEventListener("ember:nav-layout", update);
  }, []);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    saveNavCollapsed(next);
  }

  // Up/Down move between pages, Home/End jump to the first/last. Enter or a tap opens.
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".j-side-item"));
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i === -1) return;
    e.preventDefault();
    let next = i;
    if (e.key === "ArrowDown") next = (i + 1) % items.length;
    if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = items.length - 1;
    items[next].focus();
    items[next].scrollIntoView?.({ block: "nearest" });
  }

  return (
    <nav
      aria-label={label}
      data-collapsed={collapsed ? "true" : "false"}
      className="j-side hidden md:flex flex-col shrink-0"
      style={
        fill ? { height: "100%" } : { position: "sticky", top, height: `calc(100dvh - ${top}px)` }
      }
    >
      <div className="j-side-top">
        {!collapsed && header && <div className="min-w-0 flex-1">{header}</div>}
        <button
          type="button"
          className="j-side-fold"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Show page names" : "Show icons only"}
          title={collapsed ? "Show page names" : "Show icons only"}
        >
          <span aria-hidden="true">{collapsed ? "»" : "«"}</span>
        </button>
      </div>
      <div className="j-side-scroll j-scroll" onKeyDown={onKeyDown}>
        {groups.map((g) => (
          <div key={g.title} className="j-side-group" role="group" aria-label={g.title}>
            {!collapsed ? (
              <div className="j-side-title">{g.title}</div>
            ) : (
              <div className="j-side-rule" aria-hidden="true" />
            )}
            {g.items.map((item) => {
              const parsed = splitTabLabel(item.label);
              const icon = item.icon ?? parsed.icon;
              const text = parsed.text;
              const current = active === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="j-side-item"
                  aria-current={current ? "page" : undefined}
                  aria-label={collapsed ? text : undefined}
                  title={collapsed ? text : undefined}
                  onClick={() => onSelect(item.id)}
                >
                  <span className="j-side-icon" aria-hidden="true">
                    <Glyph g={icon} />
                  </span>
                  {!collapsed && <span className="j-side-text">{text}</span>}
                  {item.badge && <span className="j-side-badge">{item.badge}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!collapsed && (
        <button type="button" className="j-side-switch" onClick={() => saveNavLayout("top")}>
          Show pages as tabs on top
        </button>
      )}
    </nav>
  );
}
