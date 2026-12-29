import { useEffect, useMemo, useRef, useState } from "react";
import { isGuest } from "@/lib/guest";
import { BackstoryGeneratorModal } from "@/components/BackstoryGeneratorModal";
import { supabase } from "@/lib/db";
import { abilityMod, fmtMod, MAX_IMAGES, MAX_NPCS, MAX_PLAYERS, type CharacterType } from "@/lib/types";
import { Embers } from "./Embers";
import { BackupError, parseBackup, type Backup } from "@/lib/characterBackup";
import { restoreCharacter } from "@/lib/characterBackupIo";
import { SAMPLE_CHARACTER } from "@/lib/sampleCharacter";
import { openSide } from "@/lib/side";
import { turnDirection } from "@/lib/pageTurn";
import { PageTurn } from "./PageTurn";
import { HelpTip } from "./HelpTip";
import { SKILL_HELP, type HelpKey } from "@/lib/fieldHelp";
import { QUIZ, suggestClasses, type QuizAnswers } from "@/lib/characterQuiz";
import {
  ABILITY_KEYS, ABILITY_NAMES, ABILITY_SHORT, ALL_SKILLS, BACKGROUND_TEMPLATES, RACE_TEMPLATES, STARTER_CLASSES,
  findClassTemplate, type ClassTemplate,
} from "@/lib/characterRules";
import {
  DEFAULT_SCORES, buildAutoFill, fixedSkills, skillChoice, standardArrayFor, wizardBackup,
  type AutoFillResult, type Scores,
} from "@/lib/autoFill";
import { DND_ALIGNMENTS, DND_BACKGROUNDS, DND_RACES } from "@/lib/dnd-data";
import {
  METHOD_LABELS, POINT_BUY_BUDGET, POINT_BUY_MAX, POINT_BUY_MIN, POINT_BUY_START, assignFromPool, canRaisePointBuy,
  clampBase, isValidBase, methodRange, pointsLeft, rollSixAbilities, spreadPool, type AbilityRoll, type ScoreMethod,
} from "@/lib/abilityScores";
import { RollDetail } from "@/components/RollDetail";
import { STANDARD_ARRAY } from "@/lib/characterRules";
import { ScoreInput } from "./ScoreInput";
import { ArrowLeftIcon, ArrowRightIcon, BackpackIcon, CastleIcon, CheckIcon, CoinsIcon, CompassIcon, DoorOpenIcon, DramaIcon, FolderOpenIcon, ImageIcon, ScrollTextIcon, ShieldIcon, SparklesIcon, SwordsIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

type PendingImage = { file: File; preview: string };

/** Every page the wizard can show. */
type Page = "path" | "quiz" | "results" | "basics" | "scores" | "skills" | "portraits" | "backstory" | "review";
const PLAYER_STEPS: Page[] = ["basics", "scores", "skills", "portraits", "backstory", "review"];
const NPC_STEPS: Page[] = ["basics", "portraits", "review"];
// Reading order, so moving between pages turns the book the right way.
const WIZARD_ORDER = ["type", "path", ...QUIZ.map((_, i) => `quiz${i}`), "results", ...PLAYER_STEPS];
const STEP_TITLES: Record<Page, string> = {
  path: "", quiz: "", results: "",
  basics: "The basics", scores: "Ability scores", skills: "Skills & gear",
  portraits: "Pictures", backstory: "Backstory", review: "Check and create",
};

export function CreateWizard({
  userId, initialType, onDone, onCancel, onSignOut,
}: {
  userId: string;
  initialType?: CharacterType | null;
  onDone: (newId?: string) => void;
  onCancel?: () => void;
  /** Shown when this is the account's first character, since no menu exists yet. */
  onSignOut?: () => void;
}) {
  const [type, setTypeRaw] = useState<CharacterType | null>(initialType ?? null);
  const [page, setPage] = useState<Page>(initialType === "npc" ? "basics" : "path");
  const [restoring, setRestoring] = useState<"file" | "sample" | null>(null);
  const [restoreErr, setRestoreErr] = useState<string | null>(null);

  // "Help me choose" questions
  const [qIdx, setQIdx] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [usedQuiz, setUsedQuiz] = useState(false);

  // Basics
  const [name, setName] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [classLevel, setClassLevel] = useState("");
  const [classLevel2, setClassLevel2] = useState("");
  const [race, setRace] = useState("");
  const [alignment, setAlignment] = useState("");
  const [background, setBackground] = useState("");

  // Scores and auto-fill
  const [baseScores, setBaseScores] = useState<Scores>(() => spreadPool(STANDARD_ARRAY));
  const [scoresTouched, setScoresTouched] = useState(false);
  const [scoreMethod, setScoreMethod] = useState<ScoreMethod>("standard");
  // One set of dice per character: going back to "Roll dice" shows the same rolls.
  const [rolls, setRolls] = useState<AbilityRoll[] | null>(null);
  const [skillPicks, setSkillPicks] = useState<string[] | null>(null);
  const [useAuto, setUseAuto] = useState(true);

  // Pictures and story
  const [images, setImages] = useState<PendingImage[]>([]);
  const [backstory, setBackstory] = useState("");
  const [aiGen, setAiGen] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [primaryIdx, setPrimaryIdx] = useState(0);

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const isNpc = type === "npc";
  const template = isNpc ? null : findClassTemplate(classLevel);

  // Until the player types their own scores, show the standard set in the order their class needs.
  const shownBase: Scores = useMemo(
    () => (scoresTouched || !template ? baseScores : standardArrayFor(template)),
    [scoresTouched, template, baseScores],
  );

  const fill = useMemo(() => {
    if (isNpc || !useAuto || !template) return null;
    return buildAutoFill({ classLevel, classLevel2, race, background, baseScores: shownBase, skillPicks });
  }, [isNpc, useAuto, template, classLevel, classLevel2, race, background, shownBase, skillPicks]);

  const finalScores: Scores = fill ? fill.scores : shownBase;
  const rollTotals = rolls?.map((r) => r.total);
  const scoresOk = isNpc || isValidBase(scoreMethod, shownBase, rollTotals);
  const scoresProblem = scoresOk ? "" : scoreMethod === "pointbuy"
    ? `Point buy scores must be ${POINT_BUY_MIN} to ${POINT_BUY_MAX} and cost ${POINT_BUY_BUDGET} points or less.`
    : scoreMethod === "manual"
      ? `Typed scores must be ${methodRange("manual").min} to ${methodRange("manual").max}.`
      : "Use each number once.";

  function setType(t: CharacterType | null) {
    setTypeRaw(t);
    setPage(t === "npc" ? "basics" : "path");
    setErr("");
  }

  function setScore(k: keyof Scores, v: number) {
    const { min, max } = methodRange(scoreMethod);
    setBaseScores({ ...shownBase, [k]: Math.max(min, Math.min(max, v)) });
    setScoresTouched(true);
  }

  /** Swap a value from the standard set or the rolls, so each one stays used once. */
  function pickFromPool(k: keyof Scores, v: number) {
    setBaseScores(assignFromPool(shownBase, k, v));
    setScoresTouched(true);
  }

  function chooseMethod(m: ScoreMethod) {
    setScoreMethod(m);
    if (m === "standard") {
      if (template) { setScoresTouched(false); setBaseScores(standardArrayFor(template)); }
      else { setBaseScores(spreadPool(STANDARD_ARRAY)); setScoresTouched(true); }
      return;
    }
    setScoresTouched(true);
    if (m === "pointbuy") setBaseScores({ ...POINT_BUY_START });
    else if (m === "rolled") {
      const r = rolls ?? rollSixAbilities();
      if (!rolls) setRolls(r);
      setBaseScores(spreadPool(r.map((x) => x.total), template?.priority));
    } else setBaseScores(clampBase("manual", shownBase));
  }

  function pickSuggested(t: ClassTemplate) {
    setClassLevel(`${t.name} 1`);
    setRace(t.race);
    setBackground(t.background);
    setScoresTouched(false);
    setSkillPicks(null);
    setUseAuto(true);
    setPage("basics");
  }

  const steps = isNpc ? NPC_STEPS : PLAYER_STEPS;
  const stepIdx = steps.indexOf(page);
  const lastStep = steps.length;

  function goBack() {
    setErr("");
    if (!type) return;
    if (page === "path") return setType(null);
    if (page === "quiz") { if (qIdx > 0) setQIdx(qIdx - 1); else setPage("path"); return; }
    if (page === "results") { setQIdx(QUIZ.length - 1); setPage("quiz"); return; }
    if (stepIdx <= 0) {
      if (isNpc) setType(null);
      else setPage(usedQuiz ? "results" : "path");
      return;
    }
    setPage(steps[stepIdx - 1]);
  }
  function goNext() {
    setErr("");
    if (page === "scores" && !scoresOk) { setErr(scoresProblem); return; }
    if (stepIdx >= 0 && stepIdx < steps.length - 1) setPage(steps[stepIdx + 1]);
  }

  const pageKey = type ? `${type}:${page}:${page === "quiz" ? qIdx : ""}` : "type";
  const pageRank = !type ? "type" : page === "quiz" ? `quiz${qIdx}` : page;
  const lastRank = useRef(pageRank);
  const pageDir = turnDirection(WIZARD_ORDER, lastRank.current, pageRank);
  useEffect(() => { lastRank.current = pageRank; }, [pageRank]);

  function addFiles(fl: FileList | null) {
    if (!fl) return;
    const remaining = MAX_IMAGES - images.length;
    const list = Array.from(fl).slice(0, remaining);
    const promises = list.map(
      (file) => new Promise<PendingImage>((res) => {
        const r = new FileReader();
        r.onload = () => res({ file, preview: r.result as string });
        r.readAsDataURL(file);
      }),
    );
    Promise.all(promises).then((arr) => setImages((prev) => [...prev, ...arr]));
  }
  function removeImage(i: number) {
    setImages((prev) => prev.filter((_, j) => j !== i));
    // Keep the same picture as the main one: removing one before it shifts it up by one,
    // and removing the main one makes the first picture the main one.
    if (i === primaryIdx) setPrimaryIdx(0);
    else if (i < primaryIdx) setPrimaryIdx(primaryIdx - 1);
  }

  async function uploadImages(characterId: string) {
    let primaryUrl = "";
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      // Only the file's type goes into the storage path, never its name (which the player chose).
      const ext = (img.file.name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "img").toLowerCase();
      const path = `${userId}/${characterId}/images/${Date.now()}_${i}.${ext}`;
      const { error: ue } = await supabase.storage.from("character-portraits").upload(path, img.file, { upsert: true });
      if (ue) continue;
      const { data: signed } = await supabase.storage.from("character-portraits").createSignedUrl(path, 60 * 60 * 24 * 365);
      const url = signed?.signedUrl ?? "";
      if (!url) continue;
      const isPrim = i === primaryIdx;
      const { error: ie } = await db.from("character_images").insert({
        character_id: characterId, image_url: url, is_primary: isPrim, sort_order: i,
      });
      if (ie) continue;
      if (isPrim) primaryUrl = url;
    }
    if (primaryUrl) await db.from("characters").update({ image_url: primaryUrl }).eq("id", characterId);
  }

  async function save() {
    if (!type) return;
    setSaving(true); setErr("");
    try {
      if (!isNpc) {
        if (!scoresOk) { setErr(scoresProblem); setPage("scores"); return; }
        // The whole sheet (scores, skills, gear, spells…) goes in the same way a backup is restored.
        const backup = wizardBackup(
          { name, subtitle, classLevel, classLevel2, race, alignment, background, backstory, aiGenerated: aiGen },
          finalScores, fill,
        );
        const id = await restoreCharacter(userId, backup);
        if (aiGen) await db.from("characters").update({ ai_generated: true }).eq("id", id);
        await uploadImages(id);
        onDone(id);
        return;
      }

      const { count } = await db.from("characters").select("id", { count: "exact", head: true })
        .eq("user_id", userId).eq("character_type", type);
      if ((count ?? 0) >= MAX_NPCS) {
        setErr(`You already have ${MAX_NPCS} NPCs. Delete one to create a new one.`);
        return;
      }
      const { data: ch, error: e1 } = await db.from("characters").insert({
        user_id: userId, character_type: type, name, subtitle,
        class_level: "", class_level_2: null,
        race, alignment, background: "", backstory: "", ai_generated: false,
        proficiency_bonus: 2,
        passive_perception: 10 + abilityMod(DEFAULT_SCORES.wisdom),
      }).select().single();
      if (e1) throw e1;
      await uploadImages(ch.id);
      await db.from("ability_scores").insert({ character_id: ch.id, ...DEFAULT_SCORES });
      onDone(ch.id);
    } catch (e: any) {
      setErr(e instanceof BackupError ? e.message : (e?.message ?? "Failed to forge character"));
    } finally { setSaving(false); }
  }

  async function restoreFrom(kind: "file" | "sample", backup: Backup) {
    setRestoring(kind);
    setRestoreErr(null);
    try {
      const id = await restoreCharacter(userId, backup);
      onDone(id);
    } catch (e) {
      setRestoreErr(e instanceof BackupError ? e.message : "That didn't work. Check your connection and try again.");
    } finally {
      setRestoring(null);
    }
  }

  async function onBackupFile(file: File | undefined) {
    if (!file) return;
    setRestoreErr(null);
    try {
      if (file.size > 2 * 1024 * 1024) throw new BackupError("That file is too big to be a character backup (over 2 MB).");
      await restoreFrom("file", parseBackup(await file.text()));
    } catch (e) {
      setRestoreErr(e instanceof BackupError ? e.message : "That file couldn't be read.");
    }
  }

  // Step 0: pick type
  if (!type) {
    return (
      <PageTurn pageKey={pageKey} direction={pageDir} resetScroll>
      <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative">
        <Embers />
        <div className="j-page p-5 pl-8 sm:p-8 md:p-10 w-full max-w-2xl relative">
          <div className="j-spine" />
          <div className="sm:pl-6">
            <div className="flex items-center mb-4">
              {onCancel && <button className="j-btn j-btn-ghost" onClick={onCancel}><ArrowLeftIcon aria-hidden="true" className="j-ico" /> Back</button>}
              <div className="flex-1" />
            </div>
            <h1 className="j-h text-2xl sm:text-3xl text-center mb-2">What shall be forged?</h1>
            <p className="text-center text-[var(--color-muted)] italic mb-6">Choose the kind of soul you are binding into the codex.</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <button data-tour="pick-character" className="j-card text-left hover:shadow-[0_0_24px_-4px_var(--color-ember)] hover:border-[var(--color-ember)] transition group p-5 sm:p-6"
                onClick={() => setType("player")}>
                <div className="text-4xl sm:text-5xl mb-3"><SwordsIcon aria-hidden="true" className="j-ico" /></div>
                <div className="j-h text-xl sm:text-2xl mb-1">Player Character</div>
                <p className="text-sm text-[var(--color-muted)]">Full journal — stats, spells, sessions, gear, and notes. Up to {MAX_PLAYERS}.</p>
              </button>
              <button className="j-card text-left hover:shadow-[0_0_24px_-4px_var(--color-ember)] hover:border-[var(--color-ember)] transition group p-5 sm:p-6"
                onClick={() => setType("npc")}>
                <div className="text-4xl sm:text-5xl mb-3"><DramaIcon aria-hidden="true" className="j-ico" /></div>
                <div className="j-h text-xl sm:text-2xl mb-1">NPC</div>
                <p className="text-sm text-[var(--color-muted)]">A single page — bio, disposition, key stats, and roleplay notes. Up to {MAX_NPCS}.</p>
              </button>
            </div>
            <div className="j-divider-ornate mt-6">✦</div>
            <p className="text-center text-sm text-[var(--color-muted)] mb-3">Or start from something ready-made</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <button className="j-btn j-btn-ghost j-tap w-full" disabled={!!restoring}
                onClick={() => restoreFrom("sample", SAMPLE_CHARACTER)}>
                {restoring === "sample" ? "Adding Sir Johnathen…" : <><ShieldIcon aria-hidden="true" className="j-ico" /> Try a sample character</>}
              </button>
              <label className={`j-btn j-btn-ghost j-tap w-full text-center cursor-pointer ${restoring ? "opacity-60 pointer-events-none" : ""}`}>
                {restoring === "file" ? "Restoring…" : <><FolderOpenIcon aria-hidden="true" className="j-ico" /> Restore from a backup file</>}
                <input type="file" accept="application/json,.json" className="sr-only" disabled={!!restoring}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onBackupFile(f); }} />
              </label>
            </div>
            <p className="text-[11px] italic text-center text-[var(--color-muted)] mt-2">
              The sample is a level 1 War Cleric you can play, edit or delete. Backups come from Settings → Export.
            </p>
            {restoreErr && <p className="text-sm text-center text-[var(--color-blood)] mt-3" role="alert">{restoreErr}</p>}
            <div className="j-divider-ornate mt-6">✦</div>
            <div className="text-center">
              <p className="text-sm text-[var(--color-muted)] mb-2">Here to run a game for your friends?</p>
              <button className="j-btn j-btn-ghost j-tap" data-tour="dm-side" onClick={() => openSide("dm")}><CastleIcon aria-hidden="true" className="j-ico" /> Go to the Dungeon Master side</button>
              <p className="text-[11px] italic text-[var(--color-muted)] mt-2">You don't need a character to run a campaign.</p>
            </div>
            {onSignOut && !onCancel && (
              <div className="text-center mt-6">
                <button className="j-btn j-btn-ghost j-tap !py-1 text-sm" onClick={onSignOut}><DoorOpenIcon aria-hidden="true" className="j-ico" /> {isGuest() ? "Leave guest mode" : "Sign Out"}</button>
              </div>
            )}
          </div>
        </div>
      </div>
      </PageTurn>
    );
  }

  const results = page === "results" ? suggestClasses(answers) : [];
  const heading =
    page === "path" ? "How shall we begin?"
      : page === "quiz" ? "A few questions"
      : page === "results" ? "Your best matches"
      : `Forge Your ${isNpc ? "NPC" : "Codex"}`;
  const subheading =
    page === "quiz" ? `Question ${qIdx + 1} of ${QUIZ.length}`
      : stepIdx >= 0 ? `Step ${stepIdx + 1} of ${lastStep}: ${STEP_TITLES[page]}`
      : "";

  return (
    <PageTurn pageKey={pageKey} direction={pageDir} resetScroll>
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative">
      <Embers />
      <div className="j-page p-5 pl-8 sm:p-6 md:p-10 w-full max-w-2xl relative">
        <div className="j-spine" />
        <div className="sm:pl-6">
          <div className="flex items-center mb-2 gap-2">
            <button className="j-btn j-btn-ghost" onClick={goBack}><ArrowLeftIcon aria-hidden="true" className="j-ico" /> Back</button>
            <div className="flex-1" />
            <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded border border-[var(--color-muted)] text-[var(--color-muted)]">
              {isNpc ? "NPC" : "Player"}
            </span>
          </div>
          <h1 className="j-h text-2xl sm:text-3xl text-center">{heading}</h1>
          {subheading && <p className="text-center text-[var(--color-muted)] italic mb-4">{subheading}</p>}
          <div className="j-divider-ornate">✦</div>

          {page === "path" && (
            <div className="space-y-3">
              <button className="j-choice" onClick={() => { setAnswers({}); setQIdx(0); setUsedQuiz(true); setPage("quiz"); }}>
                <span className="text-3xl"><CompassIcon aria-hidden="true" className="j-ico" /></span>
                <span>
                  <span className="j-h text-lg block">Help me choose</span>
                  <span className="text-sm text-[var(--color-muted)]">New to D&amp;D? Answer {QUIZ.length} quick questions and I'll suggest a class, race and background, then fill in the sheet for you.</span>
                </span>
              </button>
              <button className="j-choice" onClick={() => { setUsedQuiz(false); setPage("basics"); }}>
                <span className="text-3xl"><ScrollTextIcon aria-hidden="true" className="j-ico" /></span>
                <span>
                  <span className="j-h text-lg block">I know what I want</span>
                  <span className="text-sm text-[var(--color-muted)]">Type your class, race and background yourself. I can still fill in the numbers.</span>
                </span>
              </button>
            </div>
          )}

          {page === "quiz" && (
            <div className="space-y-3">
              <p className="j-h text-xl text-center mb-2">{QUIZ[qIdx].question}</p>
              {QUIZ[qIdx].options.map((o) => (
                <button key={o.id} className="j-choice" aria-pressed={answers[QUIZ[qIdx].id] === o.id}
                  onClick={() => {
                    setAnswers({ ...answers, [QUIZ[qIdx].id]: o.id });
                    if (qIdx < QUIZ.length - 1) setQIdx(qIdx + 1); else setPage("results");
                  }}>
                  <span className="text-2xl"><Glyph g={o.emoji} /></span>
                  <span><GlyphLabel text={o.label} /></span>
                </button>
              ))}
              <div className="flex justify-center gap-1.5 pt-2" aria-hidden>
                {QUIZ.map((q, i) => (
                  <span key={q.id} className={`h-1.5 w-6 rounded-full ${i <= qIdx ? "bg-[var(--color-ember)]" : "bg-[var(--color-muted)]/30"}`} />
                ))}
              </div>
            </div>
          )}

          {page === "results" && (
            <div className="space-y-3">
              {results.length === 0 && <p className="text-center italic text-[var(--color-muted)]">Answer every question to see your matches.</p>}
              {results.map((r, i) => (
                <div key={r.template.name} className={`j-card ${i === 0 ? "border-[var(--color-ember)] shadow-[0_0_18px_-8px_var(--color-ember)]" : ""}`}>
                  <div className="flex items-start gap-3">
                    <span className="text-4xl"><Glyph g={r.template.emoji} /></span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="j-h text-xl">{r.template.name}</span>
                        {i === 0 && <span className="j-chip">Best match</span>}
                      </div>
                      <p className="text-sm mt-1">{r.template.blurb}</p>
                      <p className="text-xs text-[var(--color-muted)] mt-1">
                        Goes well with: {r.template.race}, {r.template.background} background
                      </p>
                    </div>
                  </div>
                  <div className="text-right mt-2">
                    <button className={i === 0 ? "j-btn" : "j-btn j-btn-ghost"} onClick={() => pickSuggested(r.template)}>Use {r.template.name}</button>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 justify-center pt-1">
                <button className="j-btn j-btn-ghost" onClick={() => { setAnswers({}); setQIdx(0); setPage("quiz"); }}>Start the questions again</button>
                <button className="j-btn j-btn-ghost" onClick={() => setPage("basics")}>I'll pick myself</button>
              </div>
            </div>
          )}

          {page === "basics" && (
            <div className="space-y-4">
              {template && (
                <div className="j-card flex items-start gap-3 !py-3">
                  <span className="text-3xl"><Glyph g={template.emoji} /></span>
                  <div className="text-sm">
                    <span className="j-h">{template.name}.</span> {template.blurb}
                    {useAuto && <div className="text-xs text-[var(--color-muted)] mt-1"><SparklesIcon aria-hidden="true" className="j-ico" /> I'll fill in the scores, skills, gear and spells for a {template.name} on the next pages. You can change anything.</div>}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="name" label="Name" help="name" v={name} set={setName} />
                <Field id="subtitle" label={isNpc ? "Role / Title" : "Subtitle"} help={isNpc ? undefined : "subtitle"} v={subtitle} set={setSubtitle}
                  placeholder={isNpc ? "Tavernkeeper of Wyrmpost" : "Knight of the Wasting Light"} />
                {!isNpc && (
                  <>
                    <Field id="class" label="Class & Level" help="class_level" v={classLevel} set={(v) => { setClassLevel(v); setSkillPicks(null); }} placeholder="Cleric 1" list="wiz-classes" />
                    <Field id="class2" label="Second Class & Level (optional)" help="class_level_2" v={classLevel2} set={setClassLevel2} placeholder="Fighter 2" list="wiz-classes" />
                  </>
                )}
                <Field id="race" label="Race" help="race" v={race} set={(v) => { setRace(v); setSkillPicks(null); }} placeholder="Human" list="wiz-races" />
                <Field id="alignment" label="Alignment" help="alignment" v={alignment} set={setAlignment} placeholder="Neutral Good" list="wiz-alignments" />
                {!isNpc && <Field id="background" label="Background" help="background" v={background} set={(v) => { setBackground(v); setSkillPicks(null); }} placeholder="Acolyte" list="wiz-backgrounds" />}
              </div>
              {!isNpc && classLevel.trim() && !template && (
                <p className="text-xs italic text-[var(--color-muted)]">
                  I don't have a starter kit for that class, so you'll fill the sheet in yourself. The {STARTER_CLASSES.length} classes in the list get filled in for you.
                </p>
              )}
              <datalist id="wiz-classes">{STARTER_CLASSES.map((c) => <option key={c} value={`${c} 1`} />)}</datalist>
              <datalist id="wiz-races">{uniq([...Object.keys(RACE_TEMPLATES), ...DND_RACES]).map((r) => <option key={r} value={r} />)}</datalist>
              <datalist id="wiz-alignments">{DND_ALIGNMENTS.map((a) => <option key={a} value={a} />)}</datalist>
              <datalist id="wiz-backgrounds">{uniq([...Object.keys(BACKGROUND_TEMPLATES), ...DND_BACKGROUNDS]).map((b) => <option key={b} value={b} />)}</datalist>
            </div>
          )}

          {page === "scores" && (
            <div className="space-y-3">
              <p className="text-sm text-[var(--color-muted)] flex items-center gap-2">
                <span>What your character is good at. 10 is average, 15 is very good.</span>
                <HelpTip k="scores" />
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="How to pick scores">
                {(Object.keys(METHOD_LABELS) as ScoreMethod[]).map((m) => (
                  <button key={m} type="button"
                    className="j-chip" aria-pressed={scoreMethod === m} onClick={() => chooseMethod(m)}>
                    {METHOD_LABELS[m]}
                  </button>
                ))}
                <HelpTip k="score_methods" />
              </div>
              {scoreMethod === "standard" && template && (
                <div className="flex flex-wrap items-center gap-2">
                  <button className="j-btn" onClick={() => chooseMethod("standard")}><SparklesIcon aria-hidden="true" className="j-ico" /> Fill in for a {template.name}</button>
                  <HelpTip k="standard_array" />
                  {scoresTouched && <span className="text-xs italic text-[var(--color-muted)]">You've moved these yourself.</span>}
                </div>
              )}
              {scoreMethod === "pointbuy" && (
                <p className="text-sm" aria-live="polite">
                  Points left: <span className="j-glow-text text-lg">{pointsLeft(shownBase)}</span> of {POINT_BUY_BUDGET}
                </p>
              )}
              {scoreMethod === "standard" && (
                <p className="text-sm text-[var(--color-muted)]">
                  15, 14, 13, 12, 10 and 8, each used once. Change any box to swap two scores.
                </p>
              )}
              {scoreMethod === "rolled" && rolls && (
                <div className="space-y-1">
                  <p className="text-sm text-[var(--color-muted)]">
                    All six rolled for you (4d6, lowest die dropped). You get one set per character. Change any box to swap two scores.
                  </p>
                  <RollDetail rolls={rolls} />
                </div>
              )}
              {scoreMethod === "manual" && (
                <p className="text-sm text-[var(--color-muted)]">
                  For tables where you roll real dice. Each score is {methodRange("manual").min} to {methodRange("manual").max}. Ask your DM first.
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {ABILITY_KEYS.map((k) => {
                  const bonus = fill?.bonuses[k] ?? 0;
                  const total = finalScores[k];
                  const pool = scoreMethod === "standard" ? [...STANDARD_ARRAY] : scoreMethod === "rolled" ? (rollTotals ?? []) : null;
                  return (
                    <div key={k} className="j-card text-center">
                      <div className="text-xs uppercase tracking-widest text-[var(--color-muted)] flex items-center justify-center gap-1.5">
                        {ABILITY_SHORT[k]} <HelpTip k={k} />
                      </div>
                      {pool ? (
                        <select className="j-num text-2xl my-2" aria-label={ABILITY_NAMES[k]} value={shownBase[k]}
                          onChange={(e) => pickFromPool(k, parseInt(e.target.value, 10))}>
                          {Array.from(new Set(pool)).sort((a, b) => b - a).map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      ) : scoreMethod === "pointbuy" ? (
                        <div className="flex items-center justify-center gap-2 my-2">
                          <button type="button" className="j-btn j-btn-ghost j-tap" aria-label={`Lower ${ABILITY_NAMES[k]}`}
                            disabled={shownBase[k] <= POINT_BUY_MIN} onClick={() => setScore(k, shownBase[k] - 1)}>−</button>
                          <span className="j-num text-2xl" aria-live="polite" aria-label={ABILITY_NAMES[k]}>{shownBase[k]}</span>
                          <button type="button" className="j-btn j-btn-ghost j-tap" aria-label={`Raise ${ABILITY_NAMES[k]}`}
                            disabled={!canRaisePointBuy(shownBase, k)} onClick={() => setScore(k, shownBase[k] + 1)}>+</button>
                        </div>
                      ) : (
                        <ScoreInput className="j-num text-2xl my-2" ariaLabel={ABILITY_NAMES[k]} value={shownBase[k]}
                          min={methodRange("manual").min} max={methodRange("manual").max} onCommit={(v) => setScore(k, v)} />
                      )}
                      {bonus > 0 && <div className="text-[11px] text-[var(--color-muted)]">+{bonus} {fill?.race?.name} = {total}</div>}
                      <div className="j-glow-text text-lg">{fmtMod(abilityMod(total))}</div>
                    </div>
                  );
                })}
              </div>
              {!scoresOk && <p className="text-[var(--color-blood)] text-xs" role="alert">{scoresProblem}</p>}
              <p className="text-xs italic text-[var(--color-muted)] flex items-center gap-2">
                The big number is the modifier you add to dice rolls. <HelpTip k="modifier" />
              </p>
            </div>
          )}

          {page === "skills" && (
            <SkillsAndGear template={template} fill={fill} useAuto={useAuto} setUseAuto={setUseAuto} onPicks={setSkillPicks} />
          )}

          {page === "portraits" && (
            <div className="space-y-3">
              <div className="text-xs text-[var(--color-muted)] italic">
                Upload up to {MAX_IMAGES} images. The first is the cover portrait — click ★ to change.
              </div>
              <label className="block">
                <div className="j-card cursor-pointer text-center py-8 border-dashed hover:border-[var(--color-ember)] hover:shadow-[0_0_18px_-6px_var(--color-ember)] transition">
                  <div className="text-4xl mb-2"><ImageIcon aria-hidden="true" className="j-ico" /></div>
                  <div className="text-[var(--color-muted)]">Click or choose images ({images.length}/{MAX_IMAGES})</div>
                  <input type="file" accept="image/*" multiple className="hidden"
                    onChange={(e) => addFiles(e.target.files)} />
                </div>
              </label>
              {images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {images.map((img, i) => (
                    <div key={i} className="relative group aspect-square rounded overflow-hidden border border-[rgba(255,106,0,0.25)]">
                      <img src={img.preview} alt="" className="w-full h-full object-cover" />
                      {primaryIdx === i && (
                        <div className="absolute top-1 left-1 text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-[var(--color-ember)] text-black font-bold">★ Cover</div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-1 flex gap-1 opacity-0 group-hover:opacity-100 transition bg-gradient-to-t from-black/80 to-transparent">
                        {primaryIdx !== i && (
                          <button className="text-xs j-btn j-btn-ghost !py-0.5 !px-2 flex-1" onClick={() => setPrimaryIdx(i)}>Make Cover</button>
                        )}
                        <button className="text-[10px] text-[var(--color-blood)] px-2 hover:text-white" onClick={() => removeImage(i)} aria-label="Remove picture" title="Remove picture"><XIcon aria-hidden="true" className="j-ico" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {page === "backstory" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="j-h text-lg">Backstory</h3>
                {aiGen && (
                  <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border border-[var(--color-ember)] text-[var(--color-ember)]">
                    <SparklesIcon aria-hidden="true" className="j-ico" /> AI Generated
                  </span>
                )}
                <div className="flex-1" />
                <button className="j-btn" onClick={() => setGenOpen(true)}><SparklesIcon aria-hidden="true" className="j-ico" /> Generate with AI</button>
              </div>
              <textarea aria-label="Write your tale, or let the embers write it for you"
                className="j-textarea text-justify"
                rows={9}
                style={{ textIndent: "2em" }}
                value={backstory}
                onChange={(e) => { setBackstory(e.target.value); }}
                placeholder="Write your tale, or let the embers write it for you…"
              />
              <p className="text-xs text-[var(--color-muted)] italic">Optional — you can always write this later.</p>
              {genOpen && (
                <BackstoryGeneratorModal
                  race={race}
                  klass={[classLevel, classLevel2].filter(Boolean).join(" / ")}
                  alignment={alignment}
                  hasExisting={Boolean(backstory.trim())}
                  onClose={() => setGenOpen(false)}
                  onKeep={(t) => { setBackstory(t); setAiGen(true); setGenOpen(false); }}
                />
              )}
            </div>
          )}

          {page === "review" && (
            <div className="space-y-1 text-sm">
              <p><span className="text-[var(--color-muted)]">Type:</span> {isNpc ? "NPC" : "Player Character"}</p>
              <p><span className="text-[var(--color-muted)]">Name:</span> <span className="j-glow-text">{name || "—"}</span></p>
              {!isNpc && <p><span className="text-[var(--color-muted)]">Class:</span> {[classLevel, classLevel2].filter(Boolean).join(" / ") || "—"}</p>}
              <p><span className="text-[var(--color-muted)]">Race:</span> {race || "—"}</p>
              <p><span className="text-[var(--color-muted)]">Alignment:</span> {alignment || "—"}</p>
              {!isNpc && <p><span className="text-[var(--color-muted)]">Background:</span> {background || "—"}</p>}
              <p><span className="text-[var(--color-muted)]">Images:</span> {images.length}</p>
              <p><span className="text-[var(--color-muted)]">Scores:</span> {ABILITY_KEYS.map((k) => `${ABILITY_SHORT[k]} ${finalScores[k]}`).join(" · ")}</p>
              {fill && (
                <>
                  <p><span className="text-[var(--color-muted)]">Hit points:</span> {fill.hpMax} · <span className="text-[var(--color-muted)]">AC:</span> {fill.ac} · <span className="text-[var(--color-muted)]">Speed:</span> {fill.speed} ft</p>
                  <p><span className="text-[var(--color-muted)]">Trained skills:</span> {fill.skills.join(", ")}</p>
                  <p><span className="text-[var(--color-muted)]">Filled in for you:</span> {fill.attacks.length} attacks, {fill.equipment.length} items, {fill.spells.length} spells, {fill.gold} gold</p>
                </>
              )}
              {!isNpc && !fill && (
                <p className="text-xs italic text-[var(--color-muted)] pt-2">The sheet starts mostly empty. The checklist on your sheet shows what's left to fill in.</p>
              )}
              {!name.trim() && <p className="text-[var(--color-blood)] text-xs pt-2">Your character needs a name. Go back to step 1 to add one.</p>}
            </div>
          )}

          {err && <div className="j-affliction mt-4 text-sm" role="alert">{err}</div>}

          {stepIdx >= 0 && (
            <div className="flex justify-between mt-8">
              <button className="j-btn j-btn-ghost" onClick={goBack}><ArrowLeftIcon aria-hidden="true" className="j-ico" /> Back</button>
              {stepIdx < lastStep - 1 ? (
                <button className="j-btn" disabled={page === "basics" && !name.trim()} onClick={goNext}>Next <ArrowRightIcon aria-hidden="true" className="j-ico" /></button>
              ) : (
                <button className="j-btn" disabled={saving || !name.trim()} onClick={save}>
                  {saving ? <span className="inline-flex items-center gap-2"><span className="j-spinner" /> Forging…</span> : "Create Character"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
    </PageTurn>
  );
}

function SkillsAndGear({ template, fill, useAuto, setUseAuto, onPicks }: {
  template: ClassTemplate | null;
  fill: AutoFillResult | null;
  useAuto: boolean;
  setUseAuto: (v: boolean) => void;
  onPicks: (p: string[]) => void;
}) {
  if (!template) {
    return (
      <p className="text-sm italic text-[var(--color-muted)]">
        I can fill this page in for the {STARTER_CLASSES.length} classes in the list. For your class, you'll add skills, gear and spells on your sheet after you create it.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-3 j-card !py-3 cursor-pointer">
        <input type="checkbox" className="h-5 w-5 accent-[var(--color-ember)]" checked={useAuto} onChange={(e) => setUseAuto(e.target.checked)} />
        <span>
          <span className="j-h block">Fill these in for me</span>
          <span className="text-xs text-[var(--color-muted)]">Skills, hit points, armor, weapons, gear and starting spells for a {template.name}. You can change any of it later.</span>
        </span>
      </label>
      {!useAuto && <p className="text-sm italic text-[var(--color-muted)]">Okay, your sheet will start empty apart from what you typed.</p>}
      {fill && <AutoFillPreview fill={fill} onPicks={onPicks} />}
    </div>
  );
}

function AutoFillPreview({ fill, onPicks }: { fill: AutoFillResult; onPicks: (p: string[]) => void }) {
  const t = fill.template;
  const choice = skillChoice(t, fill.race);
  const fixed = fixedSkills(fill.race, fill.background);
  const options = (choice.anyCount ? [...ALL_SKILLS] : [...choice.options]).sort();
  const picks = fill.skillPicks;
  const full = picks.length >= choice.count;

  function toggle(skill: string) {
    if (picks.includes(skill)) onPicks(picks.filter((s) => s !== skill));
    else if (!full) onPicks([...picks, skill]);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Hit points" value={String(fill.hpMax)} help="hp" />
        <Stat label="Armor Class" value={String(fill.ac)} help="ac" />
        <Stat label="Speed" value={`${fill.speed} ft`} help="speed" />
      </div>

      <div>
        <div className="flex items-center gap-2 mb-1">
          <h3 className="j-h text-lg">Skills</h3>
          <HelpTip k="skills" />
          <div className="flex-1" />
          <span className="text-xs text-[var(--color-muted)]">Pick {choice.count} ({picks.length}/{choice.count})</span>
        </div>
        {fixed.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {fixed.map((s) => <span key={s} className="j-chip" data-locked="true" title={SKILL_HELP[s]}><CheckIcon aria-hidden="true" className="j-ico" /> {s}</span>)}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {options.filter((s) => !fixed.includes(s)).map((s) => {
            const on = picks.includes(s);
            return (
              <button key={s} type="button" className="j-chip" aria-pressed={on} disabled={!on && full}
                title={SKILL_HELP[s]} onClick={() => toggle(s)}>
                {on ? <><CheckIcon aria-hidden="true" className="j-ico" /> </> : ""}{s}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] italic text-[var(--color-muted)] mt-1">
          {choice.anyCount
            ? `${t.name}s pick ${choice.classCount} from their own list, and your race adds ${choice.anyCount} more from any skill.`
            : `${t.name}s pick ${choice.classCount} from this list.`}
          {fixed.length > 0 && " The dashed ones come free from your race or background."}
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        <div className="j-card">
          <div className="flex items-center gap-2 mb-1"><span className="j-h"><SwordsIcon aria-hidden="true" className="j-ico" /> Attacks</span><HelpTip k="attacks" /></div>
          {fill.attacks.map((a) => <div key={a.weapon_name}>{a.weapon_name}: <span className="text-[var(--color-flame)]">{a.attack_bonus}</span> to hit, {a.damage_dice} {a.damage_type}</div>)}
        </div>
        <div className="j-card">
          <div className="flex items-center gap-2 mb-1"><span className="j-h"><BackpackIcon aria-hidden="true" className="j-ico" /> Gear</span><HelpTip k="equipment" /></div>
          <div>{fill.equipment.map((g) => `${g.emoji} ${g.name}${g.quantity > 1 ? ` ×${g.quantity}` : ""}`).join(", ")}</div>
          <div className="text-[var(--color-muted)] mt-1"><CoinsIcon aria-hidden="true" className="j-ico" /> {fill.gold} gold</div>
        </div>
        {fill.spellMeta && (
          <div className="j-card sm:col-span-2">
            <div className="flex items-center gap-2 mb-1"><span className="j-h"><SparklesIcon aria-hidden="true" className="j-ico" /> Spells</span><HelpTip k="spell_slots" /></div>
            <div className="text-[var(--color-muted)] text-xs mb-1">
              Cast with {fill.spellMeta.spellcasting_ability} · save DC {fill.spellMeta.spell_save_dc} · spell attack {fmtMod(fill.spellMeta.spell_attack_bonus)}
            </div>
            <div>{fill.spells.map((s) => `${s.name}${s.level === 0 ? " (cantrip)" : ""}`).join(", ")}</div>
          </div>
        )}
        <div className="j-card sm:col-span-2">
          <div className="flex items-center gap-2 mb-1"><span className="j-h"><ShieldIcon aria-hidden="true" className="j-ico" /> Trained in</span><HelpTip k="saves" /></div>
          <div>Saving throws: {fill.saves.map((s) => ABILITY_NAMES[s]).join(", ")}</div>
          {fill.armorProf && <div>Armor: {fill.armorProf}</div>}
          <div>Weapons: {fill.weaponsProf}</div>
          {fill.toolsProf && <div>Tools: {fill.toolsProf}</div>}
          <div>Languages: {fill.languages}</div>
        </div>
      </div>

      {fill.notes.length > 0 && (
        <div className="j-check text-xs space-y-1">
          {fill.notes.map((n) => <p key={n}>• {n}</p>)}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, help }: { label: string; value: string; help: HelpKey }) {
  return (
    <div className="j-card !py-2">
      <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] flex items-center justify-center gap-1"><GlyphLabel text={label} /> <HelpTip k={help} /></div>
      <div className="j-h text-2xl">{value}</div>
    </div>
  );
}

function Field({ id, label, v, set, placeholder, list, help }: {
  id: string; label: string; v: string; set: (s: string) => void; placeholder?: string; list?: string; help?: HelpKey;
}) {
  return (
    <div className="block">
      <span className="text-xs uppercase tracking-widest text-[var(--color-muted)] flex items-center gap-1.5 mb-1">
        <label htmlFor={`wiz-${id}`}><GlyphLabel text={label} /></label>
        {help && <HelpTip k={help} />}
      </span>
      <input id={`wiz-${id}`} className="j-input" value={v} onChange={(e) => set(e.target.value)} placeholder={placeholder} maxLength={120} list={list} />
    </div>
  );
}

function uniq(list: readonly string[]) {
  return Array.from(new Set(list));
}
