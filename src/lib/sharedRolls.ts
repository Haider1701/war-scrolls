// Shared dice rolls: the dice are rolled in the database (share_roll), so the
// result the party sees can't be typed in by hand. This file turns a roll
// request into the database call and turns the saved roll back into the popup.
import type { RollMode } from "./dice";

export type RollVisibility = "party" | "dm";
export type ShareSetting = RollVisibility | "off";

export type ShareableRequest =
  | { kind: "skill"; label: string; modifier: number }
  | { kind: "save"; label: string; modifier: number }
  | { kind: "attack"; label: string; attackBonus: number; damageFormula: string }
  | { kind: "die"; label: string; sides: number; modifier?: number }
  | { kind: "formula"; label: string; formula: string };

export type SharedRoll = {
  id: string;
  campaign_id: string;
  character_id: string | null;
  roller_user_id: string;
  roller_name: string;
  kind: "check" | "skill" | "save" | "attack" | "initiative" | "die" | "formula";
  label: string;
  mode: RollMode;
  visibility: RollVisibility;
  dice: number[];
  modifier: number;
  total: number;
  breakdown: string;
  damage_total: number | null;
  damage_breakdown: string | null;
  crit: "hit" | "miss" | null;
  created_at: string;
};

export type ShareArgs = {
  _campaign_id: string;
  _character_id: string | null;
  _kind: SharedRoll["kind"];
  _label: string;
  _modifier: number;
  _sides: number;
  _count: number;
  _formula: string | null;
  _mode: RollMode;
  _visibility: RollVisibility;
};

/** The database refuses modifiers outside this range; such rolls stay on this device. */
export const MAX_SHARED_MODIFIER = 50;

/** The dice part of a damage cell, e.g. "1d8 + 3 slashing" -> "1d8+3" ("" when there is none). */
export function damageDice(text: string | null | undefined) {
  const m = String(text ?? "")
    .replace(/\s+/g, "")
    .match(/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*/i);
  return m ? m[0].slice(0, 60) : "";
}

const clampLabel = (s: string) => (s.trim() || "Roll").slice(0, 80);

/** Builds the share_roll() arguments, or null when this roll can't be shared. */
export function toShareArgs(
  req: ShareableRequest,
  mode: RollMode,
  visibility: RollVisibility,
  campaignId: string,
  characterId: string | null,
): ShareArgs | null {
  const base = {
    _campaign_id: campaignId,
    _character_id: characterId,
    _mode: mode,
    _visibility: visibility,
    _sides: 20,
    _count: 1,
    _formula: null as string | null,
  };
  let args: ShareArgs;
  if (req.kind === "skill" || req.kind === "save") {
    args = {
      ...base,
      _kind: req.kind,
      _label: clampLabel(req.label),
      _modifier: Math.trunc(req.modifier || 0),
    };
  } else if (req.kind === "attack") {
    args = {
      ...base,
      _kind: "attack",
      _label: clampLabel(req.label),
      _modifier: Math.trunc(req.attackBonus || 0),
      _formula: damageDice(req.damageFormula) || null,
    };
  } else if (req.kind === "die") {
    if (!Number.isFinite(req.sides) || req.sides < 2 || req.sides > 1000) return null;
    args = {
      ...base,
      _kind: "die",
      _label: clampLabel(req.label || `d${req.sides}`),
      _modifier: Math.trunc(req.modifier ?? 0),
      _sides: Math.trunc(req.sides),
    };
  } else {
    const f = (req.formula || "").replace(/\s+/g, "");
    if (!f || f.length > 60 || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i.test(f)) return null;
    args = {
      ...base,
      _kind: "formula",
      _label: clampLabel(req.label || f),
      _modifier: 0,
      _formula: f,
    };
  }
  if (Math.abs(args._modifier) > MAX_SHARED_MODIFIER) return null;
  return args;
}

const D20_KINDS = new Set(["check", "skill", "save", "attack", "initiative"]);
const fmt = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Popup title for a saved roll, e.g. "Stealth Check" or "Wisdom Save". */
export function rollTitle(r: Pick<SharedRoll, "kind" | "label" | "mode">) {
  const base =
    r.kind === "skill" || r.kind === "check"
      ? /check$/i.test(r.label) || r.label === "Initiative"
        ? r.label
        : `${r.label} Check`
      : r.kind === "save"
        ? /save$/i.test(r.label) || /\bsave\b/i.test(r.label) || /concentration/i.test(r.label)
          ? r.label
          : `${r.label} Save`
        : r.label;
  return r.mode === "adv"
    ? `${base} — Rolling with Advantage`
    : r.mode === "dis"
      ? `${base} — Rolling with Disadvantage`
      : base;
}

export type PopupLine = {
  label: string;
  value: string;
  big?: boolean;
  crit?: "hit" | "miss";
  pair?: { picked: number; dropped: number; mode: "adv" | "dis" };
};

/** The lines the roll popup shows for a roll the database made. */
export function popupLines(r: SharedRoll): PopupLine[] {
  const lines: PopupLine[] = [];
  const paired = r.mode !== "normal" && r.dice.length >= 2;
  if (D20_KINDS.has(r.kind)) {
    if (paired)
      lines.push({
        label: r.kind === "attack" ? "attack" : "d20",
        value: "",
        pair: { picked: r.dice[0], dropped: r.dice[1], mode: r.mode as "adv" | "dis" },
      });
    if (r.kind === "attack") {
      lines.push({
        label: paired ? "total" : "attack",
        value: `[${r.dice[0]}]${fmt(r.modifier)} = ${r.total}`,
        crit: r.crit ?? undefined,
      });
      if (r.crit === "hit") lines.push({ label: "", value: "CRITICAL HIT! 💥", crit: "hit" });
      if (r.crit === "miss") lines.push({ label: "", value: "Critical Miss! 💀", crit: "miss" });
      if (r.damage_total !== null)
        lines.push({
          label: "damage",
          value: r.damage_breakdown ?? String(r.damage_total),
          big: true,
        });
      else lines.push({ label: "", value: String(r.total), big: true });
      return lines;
    }
    if (!paired)
      lines.push({ label: "d20", value: `[${r.dice[0]}] ${fmt(r.modifier)} = ${r.total}` });
    lines.push({ label: "", value: String(r.total), big: true });
    return lines;
  }
  if (r.kind === "die") {
    if (paired)
      lines.push({
        label: r.label,
        value: "",
        pair: { picked: r.dice[0], dropped: r.dice[1], mode: r.mode as "adv" | "dis" },
      });
    lines.push({ label: "", value: String(r.total), big: true });
    if (r.modifier !== 0)
      lines.push({ label: "with mod", value: `${r.dice[0]} ${fmt(r.modifier)} = ${r.total}` });
    return lines;
  }
  const breakdown = r.breakdown.replace(/\s*=\s*-?\d+$/, "");
  lines.push({ label: r.label, value: breakdown });
  lines.push({ label: "", value: String(r.total), big: true });
  return lines;
}

/** One line for logs and toasts: "d20[14]+5 = 19 · dmg 8". */
export function rollSummary(r: SharedRoll) {
  return `${r.breakdown}${r.damage_total !== null ? ` · dmg ${r.damage_total}` : ""}${r.crit === "hit" ? " CRIT" : ""}`;
}

/** Short toast for someone else's roll: "🎲 Bron · Stealth Check: 17". */
export function rollToast(r: SharedRoll) {
  const title = rollTitle({ ...r, mode: "normal" });
  const head =
    r.kind === "attack"
      ? `${title}: hits ${r.total}${r.damage_total !== null ? `, ${r.damage_total} damage` : ""}`
      : `${title}: ${r.total}`;
  const crit = r.crit === "hit" ? " 💥" : r.crit === "miss" ? " 💀" : "";
  return `🎲 ${r.roller_name} · ${head}${crit}${r.visibility === "dm" ? " (DM only)" : ""}`;
}

export const SHARE_KEY = "ember:roll-share";

export function readShareSetting(raw: string | null | undefined): ShareSetting {
  return raw === "dm" || raw === "off" ? raw : "party";
}

/** Friendly reason when the database refused a shared roll. */
export function shareErrorText(message: string | undefined | null) {
  const m = String(message ?? "");
  if (/slow down/i.test(m)) return "Too many rolls at once, so this one stayed on your screen.";
  if (/modifier/i.test(m))
    return "That modifier is too big to share, so this roll stayed on your screen.";
  if (/formula/i.test(m)) return "That dice formula can't be shared.";
  if (/not in this campaign|only players/i.test(m))
    return "This character isn't in the campaign any more, so the roll wasn't shared.";
  if (/share_roll|function|schema cache|does not exist/i.test(m))
    return "Shared rolls aren't switched on yet, so this roll stayed on your screen.";
  return "Couldn't reach the party, so this roll stayed on your screen.";
}
