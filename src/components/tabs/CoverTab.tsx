import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import { abilityMod, formatMulticlass, parseLevel, profBonusForLevel, totalLevel } from "@/lib/types";
import { CharacterGallery } from "../CharacterGallery";
import { LevelUpButton } from "../LevelUpModal";
import { HelpTip } from "../HelpTip";
import { DND_CLASSES, DND_RACES, DND_BACKGROUNDS, DND_ALIGNMENTS } from "@/lib/dnd-data";

const db = supabase as any;

const DATALISTS: Record<string, readonly string[]> = {
  race: DND_RACES,
  alignment: DND_ALIGNMENTS,
  background: DND_BACKGROUNDS,
};

export function CoverTab({ character, onChange, readOnly }: {
  character: Character; onChange: (c: Character) => void; readOnly: boolean;
}) {
  const [wisdom, setWisdom] = useState<number>(10);
  const [perceptionProf, setPerceptionProf] = useState(false);
  // Nothing is worked out (or saved) until the real scores have loaded.
  const [loaded, setLoaded] = useState(false);
  const prevPP = useRef<number | null>(null);

  // Pull live wisdom + perception proficiency so we can compute passive perception
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [a, s] = await Promise.all([
        db.from("ability_scores").select("wisdom").eq("character_id", character.id).maybeSingle(),
        db.from("skills").select("proficient").eq("character_id", character.id).eq("kind", "skill").eq("name", "Perception").maybeSingle(),
      ]);
      if (cancelled) return;
      setWisdom(a.data?.wisdom ?? 10);
      setPerceptionProf(!!s.data?.proficient);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [character.id]);

  // Derived stats
  const lvl = totalLevel(character);
  const derivedProf = profBonusForLevel(Math.max(1, lvl || 1));
  const derivedPP = 10 + abilityMod(wisdom) + (perceptionProf ? derivedProf : 0);

  useEffect(() => {
    // Never before the scores load (it would save placeholder numbers), and never in a
    // read-only view (the DM looking at a player's sheet).
    if (!loaded || readOnly) return;
    const patch: Partial<Character> = {};
    if (character.proficiency_bonus !== derivedProf) patch.proficiency_bonus = derivedProf;
    // Passive perception follows WIS and proficiency only while it holds the worked-out
    // number (or the starting 10). A number the player set for Expertise, Observant and
    // the like stays as they typed it.
    const stored = character.passive_perception;
    const followsFormula = stored === 10 || stored === prevPP.current;
    if (followsFormula && stored !== derivedPP) patch.passive_perception = derivedPP;
    prevPP.current = followsFormula || stored === derivedPP ? derivedPP : prevPP.current;
    if (Object.keys(patch).length) {
      onChange({ ...character, ...patch });
      void db.from("characters").update(patch).eq("id", character.id).then(({ error }: { error: unknown }) => {
        if (error) console.warn("Couldn't save the worked-out cover numbers", error);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, readOnly, derivedProf, derivedPP]);

  function setField<K extends keyof Character>(k: K, v: Character[K]) {
    onChange({ ...character, [k]: v });
  }

  const classDisplay = formatMulticlass(character.class_level, character.class_level_2 ?? "");

  return (
    <div className="j-fade">
      <div className="j-card j-vignette relative overflow-hidden mb-4" style={{ minHeight: 260 }}>
        {character.image_url ? (
          <img src={character.image_url} alt={character.name} className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-[var(--color-muted)] italic">
            {readOnly ? "No portrait yet" : "Upload images below — the ★ cover appears here."}
          </div>
        )}
      </div>

      <div className="mb-6">
        <CharacterGallery
          characterId={character.id}
          userId={character.user_id}
          readOnly={readOnly}
          onPrimaryChange={(url) => setField("image_url", url)}
          allowAiPortrait
        />
      </div>

      <div className="text-center mb-6">
        {readOnly ? (
          <h1 className="j-h text-5xl">{character.name || "Unnamed"}</h1>
        ) : (
          <input aria-label="Character name"
            className="j-h text-5xl bg-transparent text-center w-full outline-none border-b border-dashed border-[rgba(255,106,0,0.25)] focus:border-[var(--color-ember)]"
            value={character.name}
            onChange={(e) => setField("name", e.target.value)}
            maxLength={80}
          />
        )}
        {readOnly ? (
          <p className="italic text-[var(--color-flame)] mt-2 text-lg">{character.subtitle || ""}</p>
        ) : (
          <input aria-label="Subtitle / titles"
            className="italic text-[var(--color-flame)] mt-2 text-lg bg-transparent text-center w-full outline-none"
            value={character.subtitle}
            placeholder="Subtitle / titles"
            onChange={(e) => setField("subtitle", e.target.value)}
            maxLength={160}
          />
        )}
        {readOnly ? (
          character.in_game_age ? <div className="text-sm text-[var(--color-muted)] mt-1">Age: {character.in_game_age}</div> : null
        ) : (
          <div className="flex items-center justify-center gap-2 mt-2 text-sm text-[var(--color-muted)]">
            Age:
            <input aria-label="In-game age (optional)" className="bg-transparent outline-none border-b border-dashed border-[rgba(255,106,0,0.25)] w-32 text-center"
              placeholder="optional" value={character.in_game_age ?? ""} maxLength={40}
              onChange={(e) => { const v = e.target.value; onChange({ ...character, in_game_age: v }); db.from("characters").update({ in_game_age: v || null }).eq("id", character.id); }} />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
        {/* Class & Level (with multiclass) */}
        <div className="j-card col-span-2 md:col-span-3">
          <div className="flex items-center justify-between gap-2 mb-1"><div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] flex items-center gap-1.5">Class & Level <HelpTip k="class_level" /></div><LevelUpButton character={character} readOnly={readOnly} onApplied={onChange} /></div>
          {readOnly ? (
            <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)", fontSize: "1.1rem" }}>
              {classDisplay || <span className="text-[var(--color-muted)] italic">unset</span>}
              {lvl > 0 && <span className="text-xs text-[var(--color-muted)] ml-2">· total level {lvl}</span>}
            </div>
          ) : (
            <div className="space-y-2">
              <input aria-label="Class and level"
                className="j-input"
                placeholder="War Cleric 3"
                list="dnd-classes"
                value={character.class_level}
                onChange={(e) => setField("class_level", e.target.value)}
              />
              <input aria-label="Second class and level (optional)"
                className="j-input"
                placeholder="Second class (optional) — e.g. Fighter 2"
                list="dnd-classes"
                value={character.class_level_2 ?? ""}
                onChange={(e) => setField("class_level_2", e.target.value as any)}
              />
              <datalist id="dnd-classes">
                {DND_CLASSES.flatMap((c) =>
                  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((l) => (
                    <option key={`${c}-${l}`} value={`${c} ${l}`} />
                  )),
                )}
              </datalist>
              <div className="text-[10px] text-[var(--color-muted)] italic">
                Total level: <span className="text-[var(--color-flame)]">{lvl || 0}</span>
                {" · "}Computed proficiency: <span className="text-[var(--color-flame)]">+{derivedProf}</span>
                {(parseLevel(character.class_level) > 0 || parseLevel(character.class_level_2) > 0) ? "" : "  (add a trailing level number to each class to compute)"}
              </div>
            </div>
          )}
        </div>

        {/* Race / Alignment / Background */}
        {(["race","alignment","background"] as const).map((k) => (
          <div key={k} className="j-card">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5">{k} <HelpTip k={k} /></div>
            {readOnly ? (
              <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)", fontSize: "1.05rem" }}>
                {character[k] || <span className="text-[var(--color-muted)] italic">unset</span>}
              </div>
            ) : (
              <>
                <input aria-label={k.charAt(0).toUpperCase() + k.slice(1)}
                  className="j-input"
                  value={character[k]}
                  list={`dnd-${k}`}
                  onChange={(e) => setField(k, e.target.value)}
                />
                <datalist id={`dnd-${k}`}>
                  {DATALISTS[k].map((v) => <option key={v} value={v} />)}
                </datalist>
              </>
            )}
          </div>
        ))}

        {/* Proficiency — derived, read-only */}
        <div className="j-card">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5">Proficiency <HelpTip k="proficiency" /></div>
          <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)", fontSize: "1.1rem" }}>+{derivedProf}</div>
          <div className="text-[10px] italic text-[var(--color-muted)]">auto · from total level</div>
        </div>

        {/* Passive Perception — derived, read-only */}
        <div className="j-card">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1 flex items-center gap-1.5">Passive Perception <HelpTip k="passive_perception" /></div>
          <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)", fontSize: "1.1rem" }}>{derivedPP}</div>
          <div className="text-[10px] italic text-[var(--color-muted)]">10 + WIS mod{perceptionProf ? " + prof" : ""}</div>
        </div>
      </div>

      <div className="j-affliction">
        <div className="text-[10px] uppercase tracking-widest mb-1 opacity-70">Affliction</div>
        {readOnly ? (
          <div>{character.affliction_note || <span className="opacity-60">no curse weighs upon you</span>}</div>
        ) : (
          <textarea aria-label="Affliction"
            className="bg-transparent w-full outline-none resize-none italic"
            rows={2}
            value={character.affliction_note}
            placeholder="Cursed by the Tower of Crescent Moon…"
            onChange={(e) => setField("affliction_note", e.target.value)}
          />
        )}
      </div>
    </div>
  );
}
