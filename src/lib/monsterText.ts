/** Open5e mixes "Humanoid" and "humanoid" (and "Large"/"large") across its
 *  sources, which put the same type twice in the DM's type filter. Capitalise
 *  the first letter so each type and size reads one way. */
export function capFirst(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
