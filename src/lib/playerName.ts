/** The name a player shows to their DM, and how requests show it. */

export const PLAYER_NAME_MAX = 40;

/** Trims, joins spaces and drops control characters; returns "" when nothing is left. */
export function cleanPlayerName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PLAYER_NAME_MAX)
    .trim();
}

/** "Haider (as Elara)", or just the player's name when no character is shared. */
export function playerWithCharacter(
  playerName: string | null | undefined,
  characterName?: string | null,
): string {
  const player = cleanPlayerName(playerName ?? "") || "Unknown player";
  const character = (characterName ?? "").trim();
  return character ? `${player} (as ${character})` : player;
}
