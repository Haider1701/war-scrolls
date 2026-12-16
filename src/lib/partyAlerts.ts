/** Alerts for the whole table when someone in the party goes down, gets back up, is stable or dies. */
export type AlertRow = {
  membership_id: string;
  player_user_id?: string | null;
  name: string | null;
  hp_current: number;
  death_save_successes: number;
  death_save_failures: number;
};

export type PartyAlert = { id: string; tone: "danger" | "good"; text: string };

export function partyAlerts(
  prev: AlertRow[] | null,
  next: AlertRow[],
  selfUserId?: string,
): PartyAlert[] {
  if (!prev) return [];
  const before = new Map(prev.map((r) => [r.membership_id, r]));
  const out: PartyAlert[] = [];
  for (const r of next) {
    const p = before.get(r.membership_id);
    if (!p) continue;
    if (selfUserId && r.player_user_id === selfUserId) continue;
    const name = r.name?.trim() || "A party member";
    const wasDown = p.hp_current <= 0;
    const isDown = r.hp_current <= 0;
    if (!wasDown && isDown) {
      out.push({
        id: `${r.membership_id}:down`,
        tone: "danger",
        text: `⚠️ ${name} is down at 0 HP and needs help!`,
      });
    } else if (wasDown && !isDown) {
      out.push({
        id: `${r.membership_id}:up`,
        tone: "good",
        text: `💚 ${name} is back on their feet.`,
      });
    } else if (isDown) {
      if (p.death_save_failures < 3 && r.death_save_failures >= 3) {
        out.push({
          id: `${r.membership_id}:dead`,
          tone: "danger",
          text: `💀 ${name} failed their third death save.`,
        });
      } else if (p.death_save_successes < 3 && r.death_save_successes >= 3) {
        out.push({ id: `${r.membership_id}:stable`, tone: "good", text: `🕯️ ${name} is stable.` });
      } else if (r.death_save_failures > p.death_save_failures) {
        out.push({
          id: `${r.membership_id}:fail${r.death_save_failures}`,
          tone: "danger",
          text: `⚠️ ${name} failed a death save (${r.death_save_failures}/3).`,
        });
      }
    }
  }
  return out;
}
