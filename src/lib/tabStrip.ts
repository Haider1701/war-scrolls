/**
 * Where a scrolling row of tabs should sit so that one tab is fully on screen.
 * Returns the row's current scroll position when the tab is already visible,
 * so the row only moves when it has to.
 */
export function scrollLeftToShow(m: {
  tabLeft: number;   // tab's left edge, measured from the start of the row's content
  tabWidth: number;
  scrollLeft: number; // how far the row is scrolled now
  viewWidth: number;  // visible width of the row
  pad?: number;       // room to leave beside the tab so its neighbour peeks in
}): number {
  const pad = m.pad ?? 24;
  const left = m.tabLeft - pad;
  const right = m.tabLeft + m.tabWidth + pad;
  if (left >= m.scrollLeft && right <= m.scrollLeft + m.viewWidth) return m.scrollLeft;
  if (m.tabWidth + 2 * pad >= m.viewWidth || left < m.scrollLeft) return Math.max(0, left);
  return Math.max(0, right - m.viewWidth);
}
