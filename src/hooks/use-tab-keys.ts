import type { KeyboardEvent } from "react";

/**
 * Arrow-key movement for a row of role="tab" buttons (WAI-ARIA tabs pattern):
 * Left/Right move to the previous/next tab, Home/End to the first/last, and
 * the tab that gets focus is opened.
 */
export function onTabListKeyDown(e: KeyboardEvent<HTMLElement>) {
  const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
  if (!keys.includes(e.key)) return;
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'));
  if (tabs.length === 0) return;
  const current = tabs.indexOf(document.activeElement as HTMLElement);
  if (current === -1) return;
  e.preventDefault();
  e.stopPropagation();
  let next = current;
  if (e.key === "ArrowRight") next = (current + 1) % tabs.length;
  if (e.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
  if (e.key === "Home") next = 0;
  if (e.key === "End") next = tabs.length - 1;
  tabs[next].focus();
  tabs[next].scrollIntoView?.({ block: "nearest", inline: "nearest" });
  tabs[next].click();
}
