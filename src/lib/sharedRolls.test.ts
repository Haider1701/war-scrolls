import { describe, expect, it } from "vitest";
import {
  damageDice,
  popupLines,
  readShareSetting,
  rollTitle,
  rollToast,
  shareErrorText,
  toShareArgs,
  type SharedRoll,
} from "./sharedRolls";

const C = "11111111-1111-1111-1111-111111111111";
const CH = "22222222-2222-2222-2222-222222222222";

const base: SharedRoll = {
  id: "r1",
  campaign_id: C,
  character_id: CH,
  roller_user_id: "u1",
  roller_name: "Bron",
  kind: "skill",
  label: "Stealth",
  mode: "normal",
  visibility: "party",
  dice: [14],
  modifier: 5,
  total: 19,
  breakdown: "d20[14]+5 = 19",
  damage_total: null,
  damage_breakdown: null,
  crit: null,
  created_at: "2026-12-16T10:00:00Z",
};

describe("toShareArgs", () => {
  it("maps a skill check", () => {
    expect(
      toShareArgs({ kind: "skill", label: "Stealth", modifier: 5 }, "adv", "party", C, CH),
    ).toEqual({
      _campaign_id: C,
      _character_id: CH,
      _kind: "skill",
      _label: "Stealth",
      _modifier: 5,
      _sides: 20,
      _count: 1,
      _formula: null,
      _mode: "adv",
      _visibility: "party",
    });
  });
  it("maps an attack with its damage formula, spaces removed", () => {
    const a = toShareArgs(
      { kind: "attack", label: "Longsword", attackBonus: 7, damageFormula: "1d8 + 4" },
      "normal",
      "dm",
      C,
      CH,
    )!;
    expect(a._kind).toBe("attack");
    expect(a._modifier).toBe(7);
    expect(a._formula).toBe("1d8+4");
    expect(a._visibility).toBe("dm");
  });
  it("maps a die and a formula", () => {
    expect(
      toShareArgs({ kind: "die", label: "d6", sides: 6, modifier: 2 }, "normal", "party", C, null),
    ).toMatchObject({ _kind: "die", _sides: 6, _modifier: 2, _character_id: null });
    expect(
      toShareArgs({ kind: "formula", label: "", formula: "8d6" }, "normal", "party", C, CH),
    ).toMatchObject({ _kind: "formula", _label: "8d6", _formula: "8d6", _modifier: 0 });
  });
  it("keeps rolls the database would refuse on this device", () => {
    expect(
      toShareArgs({ kind: "skill", label: "x", modifier: 99 }, "normal", "party", C, CH),
    ).toBeNull();
    expect(
      toShareArgs({ kind: "formula", label: "", formula: "rm -rf" }, "normal", "party", C, CH),
    ).toBeNull();
    expect(toShareArgs({ kind: "die", label: "", sides: 1 }, "normal", "party", C, CH)).toBeNull();
  });
  it("trims and caps labels", () => {
    expect(
      toShareArgs({ kind: "save", label: "   ", modifier: 1 }, "normal", "party", C, CH)!._label,
    ).toBe("Roll");
    expect(
      toShareArgs({ kind: "save", label: "x".repeat(200), modifier: 1 }, "normal", "party", C, CH)!
        ._label,
    ).toHaveLength(80);
  });
});

describe("damageDice", () => {
  it("keeps the dice and drops the damage type", () => {
    expect(damageDice("1d8 + 3 slashing")).toBe("1d8+3");
    expect(damageDice("2d6")).toBe("2d6");
    expect(damageDice("fire")).toBe("");
    expect(damageDice(null)).toBe("");
  });
});

describe("display", () => {
  it("titles checks and saves", () => {
    expect(rollTitle(base)).toBe("Stealth Check");
    expect(rollTitle({ kind: "save", label: "Wisdom", mode: "adv" })).toBe(
      "Wisdom Save — Rolling with Advantage",
    );
    expect(rollTitle({ kind: "save", label: "Concentration (DC 10)", mode: "normal" })).toBe(
      "Concentration (DC 10)",
    );
    expect(rollTitle({ kind: "skill", label: "Initiative", mode: "normal" })).toBe("Initiative");
  });
  it("shows a normal check", () => {
    expect(popupLines(base)).toEqual([
      { label: "d20", value: "[14] +5 = 19" },
      { label: "", value: "19", big: true },
    ]);
  });
  it("shows the kept and dropped die with advantage", () => {
    const lines = popupLines({ ...base, mode: "adv", dice: [17, 1], total: 22 });
    expect(lines[0].pair).toEqual({ picked: 17, dropped: 1, mode: "adv" });
    expect(lines.at(-1)).toEqual({ label: "", value: "22", big: true });
  });
  it("shows a critical attack with damage", () => {
    const r: SharedRoll = {
      ...base,
      kind: "attack",
      label: "Longsword",
      dice: [20],
      modifier: 7,
      total: 27,
      crit: "hit",
      damage_total: 13,
      damage_breakdown: "2d8(9)+4 = 13",
      breakdown: "d20[20]+7 = 27",
    };
    const lines = popupLines(r);
    expect(lines[0]).toMatchObject({ label: "attack", value: "[20]+7 = 27", crit: "hit" });
    expect(lines[1].value).toBe("CRITICAL HIT! 💥");
    expect(lines[2]).toEqual({ label: "damage", value: "2d8(9)+4 = 13", big: true });
    expect(rollToast(r)).toBe("🎲 Bron · Longsword: hits 27, 13 damage 💥");
  });
  it("shows a formula without repeating the total", () => {
    const lines = popupLines({
      ...base,
      kind: "formula",
      label: "Fireball",
      dice: [],
      modifier: 0,
      total: 32,
      breakdown: "8d6(32) = 32",
    });
    expect(lines).toEqual([
      { label: "Fireball", value: "8d6(32)" },
      { label: "", value: "32", big: true },
    ]);
  });
  it("marks DM-only rolls in the toast", () => {
    expect(rollToast({ ...base, visibility: "dm" })).toBe("🎲 Bron · Stealth Check: 19 (DM only)");
  });
});

describe("settings and errors", () => {
  it("reads the share setting with party as the default", () => {
    expect(readShareSetting(null)).toBe("party");
    expect(readShareSetting("dm")).toBe("dm");
    expect(readShareSetting("off")).toBe("off");
    expect(readShareSetting("junk")).toBe("party");
  });
  it("explains refusals", () => {
    expect(shareErrorText("Slow down: too many rolls")).toMatch(/Too many rolls/);
    expect(shareErrorText("Could not find the function public.share_roll")).toMatch(
      /aren't switched on/,
    );
    expect(shareErrorText(undefined)).toMatch(/Couldn't reach/);
  });
});
