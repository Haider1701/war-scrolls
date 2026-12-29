import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character, SpellMeta } from "@/lib/types";
import { abilityMod, fmtMod, totalLevel } from "@/lib/types";
import { TablePlayExtras } from "@/components/tabs/TablePlayExtras";
import { TableCampaignBar } from "@/components/campaign/TableCampaignBar";
import { CONDITIONS } from "@/components/party/PartyDashboard";
import { useDiceRoller } from "@/components/DiceRoller";
import { TableSpellsPanel } from "@/components/tabs/TableSpellsPanel";
import { ActionEconomyCard } from "@/components/table/ActionEconomyCard";
import { rollDie } from "@/lib/dice";
import { hpTier } from "@/lib/party";
import {
  applyDamage, applyHealing, applyTempHp, concentrationDC, damageAtZero, rollDeathSave, toggleSlot,
} from "@/lib/tableMath";
import { ChevronDownIcon, ChevronUpIcon, CircleCheckIcon, DicesIcon, MenuIcon, PlusIcon, SkullIcon, SparkleIcon, SwordsIcon } from "lucide-react";

const db = supabase as any;

/** Live play fields that Table Mode reads and writes on the characters row. */
type Live = {
  hp_current: number; hp_max: number; temp_hp: number; armor_class: number; speed: number; initiative: number;
  status_conditions: string[]; concentration_spell: string | null;
  death_save_successes: number; death_save_failures: number;
};

const LIVE_COLS = "hp_current,hp_max,temp_hp,armor_class,speed,initiative,status_conditions,concentration_spell,death_save_successes,death_save_failures";
const TIER_COLOR = { healthy: "#4caf6e", wounded: "#e0c040", bloodied: "#ff8a1e", critical: "#c43030", down: "#555" } as const;
const QUICK = [1, 5, 10];
const DICE = [4, 6, 8, 10, 12, 20];

function fromCharacter(c: Character): Live {
  const x = c as Character & Partial<Live>;
  return {
    hp_current: x.hp_current ?? 0, hp_max: x.hp_max ?? 0, temp_hp: x.temp_hp ?? 0,
    armor_class: x.armor_class ?? 10, speed: x.speed ?? 30, initiative: x.initiative ?? 0,
    status_conditions: x.status_conditions ?? [], concentration_spell: x.concentration_spell ?? null,
    death_save_successes: x.death_save_successes ?? 0, death_save_failures: x.death_save_failures ?? 0,
  };
}

/**
 * Table Mode: one phone-sized screen for play at the table. Big buttons for
 * damage and healing, conditions, concentration checks, death saves, spells,
 * spell slots and quick dice. Everything saves to the character as you tap.
 */
export function TableModeTab({ character, onChange, readOnly }: {
  character: Character; onChange: (c: Character) => void; readOnly: boolean;
}) {
  const [live, setLive] = useState<Live>(() => fromCharacter(character));
  // The sheet passes on live changes from the DM (damage, a long rest, conditions):
  // keep Table Mode in step, so a tap here starts from the newest numbers.
  const incoming = fromCharacter(character);
  const incomingKey = JSON.stringify(incoming);
  useEffect(() => {
    setLive((l) => (JSON.stringify(l) === incomingKey ? l : { ...l, ...incoming }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingKey]);
  const [amount, setAmount] = useState("");
  const [conMod, setConMod] = useState(0);
  const [conProf, setConProf] = useState(false);
  const [dexMod, setDexMod] = useState(0);
  const [meta, setMeta] = useState<SpellMeta | null>(null);
  const [concCheck, setConcCheck] = useState<number | null>(null);
  const [concDraft, setConcDraft] = useState("");
  const [lastDeathRoll, setLastDeathRoll] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [condOpen, setCondOpen] = useState(false);
  const openRoll = useDiceRoller();

  // Load the newest values, in case the DM changed HP or conditions from the party screen.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [c, a, s, m] = await Promise.all([
        db.from("characters").select(LIVE_COLS).eq("id", character.id).maybeSingle(),
        db.from("ability_scores").select("constitution,dexterity").eq("character_id", character.id).maybeSingle(),
        db.from("skills").select("proficient").eq("character_id", character.id).eq("kind", "save").eq("name", "Constitution").maybeSingle(),
        db.from("spell_meta").select("*").eq("character_id", character.id).maybeSingle(),
      ]);
      if (!alive) return;
      if (c.data) setLive((l) => ({ ...l, ...c.data, status_conditions: c.data.status_conditions ?? [] }));
      setConMod(abilityMod(a.data?.constitution ?? 10));
      setDexMod(abilityMod(a.data?.dexterity ?? 10));
      setConProf(!!s.data?.proficient);
      setMeta(m.data ?? null);
    })();
    return () => { alive = false; };
  }, [character.id]);

  async function save(patch: Partial<Live>, message?: string) {
    if (readOnly) return;
    const next = { ...live, ...patch };
    setLive(next);
    onChange({ ...character, ...next } as Character);
    setError(null);
    if (message) setNotice(message);
    const { error: err } = await db.from("characters").update(patch).eq("id", character.id);
    if (err) setError("That change didn't save. Check your connection and try again.");
  }

  const amt = Math.max(0, parseInt(amount, 10) || 0);

  function damage(n = amt) {
    if (!n) return;
    if (live.hp_current <= 0) {
      // Massive damage: a hit at 0 HP that is at least the HP maximum kills outright.
      if (live.hp_max > 0 && n >= live.hp_max) {
        save({ death_save_failures: 3 }, `Took ${n} damage at 0 HP. That's at least your HP maximum, which is instant death by the rules.`);
        setAmount("");
        return;
      }
      const r = damageAtZero({ successes: live.death_save_successes, failures: live.death_save_failures });
      save({ death_save_failures: r.failures }, r.outcome === "dead"
        ? "Three failed death saves. Your character has died."
        : `Hit while down: one failed death save (${r.failures}/3).`);
      setAmount("");
      return;
    }
    const r = applyDamage({ hp: live.hp_current, temp: live.temp_hp, max: live.hp_max }, n);
    const patch: Partial<Live> = { hp_current: r.hp, temp_hp: r.temp };
    let msg = `Took ${n} damage.`;
    if (r.instantDeath) msg = `Took ${n} damage. That's at least your HP maximum past 0, which is instant death by the rules.`;
    else if (r.droppedToZero) {
      msg = `Took ${n} damage and dropped to 0 HP. Start rolling death saves.`;
      patch.death_save_successes = 0; patch.death_save_failures = 0;
      if (!live.status_conditions.includes("Unconscious")) patch.status_conditions = [...live.status_conditions, "Unconscious"];
    }
    if (live.concentration_spell && r.hp > 0) setConcCheck(concentrationDC(n));
    if (live.concentration_spell && r.hp === 0) {
      patch.concentration_spell = null;
      msg += " Concentration ends because you're down.";
    }
    save(patch, msg);
    setAmount("");
  }

  function heal(n = amt) {
    if (!n) return;
    const r = applyHealing({ hp: live.hp_current, temp: live.temp_hp, max: live.hp_max }, n);
    const patch: Partial<Live> = { hp_current: r.hp };
    if (live.hp_current <= 0 && r.hp > 0) {
      patch.death_save_successes = 0; patch.death_save_failures = 0;
      patch.status_conditions = live.status_conditions.filter((c) => c !== "Unconscious");
    }
    save(patch, `Healed ${r.hp - live.hp_current} HP.`);
    setAmount("");
  }

  function addTemp(n = amt) {
    if (!n) return;
    const t = applyTempHp(live.temp_hp, n);
    save({ temp_hp: t }, t === live.temp_hp ? "Temporary HP doesn't stack, so you kept the higher amount." : `Temporary HP is now ${t}.`);
    setAmount("");
  }

  function toggleCondition(c: string) {
    const on = live.status_conditions.includes(c);
    save({ status_conditions: on ? live.status_conditions.filter((x) => x !== c) : [...live.status_conditions, c] });
  }

  function deathSave() {
    const d = rollDie(20);
    const r = rollDeathSave({ successes: live.death_save_successes, failures: live.death_save_failures }, d);
    setLastDeathRoll(`Rolled ${d}`);
    if (r.outcome === "revived") {
      save({ hp_current: 1, death_save_successes: 0, death_save_failures: 0, status_conditions: live.status_conditions.filter((c) => c !== "Unconscious") },
        "Natural 20! You're back up with 1 HP.");
    } else {
      save({ death_save_successes: r.successes, death_save_failures: r.failures },
        r.outcome === "stable" ? "Three successes. You're stable at 0 HP." : r.outcome === "dead" ? "Three failures. Your character has died." : undefined);
    }
  }

  async function slot(level: number, idx: number) {
    if (!meta || readOnly) return;
    const key = String(level);
    const used = { ...meta.slots_used, [key]: toggleSlot(meta.slots_used[key] ?? 0, meta.slot_counts[key] ?? 0, idx) };
    setMeta({ ...meta, slots_used: used });
    const { error: err } = await db.from("spell_meta").update({ slots_used: used }).eq("character_id", character.id);
    if (err) setError("That spell slot didn't save. Try again.");
  }

  const tier = hpTier(live.hp_current, live.hp_max);
  const pct = Math.max(0, Math.min(100, (live.hp_current / Math.max(1, live.hp_max)) * 100));
  const conSave = conMod + (conProf ? character.proficiency_bonus : 0);
  const slotLevels = meta ? Object.keys(meta.slot_counts ?? {}).map(Number).filter((l) => (meta.slot_counts[String(l)] ?? 0) > 0).sort((a, b) => a - b) : [];
  const down = live.hp_current <= 0;

  return (
    <div className="j-fade space-y-4 max-w-xl mx-auto" aria-label="Table Mode">
      <TableCampaignBar character={character} readOnly={readOnly} />
      <div className="flex items-center justify-between gap-2">
        <h2 className="j-h text-2xl"><SwordsIcon aria-hidden="true" className="j-ico" /> Table Mode</h2>
        <div className="flex gap-3 text-center">
          <div><div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">AC</div><div className="j-h text-2xl">{live.armor_class}</div></div>
          <div><div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Speed</div><div className="j-h text-2xl">{live.speed}</div></div>
          <button type="button" className="j-tap j-btn-ghost !px-3" onClick={() => openRoll({ kind: "skill", label: "Initiative", modifier: live.initiative || dexMod })}>
            <div className="text-[10px] uppercase tracking-widest">Init</div><div className="j-h text-xl">{fmtMod(live.initiative || dexMod)}</div>
          </button>
        </div>
      </div>

      {readOnly && <p className="text-sm text-[var(--color-muted)] italic">Reading mode is on, so taps won't change anything. Turn it off in <MenuIcon aria-hidden="true" className="j-ico" /> Settings to play.</p>}
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}
      {notice && !error && <p role="status" className="text-sm j-glow-text">{notice}</p>}

      {/* Hit points */}
      <section className="j-card space-y-3">
        <div className="flex items-baseline justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Hit points</div>
            <div className="flex items-baseline gap-2">
              <span className="j-hp text-6xl leading-none">{live.hp_current}</span>
              <span className="text-xl text-[var(--color-muted)]">/ {live.hp_max}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Temp HP</div>
            <div className="j-h text-3xl">{live.temp_hp}</div>
          </div>
        </div>
        <div className="h-3 bg-black/60 rounded overflow-hidden" role="progressbar" aria-valuenow={live.hp_current} aria-valuemin={0} aria-valuemax={live.hp_max} aria-label="Hit points">
          <div className="h-full transition-all" style={{ width: `${pct}%`, background: TIER_COLOR[tier] }} />
        </div>
        <label className="block">
          <span className="sr-only">Amount</span>
          <input
            type="number" inputMode="numeric" min={0} placeholder="Amount"
            className="j-input !text-2xl text-center w-full j-tap" value={amount}
            onChange={(e) => setAmount(e.target.value)} disabled={readOnly}
          />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className="j-tap j-btn !bg-[#4a1010]" disabled={readOnly || !amt} onClick={() => damage()}>− Damage</button>
          <button type="button" className="j-tap j-btn !bg-[#10331c]" disabled={readOnly || !amt} onClick={() => heal()}><PlusIcon aria-hidden="true" className="j-ico" /> Heal</button>
          <button type="button" className="j-tap j-btn" disabled={readOnly || !amt} onClick={() => addTemp()}><PlusIcon aria-hidden="true" className="j-ico" /> Temp</button>
        </div>
        <div className="grid grid-cols-6 gap-2" aria-label="Quick amounts">
          {QUICK.map((q) => <button key={`d${q}`} type="button" className="j-tap j-btn-ghost" disabled={readOnly} onClick={() => damage(q)} aria-label={`Take ${q} damage`}>−{q}</button>)}
          {QUICK.map((q) => <button key={`h${q}`} type="button" className="j-tap j-btn-ghost" disabled={readOnly} onClick={() => heal(q)} aria-label={`Heal ${q}`}>+{q}</button>)}
        </div>
      </section>

      {/* Action, bonus action, reaction, movement */}
      <ActionEconomyCard characterId={character.id} userId={character.user_id} speed={live.speed} readOnly={readOnly} />

      {/* Concentration */}
      <section className="j-card space-y-2">
        <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Concentration</div>
        {live.concentration_spell ? (
          <div className="flex items-center gap-2">
            <span className="flex-1 j-h text-lg"><SparkleIcon aria-hidden="true" className="j-ico" /> {live.concentration_spell}</span>
            <button type="button" className="j-tap j-btn-ghost" disabled={readOnly} onClick={() => { setConcCheck(null); save({ concentration_spell: null }, "Concentration ended."); }}>End</button>
          </div>
        ) : (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (concDraft.trim()) { save({ concentration_spell: concDraft.trim().slice(0, 80) }); setConcDraft(""); } }}>
            <input aria-label="Spell you're concentrating on" className="j-input flex-1 j-tap" placeholder="Spell you're concentrating on" value={concDraft} onChange={(e) => setConcDraft(e.target.value)} disabled={readOnly} maxLength={80} />
            <button type="submit" className="j-tap j-btn" disabled={readOnly || !concDraft.trim()}>Start</button>
          </form>
        )}
        {concCheck !== null && live.concentration_spell && (
          <div className="rounded border border-[var(--color-ember)] p-3 space-y-2" role="alert">
            <div><b>Concentration check:</b> make a Constitution save, DC {concCheck}. Your bonus is {fmtMod(conSave)}.</div>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" className="j-tap j-btn" onClick={() => openRoll({ kind: "save", label: `Concentration (DC ${concCheck})`, modifier: conSave })}><DicesIcon aria-hidden="true" className="j-ico" /> Roll</button>
              <button type="button" className="j-tap j-btn-ghost" onClick={() => setConcCheck(null)}>Kept it</button>
              <button type="button" className="j-tap j-btn-ghost" onClick={() => { setConcCheck(null); save({ concentration_spell: null }, "Concentration lost."); }}>Lost it</button>
            </div>
          </div>
        )}
      </section>

      {/* Death saves */}
      {down && (
        <section className="j-card space-y-2 border-[var(--color-blood)]">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Death saves</div>
          <div className="flex items-center gap-4">
            <div aria-label={`${live.death_save_successes} successes`}><CircleCheckIcon aria-hidden="true" className="j-ico" /> {[0, 1, 2].map((i) => <span key={i} className={`inline-block w-5 h-5 rounded-full border mx-0.5 align-middle ${i < live.death_save_successes ? "bg-[#4caf6e]" : ""}`} />)}</div>
            <div aria-label={`${live.death_save_failures} failures`}><SkullIcon aria-hidden="true" className="j-ico" /> {[0, 1, 2].map((i) => <span key={i} className={`inline-block w-5 h-5 rounded-full border mx-0.5 align-middle ${i < live.death_save_failures ? "bg-[var(--color-blood)]" : ""}`} />)}</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="j-tap j-btn" disabled={readOnly || live.death_save_failures >= 3 || live.death_save_successes >= 3} onClick={deathSave}><DicesIcon aria-hidden="true" className="j-ico" /> Roll death save</button>
            <button type="button" className="j-tap j-btn-ghost" disabled={readOnly} onClick={() => save({ death_save_successes: 0, death_save_failures: 0 }, "Death saves cleared.")}>Clear</button>
          </div>
          {lastDeathRoll && <div className="text-sm text-[var(--color-muted)]">{lastDeathRoll}</div>}
        </section>
      )}

      {/* Spells */}
      <TableSpellsPanel
        characterId={character.id}
        meta={meta}
        onMetaChange={setMeta}
        concentration={live.concentration_spell}
        onConcentrate={(name, message) => { setConcCheck(null); save({ concentration_spell: name.trim().slice(0, 80) }, message); }}
        readOnly={readOnly}
        onNotice={(m) => { setError(null); setNotice(m); }}
        onError={setError}
      />

      {/* Spell slots */}
      {slotLevels.length > 0 && meta && (
        <section className="j-card space-y-2">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Spell slots (tap to use or get back)</div>
          {slotLevels.map((lvl) => {
            const max = meta.slot_counts[String(lvl)] ?? 0;
            const used = Math.min(max, meta.slots_used[String(lvl)] ?? 0);
            return (
              <div key={lvl} className="flex items-center gap-2 flex-wrap">
                <span className="w-16 text-sm">Level {lvl}</span>
                {Array.from({ length: max }).map((_, i) => (
                  <button key={i} type="button" disabled={readOnly} onClick={() => slot(lvl, i)}
                    aria-label={`Level ${lvl} slot ${i + 1}, ${i < used ? "used" : "free"}`}
                    className={`w-11 h-11 rounded-full border-2 ${i < used ? "border-[var(--color-muted)] opacity-40" : "border-[var(--color-ember)] bg-[rgba(255,106,0,0.35)]"}`} />
                ))}
                <span className="text-xs text-[var(--color-muted)]">{max - used} left</span>
              </div>
            );
          })}
        </section>
      )}

      {/* Conditions */}
      <section className="j-card space-y-2">
        <button type="button" className="w-full flex items-center justify-between j-tap" onClick={() => setCondOpen((o) => !o)} aria-expanded={condOpen}>
          <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">Conditions</span>
          <span className="text-sm">{live.status_conditions.length ? live.status_conditions.join(", ") : "None"} {condOpen ? <ChevronUpIcon aria-hidden="true" className="j-ico" /> : <ChevronDownIcon aria-hidden="true" className="j-ico" />}</span>
        </button>
        {condOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.keys(CONDITIONS).map((c) => {
              const on = live.status_conditions.includes(c);
              return (
                <button key={c} type="button" title={CONDITIONS[c]} aria-pressed={on} disabled={readOnly}
                  className={`j-tap rounded border text-sm ${on ? "border-[var(--color-ember)] bg-[rgba(255,106,0,0.18)] j-glow-text" : "border-[rgba(255,106,0,0.25)] text-[var(--color-muted)]"}`}
                  onClick={() => toggleCondition(c)}>{c}</button>
              );
            })}
          </div>
        )}
        {live.status_conditions.filter((c) => CONDITIONS[c]).map((c) => (
          <p key={c} className="text-xs text-[var(--color-muted)]"><b className="text-[var(--color-flame)]">{c}:</b> {CONDITIONS[c]}</p>
        ))}
      </section>

      <TablePlayExtras
        characterId={character.id}
        level={totalLevel(character)}
        conditions={live.status_conditions}
        onConditions={(next, message) => save({ status_conditions: next }, message)}
        onRestPatch={(patch, message) => save(patch as Partial<Live>, message)}
        meta={meta}
        onMetaChange={setMeta}
        readOnly={readOnly}
        onNotice={(m) => { setError(null); setNotice(m); }}
        onError={setError}
      />

      {/* Quick dice */}
      <section className="j-card">
        <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-2">Quick dice</div>
        <div className="grid grid-cols-6 gap-2">
          {DICE.map((d) => <button key={d} type="button" className="j-tap j-btn !px-0" onClick={() => openRoll({ kind: "die", label: `d${d}`, sides: d })}>d{d}</button>)}
        </div>
      </section>
    </div>
  );
}
