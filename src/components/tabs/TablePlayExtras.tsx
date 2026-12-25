import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { SpellMeta } from "@/lib/types";
import { restResources, sanitizeResources } from "@/lib/inventory";
import {
  DEFAULT_REMINDERS,
  EXHAUSTION_EFFECTS,
  LONG_REST_STEPS,
  clampExhaustion,
  exhaustionEffects,
  longRestPatch,
  sanitizeReminders,
  sanitizeTimers,
  tickRound,
  type ConditionTimers,
} from "@/lib/playerStory";
import { ChevronDownIcon, ChevronUpIcon, MoonIcon, SkipForwardIcon, TimerIcon, XIcon } from "lucide-react";

const db = supabase as any;

type Extras = {
  exhaustion_level: number;
  condition_timers: ConditionTimers;
  inspiration: boolean;
  rest_reminders: string[];
};
const EXTRA_COLS =
  "exhaustion_level,condition_timers,inspiration,rest_reminders,hp_max,hit_dice_used";

/**
 * The extra Table Mode cards: how long each condition lasts (with a Next round button),
 * exhaustion, inspiration, and a long rest card with the player's own reminders.
 * These columns come from migration 0030; until it is applied the cards say so and stay out of the way.
 */
export function TablePlayExtras({
  characterId,
  level,
  conditions,
  onConditions,
  onRestPatch,
  meta,
  onMetaChange,
  readOnly,
  onNotice,
  onError,
}: {
  characterId: string;
  level: number;
  conditions: string[];
  onConditions: (next: string[], message?: string) => void;
  onRestPatch: (patch: Record<string, number>, message: string) => void;
  meta: SpellMeta | null;
  onMetaChange: (m: SpellMeta) => void;
  readOnly: boolean;
  onNotice: (m: string) => void;
  onError: (m: string) => void;
}) {
  const [x, setX] = useState<Extras | null>(null);
  const [base, setBase] = useState<{ hp_max: number; hit_dice_used: number }>({
    hp_max: 0,
    hit_dice_used: 0,
  });
  const [missing, setMissing] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [newReminder, setNewReminder] = useState("");
  const [timerFor, setTimerFor] = useState<string | null>(null);
  const [rounds, setRounds] = useState("10");

  useEffect(() => {
    let alive = true;
    db.from("characters")
      .select(EXTRA_COLS)
      .eq("id", characterId)
      .maybeSingle()
      .then(({ data, error }: any) => {
        if (!alive) return;
        if (error) {
          setMissing(true);
          return;
        }
        setBase({ hp_max: data?.hp_max ?? 0, hit_dice_used: data?.hit_dice_used ?? 0 });
        setX({
          exhaustion_level: clampExhaustion(data?.exhaustion_level),
          condition_timers:
            data?.condition_timers && typeof data.condition_timers === "object"
              ? data.condition_timers
              : {},
          inspiration: !!data?.inspiration,
          rest_reminders: Array.isArray(data?.rest_reminders)
            ? sanitizeReminders(data.rest_reminders)
            : [],
        });
      });
    // The DM can give inspiration from their screen, so listen for changes to this character.
    const channel = supabase
      .channel(`extras-${characterId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "characters", filter: `id=eq.${characterId}` },
        (p: any) => {
          const r = p.new ?? {};
          setX((cur) =>
            cur
              ? {
                  ...cur,
                  inspiration: !!r.inspiration,
                  exhaustion_level: clampExhaustion(r.exhaustion_level ?? cur.exhaustion_level),
                }
              : cur,
          );
        },
      )
      .subscribe();
    return () => {
      alive = false;
      void supabase.removeChannel(channel);
    };
  }, [characterId]);

  if (missing)
    return (
      <p className="text-xs text-[var(--color-muted)] italic">
        Exhaustion, inspiration and the long rest card appear once the app's database update is
        applied.
      </p>
    );
  if (!x) return null;

  const timers = sanitizeTimers(x.condition_timers, conditions);

  async function save(patch: Partial<Extras>, message?: string) {
    if (readOnly || !x) return;
    setX({ ...x, ...patch });
    if (message) onNotice(message);
    const { error } = await db.from("characters").update(patch).eq("id", characterId);
    if (error) onError("That change didn't save. Check your connection and try again.");
  }

  function nextRound() {
    const r = tickRound(timers, conditions);
    void save({ condition_timers: r.timers });
    if (r.ended.length) onConditions(r.conditions, `${r.ended.join(", ")} ended.`);
    else onNotice("Next round: condition timers went down by one.");
  }

  function setTimer(c: string, n: number | null) {
    void save(
      { condition_timers: { ...timers, [c]: { rounds: n } } },
      n === null ? `${c} lasts until removed.` : `${c} lasts ${n} round${n === 1 ? "" : "s"}.`,
    );
    setTimerFor(null);
  }

  async function longRest() {
    if (readOnly || !x) return;
    const patch = longRestPatch(
      {
        hp_max: base.hp_max,
        hit_dice_used: base.hit_dice_used,
        exhaustion_level: x.exhaustion_level,
      },
      level,
    );
    const { exhaustion_level, hit_dice_used, ...livePatch } = patch;
    // Spell slots
    if (meta) {
      const empty = Object.fromEntries(Object.keys(meta.slots_used ?? {}).map((k) => [k, 0]));
      onMetaChange({ ...meta, slots_used: empty });
      const { error } = await db
        .from("spell_meta")
        .update({ slots_used: empty })
        .eq("character_id", characterId);
      if (error) onError("Spell slots didn't reset. Try the slots by hand.");
    }
    // Class features
    const res = await db
      .from("characters")
      .select("class_resources")
      .eq("id", characterId)
      .maybeSingle();
    const resources = restResources(sanitizeResources(res.data?.class_resources), "long");
    const { error } = await db
      .from("characters")
      .update({ exhaustion_level, hit_dice_used, class_resources: resources })
      .eq("id", characterId);
    if (error) {
      onError("The long rest didn't fully save. Try again.");
      return;
    }
    setBase((b) => ({ ...b, hit_dice_used }));
    setX({ ...x, exhaustion_level });
    onRestPatch(
      livePatch,
      "Long rest done: HP full, slots and features back, hit dice and exhaustion updated.",
    );
    setChecked([]);
    setRestOpen(false);
  }

  const reminders = x.rest_reminders.length ? x.rest_reminders : DEFAULT_REMINDERS;

  return (
    <>
      {/* Condition timers */}
      {conditions.length > 0 && (
        <section className="j-card space-y-2" aria-label="Condition timers">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
              How long conditions last
            </span>
            <button
              type="button"
              className="j-tap j-btn !py-1"
              disabled={readOnly || !Object.values(timers).some((t) => t.rounds !== null)}
              onClick={nextRound}
            >
              <SkipForwardIcon aria-hidden="true" className="j-ico" /> Next round
            </button>
          </div>
          {conditions.map((c) => (
            <div key={c} className="flex items-center gap-2 flex-wrap">
              <span className="j-cond-pill">{c}</span>
              <span className="text-sm text-[var(--color-muted)] flex-1">
                {timers[c]?.rounds
                  ? `${timers[c].rounds} round${timers[c].rounds === 1 ? "" : "s"} left`
                  : "Until removed"}
              </span>
              {timerFor === c ? (
                <form
                  className="flex gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = parseInt(rounds, 10);
                    if (n > 0) setTimer(c, Math.min(999, n));
                  }}
                >
                  <input
                    type="number"
                    min={1}
                    max={999}
                    className="j-input w-20 j-tap"
                    value={rounds}
                    onChange={(e) => setRounds(e.target.value)}
                    aria-label={`Rounds for ${c}`}
                  />
                  <button type="submit" className="j-tap j-btn-ghost">
                    Set
                  </button>
                  <button
                    type="button"
                    className="j-tap j-btn-ghost"
                    aria-label="No time limit"
                    onClick={() => setTimer(c, null)}
                  >
                    ∞
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  className="j-tap j-btn-ghost !py-1 text-sm"
                  disabled={readOnly}
                  onClick={() => {
                    setTimerFor(c);
                    setRounds(String(timers[c]?.rounds ?? 10));
                  }}
                >
                  <TimerIcon aria-hidden="true" className="j-ico" /> Set
                </button>
              )}
            </div>
          ))}
          <p className="text-xs text-[var(--color-muted)]">
            1 minute is 10 rounds. Tap Next round at the start of your turn.
          </p>
        </section>
      )}

      {/* Exhaustion and inspiration */}
      <section className="j-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
              Inspiration
            </div>
            <div className="text-sm">
              {x.inspiration
                ? "You have inspiration. Spend it for advantage on one roll."
                : "No inspiration right now."}
            </div>
          </div>
          <button
            type="button"
            aria-pressed={x.inspiration}
            disabled={readOnly}
            className={`j-tap rounded-full w-14 h-14 border-2 text-2xl ${x.inspiration ? "border-[var(--color-ember)] bg-[rgba(255,106,0,0.35)] j-glow-text" : "border-[rgba(255,106,0,0.25)] opacity-50"}`}
            onClick={() =>
              save(
                { inspiration: !x.inspiration },
                x.inspiration ? "Inspiration spent." : "Inspiration marked.",
              )
            }
            aria-label={x.inspiration ? "Spend inspiration" : "Mark inspiration"}
          >
            ✦
          </button>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">
            Exhaustion
          </div>
          <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Exhaustion level">
            {EXHAUSTION_EFFECTS.map((_, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={x.exhaustion_level === i}
                disabled={readOnly}
                className={`j-tap rounded border text-sm ${x.exhaustion_level === i ? (i >= 5 ? "border-[var(--color-blood)] bg-[rgba(196,48,48,0.3)]" : "border-[var(--color-ember)] bg-[rgba(255,106,0,0.2)]") : "border-[rgba(255,106,0,0.2)] text-[var(--color-muted)]"}`}
                onClick={() =>
                  save(
                    { exhaustion_level: i },
                    i === 0 ? "No exhaustion." : `Exhaustion level ${i}.`,
                  )
                }
              >
                {i}
              </button>
            ))}
          </div>
          {exhaustionEffects(x.exhaustion_level).map((e) => (
            <p key={e} className="text-xs text-[var(--color-muted)] mt-1">
              • {e}
            </p>
          ))}
        </div>
      </section>

      {/* Long rest */}
      <section className="j-card space-y-2">
        <button
          type="button"
          className="w-full flex items-center justify-between j-tap"
          onClick={() => setRestOpen((o) => !o)}
          aria-expanded={restOpen}
        >
          <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
            <MoonIcon aria-hidden="true" className="j-ico" /> Long rest
          </span>
          <span className="text-sm">{restOpen ? <ChevronUpIcon aria-hidden="true" className="j-ico" /> : <ChevronDownIcon aria-hidden="true" className="j-ico" />}</span>
        </button>
        {restOpen && (
          <div className="space-y-3">
            <ul className="text-sm space-y-1">
              {LONG_REST_STEPS.map((s) => (
                <li key={s}>• {s}</li>
              ))}
            </ul>
            <div>
              <div className="text-xs text-[var(--color-muted)] mb-1">
                Your reminders (tick them off)
              </div>
              {reminders.map((r) => (
                <div key={r} className="flex items-center gap-2">
                  <label className="flex items-center gap-2 flex-1 min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={checked.includes(r)}
                      onChange={() =>
                        setChecked((c) => (c.includes(r) ? c.filter((y) => y !== r) : [...c, r]))
                      }
                    />
                    <span className={checked.includes(r) ? "line-through opacity-60" : ""}>
                      {r}
                    </span>
                  </label>
                  {x.rest_reminders.length > 0 && (
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-1 text-xs j-icon-btn"
                      disabled={readOnly}
                      aria-label={`Remove reminder ${r}`}
                      onClick={() =>
                        save({ rest_reminders: x.rest_reminders.filter((y) => y !== r) })
                      }
                    >
                      <XIcon aria-hidden="true" className="j-ico" />
                    </button>
                  )}
                </div>
              ))}
              <form
                className="flex gap-2 mt-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = newReminder.trim();
                  if (!t) return;
                  save({
                    rest_reminders: sanitizeReminders([
                      ...(x.rest_reminders.length ? x.rest_reminders : DEFAULT_REMINDERS),
                      t,
                    ]),
                  });
                  setNewReminder("");
                }}
              >
                <input aria-label="Add your own reminder"
                  className="j-input flex-1 j-tap"
                  placeholder="Add your own reminder"
                  maxLength={80}
                  value={newReminder}
                  onChange={(e) => setNewReminder(e.target.value)}
                  disabled={readOnly}
                />
                <button
                  type="submit"
                  className="j-tap j-btn-ghost"
                  disabled={readOnly || !newReminder.trim()}
                >
                  Add
                </button>
              </form>
            </div>
            <button
              type="button"
              className="j-tap j-btn w-full"
              disabled={readOnly}
              onClick={() => void longRest()}
            >
              <MoonIcon aria-hidden="true" className="j-ico" /> Take long rest
            </button>
          </div>
        )}
      </section>
    </>
  );
}
