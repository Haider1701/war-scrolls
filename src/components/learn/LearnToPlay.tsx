import { useState } from "react";
import { rollDie } from "@/lib/dice";
import {
  damageTotal, halfDamage, LESSONS, markDone, pickWithMode, QUIZ, quizScore, readDone,
  resolveAttack, resolveCheck, type LessonId,
} from "@/lib/learnToPlay";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, CircleCheckIcon, CloudFogIcon, CloverIcon, DicesIcon, ShieldIcon, SkullIcon, SwordsIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

type Roll = (sides: number) => number;

/** Six short lessons with practice rolls, for people new to D&D. Progress stays on this device. */
export function LearnToPlay({ roll = rollDie }: { roll?: Roll }) {
  const [done, setDone] = useState<LessonId[]>(() => readDone());
  const [open, setOpen] = useState<LessonId | null>(null);
  const finish = (id: LessonId) => setDone(markDone(id));
  const lesson = LESSONS.find((l) => l.id === open) ?? null;
  const nextIndex = lesson ? LESSONS.indexOf(lesson) + 1 : 0;

  if (lesson) {
    return (
      <div className="space-y-4 max-w-2xl">
        <button className="j-btn j-btn-ghost !py-1 !px-3 text-sm" onClick={() => setOpen(null)}><ArrowLeftIcon aria-hidden="true" className="j-ico" /> All lessons</button>
        <section className="j-card space-y-3">
          <h2 className="j-h text-xl"><Glyph g={lesson.icon} /> {lesson.title}</h2>
          {lesson.teach.map((t) => <p key={t} className="text-sm">{t}</p>)}
          {lesson.id === "d20" && <CheckPractice roll={roll} onDone={() => finish("d20")} />}
          {lesson.id === "attack" && <AttackPractice roll={roll} onDone={() => finish("attack")} />}
          {lesson.id === "save" && <SavePractice roll={roll} onDone={() => finish("save")} />}
          {lesson.id === "advantage" && <AdvantagePractice roll={roll} onDone={() => finish("advantage")} />}
          {lesson.id === "turn" && <TurnPractice onDone={() => finish("turn")} />}
          {lesson.id === "quiz" && <Quiz onDone={() => finish("quiz")} />}
        </section>
        <div className="flex justify-end">
          {nextIndex < LESSONS.length
            ? <button className="j-btn" onClick={() => setOpen(LESSONS[nextIndex].id)}>Next: {LESSONS[nextIndex].title} <ArrowRightIcon aria-hidden="true" className="j-ico" /></button>
            : <button className="j-btn" onClick={() => setOpen(null)}>Back to lessons</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <p className="text-sm text-[var(--color-muted)]">New to D&amp;D? These six short lessons teach the rolls you'll make most, with a training goblin to practise on. Nothing here changes your character.</p>
      <div className="text-xs text-[var(--color-muted)]" role="status">{done.length} of {LESSONS.length} done</div>
      <ol className="space-y-2">
        {LESSONS.map((l, i) => (
          <li key={l.id}>
            <button className="j-card w-full text-left flex items-center gap-3" onClick={() => setOpen(l.id)}>
              <span className="text-2xl" aria-hidden="true"><Glyph g={l.icon} /></span>
              <span className="flex-1"><span className="text-[var(--color-muted)] text-xs">Lesson {i + 1}</span><br />{l.title}</span>
              <span className="text-sm" aria-label={done.includes(l.id) ? "Done" : "Not done yet"}>{done.includes(l.id) ? <CircleCheckIcon aria-hidden="true" className="j-ico" /> : "○"}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Result({ good, children }: { good: boolean; children: React.ReactNode }) {
  return <div role="status" className={`rounded-lg px-3 py-2 text-sm ${good ? "bg-[rgba(50,200,120,0.12)]" : "bg-[rgba(139,26,26,0.25)]"}`}>{children}</div>;
}

function CheckPractice({ roll, onDone }: { roll: Roll; onDone: () => void }) {
  const [r, setR] = useState<number | null>(null);
  const res = r === null ? null : resolveCheck(r, 2, 12);
  return (
    <div className="space-y-2">
      <button className="j-btn" onClick={() => { setR(roll(20)); onDone(); }}><DicesIcon aria-hidden="true" className="j-ico" /> Roll Athletics (d20 + 2)</button>
      {res && r !== null && <Result good={res.success}>You rolled {r} + 2 = <b>{res.total}</b> against DC 12. {res.success ? "The door bursts open!" : "The door holds. In a game you might try again another way, or a friend could help."}</Result>}
    </div>
  );
}

function AttackPractice({ roll, onDone }: { roll: Roll; onDone: () => void }) {
  const [hp, setHp] = useState(7);
  const [log, setLog] = useState<{ text: string; good: boolean } | null>(null);
  function attack() {
    const r = roll(20);
    const a = resolveAttack(r, 5, 15);
    if (!a.hit) {
      setLog({ text: a.autoMiss ? `A natural 1. That always misses.` : `You rolled ${r} + 5 = ${a.total}. That's under AC 15, so it misses.`, good: false });
      return;
    }
    const dice = a.crit ? [roll(8), roll(8)] : [roll(8)];
    const dmg = damageTotal(dice, 3);
    const left = Math.max(0, hp - dmg);
    setHp(left);
    setLog({
      text: `${a.crit ? "A natural 20, a critical hit! " : `You rolled ${r} + 5 = ${a.total}, which beats AC 15. `}Damage: ${dice.join(" + ")} + 3 = ${dmg}. ${left === 0 ? "The goblin is down!" : `The goblin has ${left} hit points left.`}`,
      good: true,
    });
    if (left === 0) onDone();
  }
  return (
    <div className="space-y-2">
      <div className="text-sm"><SkullIcon aria-hidden="true" className="j-ico" /> Training goblin · AC 15 · <b>{hp}</b> / 7 HP</div>
      <div className="flex gap-2">
        <button className="j-btn" disabled={hp === 0} onClick={attack}><SwordsIcon aria-hidden="true" className="j-ico" /> Attack (d20 + 5)</button>
        {hp === 0 && <button className="j-btn j-btn-ghost" onClick={() => { setHp(7); setLog(null); }}>New goblin</button>}
      </div>
      {log && <Result good={log.good}>{log.text}</Result>}
    </div>
  );
}

function SavePractice({ roll, onDone }: { roll: Roll; onDone: () => void }) {
  const [out, setOut] = useState<{ text: string; good: boolean } | null>(null);
  function save() {
    const r = roll(20);
    const res = resolveCheck(r, 2, 13);
    const dice = [roll(6), roll(6)];
    const full = damageTotal(dice, 0);
    const took = res.success ? halfDamage(full) : full;
    setOut({ text: `You rolled ${r} + 2 = ${res.total} against DC 13. ${res.success ? `You dive aside and take half: ${full} halved is ${took}.` : `The flames catch you: ${dice.join(" + ")} = ${took} fire damage.`}`, good: res.success });
    onDone();
  }
  return (
    <div className="space-y-2">
      <button className="j-btn" onClick={save}><ShieldIcon aria-hidden="true" className="j-ico" /> Dexterity save (d20 + 2)</button>
      {out && <Result good={out.good}>{out.text}</Result>}
    </div>
  );
}

function AdvantagePractice({ roll, onDone }: { roll: Roll; onDone: () => void }) {
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [out, setOut] = useState<string | null>(null);
  function go(mode: "adv" | "dis") {
    const a = roll(20);
    const b = roll(20);
    const kept = pickWithMode(a, b, mode);
    setOut(`${mode === "adv" ? "Advantage" : "Disadvantage"}: you rolled ${a} and ${b}. The ${mode === "adv" ? "higher" : "lower"} one counts: ${kept}.`);
    const next = new Set(seen).add(mode);
    setSeen(next);
    if (next.size === 2) onDone();
  }
  return (
    <div className="space-y-2">
      <div className="flex gap-2 flex-wrap">
        <button className="j-btn" onClick={() => go("adv")}><CloverIcon aria-hidden="true" className="j-ico" /> Roll with advantage</button>
        <button className="j-btn j-btn-ghost" onClick={() => go("dis")}><CloudFogIcon aria-hidden="true" className="j-ico" /> Roll with disadvantage</button>
      </div>
      {out && <Result good>{out}</Result>}
    </div>
  );
}

const TURN_CHOICES = [
  { id: "move", label: "Move 30 feet", ok: true },
  { id: "attack", label: "Attack with my sword (action)", ok: true },
  { id: "potion", label: "Drink a potion as well (another action)", ok: false },
  { id: "second", label: "Off-hand dagger attack (bonus action, if I have the feature)", ok: true },
];

function TurnPractice({ onDone }: { onDone: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const right = TURN_CHOICES.every((c) => picked.includes(c.id) === c.ok);
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm mb-1">Practice: which of these can you do on one turn? Tick all that fit.</legend>
      {TURN_CHOICES.map((c) => (
        <label key={c.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => { setChecked(false); setPicked((p) => e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)); }} />
          <GlyphLabel text={c.label} />
        </label>
      ))}
      <button className="j-btn" onClick={() => { setChecked(true); if (right) onDone(); }}>Check</button>
      {checked && <Result good={right}>{right ? "Right! Move, one action, and a bonus action if a feature gives you one." : "Not quite. You get one action per turn, so the potion would have to wait (unless a feature makes it a bonus action)."}</Result>}
    </fieldset>
  );
}

function Quiz({ onDone }: { onDone: () => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(QUIZ.map(() => null));
  const [shown, setShown] = useState(false);
  const score = quizScore(answers);
  return (
    <div className="space-y-3">
      {QUIZ.map((q, i) => (
        <fieldset key={q.q} className="space-y-1">
          <legend className="text-sm font-semibold">{i + 1}. {q.q}</legend>
          {q.options.map((o, j) => (
            <label key={o} className="flex items-center gap-2 text-sm">
              <input type="radio" name={`quiz-${i}`} checked={answers[i] === j} onChange={() => { setShown(false); setAnswers((a) => a.map((x, k) => (k === i ? j : x))); }} />
              {o}
            </label>
          ))}
          {shown && <div className={`text-xs ${answers[i] === q.answer ? "text-[rgb(120,220,160)]" : "text-[var(--color-blood)]"}`}>{answers[i] === q.answer ? <><CheckIcon aria-hidden="true" className="j-ico" /> </> : <><XIcon aria-hidden="true" className="j-ico" /> </>}{q.why}</div>}
        </fieldset>
      ))}
      <button className="j-btn" disabled={answers.some((a) => a === null)} onClick={() => { setShown(true); if (score === QUIZ.length) onDone(); }}>See my score</button>
      {shown && <Result good={score === QUIZ.length}>{score} of {QUIZ.length} right.{score === QUIZ.length ? " You're ready for your first session!" : " Change your answers and try again."}</Result>}
    </div>
  );
}
