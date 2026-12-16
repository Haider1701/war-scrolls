/**
 * Which campaign the DM Dashboard shows after its list reloads.
 *
 * - Keep the open campaign while it still exists.
 * - If the DM chose "no campaign" on purpose (the New campaign form, or the
 *   phone's back-to-list button), keep it that way, so a reload doesn't pull
 *   them away from the form or the list.
 * - Otherwise open the first campaign.
 */
export function pickCampaignAfterLoad(
  prev: string | null,
  ids: readonly string[],
  keepNone: boolean,
): string | null {
  if (prev && ids.includes(prev)) return prev;
  if (keepNone) return null;
  return ids[0] ?? null;
}
