import { useEffect, type RefObject } from "react";
import { scrollLeftToShow } from "@/lib/tabStrip";

/**
 * Keeps the open tab of a scrolling tab row on screen. Without this, a page
 * opened from search, a tour or a sample campaign can leave its tab scrolled
 * out of sight on a phone, so the row no longer shows where you are.
 */
export function useSelectedTabVisible(ref: RefObject<HTMLElement | null>, key: unknown) {
  useEffect(() => {
    const row = ref.current;
    if (!row || row.scrollWidth <= row.clientWidth) return;
    const tab = row.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!tab) return;
    const rowBox = row.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    const next = scrollLeftToShow({
      tabLeft: tabBox.left - rowBox.left + row.scrollLeft,
      tabWidth: tabBox.width,
      scrollLeft: row.scrollLeft,
      viewWidth: row.clientWidth,
    });
    if (next !== row.scrollLeft) row.scrollLeft = next;
  }, [ref, key]);
}
