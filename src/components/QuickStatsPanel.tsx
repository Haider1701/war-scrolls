import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import type { Abilities, Character } from "@/lib/types";
import { abilityMod, fmtMod } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";
import { RollDetail } from "@/components/RollDetail";
import { useToast } from "@/components/Toast";
import { friendlyError } from "@/lib/friendlyError";
import { ABILITY_KEYS, ABILITY_NAMES, ABILITY_SHORT, STANDARD_ARRAY, findClassTemplate, findRaceTemplate } from "@/lib/characterRules";
import { raceBonuses } from "@/lib/autoFill";
import {
  assignFromPool, parseSavedRolls, quickRollsKey, rollSixAbilities, spreadPool, withBonuses,
  type AbilityRoll, type Scores,
} from "@/lib/abilityScores";
import { CheckIcon, ClipboardIcon, DicesIcon, ZapIcon } from "lucide-react";

const db = supabase as any;

type Method = "standard" | "rolled";

function readRolls(characterId: string): AbilityRoll[] | null {
  try { return parseSavedRolls(localStorage.getItem(quickRollsKey(characterId))); } catch { return null; }
}

function keepRolls(characterId: string, rolls: AbilityRoll[]) {
  try { localStorage.setItem(quickRollsKey(characterId), JSON.stringify(rolls)); } catch { /* private mode: rolls just aren't kept */ }
}

/**
 * The character's one set of rolls. The database rolls them the first time and keeps
 * them, so a reload or another device shows the same numbers. An older sheet brings
 * the rolls this device already showed. Before the database update, this device rolls.
 */
async function serverRolls(characterId: string): Promise<AbilityRoll[] | null | "offline"> {
  const local = readRolls(characterId);
  const { data, error } = await db.rpc("quick_stat_rolls", {
    _character_id: characterId,
    _from_device: local ? local.map((r) => r.dice) : null,
  });
  if (error) {
    const missing = error.code === "PGRST202" || /quick_stat_rolls/.test(error.message ?? "");
    return missing ? "offline" : null;
  }
  const rolls = parseSavedRolls(JSON.stringify(Array.isArray(data) ? data.map((dice: unknown) => ({ dice })) : null));
  if (rolls) keepRolls(characterId, rolls);
  return rolls;
}

/**
 * Fill all six ability scores at once on the sheet: roll them all with one tap (4d6, lowest
 * die dropped, one set per character) or use the standard set. The player only picks which
 * number goes where; the class's best spread is filled in first.
 */
export function QuickStatsPanel({ character, abilities, onSaved }: {
  character: Character;
  abilities: Abilities;
  onSaved: (next: Abilities) => void;
}) {
  const toast = useToast();
  const template = findClassTemplate(character.class_level);
  const race = findRaceTemplate(character.race);
  const bonuses = useMemo(() => raceBonuses(race, template), [race, template]);

  const [method, setMethod] = useState<Method | null>(null);
  const [rolls, setRolls] = useState<AbilityRoll[] | null>(null);
  const [base, setBase] = useState<Scores | null>(null);
  const [saving, setSaving] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [undo, setUndo] = useState<Scores | null>(null);

  useEffect(() => { setRolls(readRolls(character.id)); }, [character.id]);

  const current: Scores = useMemo(() => {
    const out = {} as Scores;
    for (const k of ABILITY_KEYS) out[k] = Number((abilities as any)[k] ?? 10);
    return out;
  }, [abilities]);

  const pool: number[] = method === "standard" ? [...STANDARD_ARRAY] : (rolls ?? []).map((r) => r.total);
  const final = base ? withBonuses(base, bonuses) : null;
  const changed = !!final && ABILITY_KEYS.some((k) => final[k] !== current[k]);

  function chooseStandard() {
    setMethod("standard");
    setBase(spreadPool(STANDARD_ARRAY, template?.priority));
  }

  async function chooseRolled() {
    setRolling(true);
    let r: AbilityRoll[] | null = null;
    try {
      const got = await serverRolls(character.id);
      if (got === "offline") {
        r = readRolls(character.id);
        if (!r) { r = rollSixAbilities(); keepRolls(character.id, r); }
      } else {
        r = got;
      }
    } finally {
      setRolling(false);
    }
    if (!r) {
      toast("Couldn't get your rolls just now. Check your connection and try again.");
      return;
    }
    setRolls(r);
    setMethod("rolled");
    setBase(spreadPool(r.map((x) => x.total), template?.priority));
  }

  function close() { setMethod(null); setBase(null); }

  async function writeScores(next: Scores) {
    const { data, error } = await db.from("ability_scores").update({ ...next }).eq("character_id", character.id).select("character_id");
    if (error) throw error;
    // A sheet made outside the wizard may have no score row yet: make one.
    if (!data || data.length === 0) {
      const ins = await db.from("ability_scores").insert({ character_id: character.id, ...next });
      if (ins.error) throw ins.error;
    }
    onSaved({ ...abilities, ...next });
  }

  async function save() {
    if (!final) return;
    setSaving(true);
    const before = current;
    try {
      await writeScores(final);
      setUndo(before);
      close();
      toast("Scores saved to your sheet.");
    } catch (e) {
      toast(friendlyError(e, "save those scores"));
    } finally {
      setSaving(false);
    }
  }

  async function undoSave() {
    if (!undo) return;
    setSaving(true);
    try {
      await writeScores(undo);
      setUndo(null);
      toast("Your old scores are back.");
    } catch (e) {
      toast(friendlyError(e, "put your old scores back"));
    } finally {
      setSaving(false);
    }
  }

  const bonusNote = race ? Object.entries(bonuses).filter(([, v]) => v).length > 0 : false;

  return (
    <section className="j-card space-y-3" aria-label="Quick stats">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="j-h text-lg flex items-center gap-2"><ZapIcon aria-hidden="true" className="j-ico" /> Quick stats <HelpTip k="quick_stats" /></h3>
      </div>
      <p className="text-sm text-[var(--color-muted)]">Fill all six scores at once instead of rolling for each one.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="How to fill your scores">
        <button type="button" className="j-chip j-tap" aria-pressed={method === "rolled"} disabled={rolling} aria-busy={rolling} onClick={() => void chooseRolled()}>
          <DicesIcon aria-hidden="true" className="j-ico" /> {rolling ? "Rolling…" : "Roll all 6 for me"}
        </button>
        <button type="button" className="j-chip j-tap" aria-pressed={method === "standard"} onClick={chooseStandard}>
          <ClipboardIcon aria-hidden="true" className="j-ico" /> Standard set
        </button>
        {undo && !method && (
          <button type="button" className="j-btn j-btn-ghost j-tap" disabled={saving} onClick={() => void undoSave()}>
            ↶ Undo, put my old scores back
          </button>
        )}
      </div>

      {method && base && final && (
        <div className="space-y-3">
          {method === "rolled" && rolls ? (
            <div className="space-y-1">
              <p className="text-sm text-[var(--color-muted)]">
                Your rolls (4d6, lowest die dropped). You get one set per character, so these stay the same if you come back.
              </p>
              <RollDetail rolls={rolls} />
            </div>
          ) : (
            <p className="text-sm text-[var(--color-muted)]">
              The standard set: 15, 14, 13, 12, 10 and 8, each used once.
            </p>
          )}
          <p className="text-sm text-[var(--color-muted)]">
            {template ? `I put the best numbers where a ${template.name} needs them.` : "Best numbers go first."} Change any box to swap two scores.
            {bonusNote && race ? ` Your ${race.name} bonus is added on top.` : ""}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {ABILITY_KEYS.map((k) => {
              const bonus = bonuses[k] ?? 0;
              return (
                <div key={k} className="j-card text-center">
                  <div className="text-xs uppercase tracking-widest text-[var(--color-muted)]">{ABILITY_SHORT[k]}</div>
                  <select className="j-num text-2xl my-2" aria-label={`${ABILITY_NAMES[k]} from the ${method === "rolled" ? "rolls" : "standard set"}`}
                    value={base[k]} onChange={(e) => setBase(assignFromPool(base, k, parseInt(e.target.value, 10)))}>
                    {Array.from(new Set(pool)).sort((a, b) => b - a).map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                  {bonus > 0 && <div className="text-[11px] text-[var(--color-muted)]">+{bonus} {race?.name} = {final[k]}</div>}
                  <div className="j-glow-text text-lg">{fmtMod(abilityMod(final[k]))}</div>
                  <div className="text-[11px] text-[var(--color-muted)]">now {current[k]}</div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="j-btn j-tap" disabled={saving || !changed} onClick={() => void save()}>
              {saving ? "Saving…" : changed ? <><CheckIcon aria-hidden="true" className="j-ico" /> Use these scores</> : "These are already your scores"}
            </button>
            <button type="button" className="j-btn j-btn-ghost j-tap" disabled={saving} onClick={close}>Cancel</button>
          </div>
          <p className="text-xs italic text-[var(--color-muted)]">This replaces all six scores on your sheet. You can undo it right after.</p>
        </div>
      )}
    </section>
  );
}
