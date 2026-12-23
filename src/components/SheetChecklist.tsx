import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import { checkSheet, type SheetFacts, type SheetGap } from "@/lib/sheetCheck";
import * as accountStorage from "@/lib/accountStorage";
import { NotebookPenIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

/** Reads what the checklist needs. Works for the owner, and for a DM the sheet is shared with (row-level security decides). */
export async function loadSheetFacts(character: Character): Promise<SheetFacts> {
  const id = character.id;
  const count = (table: string) => db.from(table).select("id", { count: "exact", head: true }).eq("character_id", id);
  const [scores, skills, attacks, spells, meta, gear] = await Promise.all([
    db.from("ability_scores").select("strength,dexterity,constitution,intelligence,wisdom,charisma").eq("character_id", id).maybeSingle(),
    db.from("skills").select("name,kind,proficient").eq("character_id", id),
    count("attacks"),
    count("spells"),
    db.from("spell_meta").select("spellcasting_ability").eq("character_id", id).maybeSingle(),
    count("equipment"),
  ]);
  const rows: { name: string; kind: string; proficient: boolean }[] = skills.data ?? [];
  return {
    character: {
      name: character.name ?? "", class_level: character.class_level ?? "", class_level_2: character.class_level_2 ?? null,
      race: character.race ?? "", background: character.background ?? "",
      hp_max: character.hp_max ?? 0, armor_class: character.armor_class ?? 10, languages: character.languages ?? "",
    },
    scores: scores.data ?? null,
    proficientSaves: rows.filter((r) => r.kind === "save" && r.proficient).map((r) => r.name),
    proficientSkills: rows.filter((r) => r.kind === "skill" && r.proficient).map((r) => r.name),
    attackCount: attacks.count ?? 0,
    spellCount: spells.count ?? 0,
    spellAbility: meta.data?.spellcasting_ability ?? "",
    equipmentCount: gear.count ?? 0,
  };
}

const hideKey = (id: string) => `ember-codex.sheet-check-hidden.${id}`;

/**
 * "What's still missing" on a player's sheet. Each line says what to add and has
 * a button to the page where it goes. Hidden once nothing is missing; the player
 * can also tuck it away until the list changes.
 */
export function SheetChecklist({ character, refreshKey, onGo, audience = "player" }: {
  character: Character;
  /** Changes whenever the sheet may have changed (for example the open page), so the list is read again. */
  refreshKey?: string;
  onGo?: (tab: SheetGap["tab"]) => void;
  audience?: "player" | "dm";
}) {
  const [gaps, setGaps] = useState<SheetGap[] | null>(null);
  const [open, setOpen] = useState(false);
  const [hiddenSig, setHiddenSig] = useState<string | null>(null);

  // Wait for typing to settle before reading the sheet again.
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      loadSheetFacts(character).then((f) => { if (live) setGaps(checkSheet(f)); }).catch(() => { if (live) setGaps(null); });
    }, gaps === null ? 0 : 700);
    return () => { live = false; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character, refreshKey]);

  useEffect(() => {
    try { setHiddenSig(accountStorage.getItem(hideKey(character.id))); } catch { setHiddenSig(null); }
  }, [character.id]);

  if (!gaps || gaps.length === 0) return null;
  const sig = gaps.map((g) => g.id).join(",");
  if (audience === "player" && hiddenSig === sig) return null;

  function hide() {
    try { accountStorage.setItem(hideKey(character.id), sig); } catch { /* private mode */ }
    setHiddenSig(sig);
  }

  const title = audience === "dm"
    ? `${gaps.length} ${gaps.length === 1 ? "thing" : "things"} still missing on this sheet`
    : `Your sheet is missing ${gaps.length} ${gaps.length === 1 ? "thing" : "things"}`;

  return (
    <div className="j-check mb-4 text-sm" role="status">
      <div className="flex items-center gap-2 flex-wrap">
        <span aria-hidden><NotebookPenIcon aria-hidden="true" className="j-ico" /></span>
        <button className="flex-1 text-left font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
          {title} <span className="text-xs text-[var(--color-muted)] font-normal">{open ? "▲ hide list" : "▼ show"}</span>
        </button>
        {audience === "player" && <button className="text-xs text-[var(--color-muted)] underline" onClick={hide}>Not now</button>}
      </div>
      {open && (
        <ul className="mt-2 space-y-1.5">
          {gaps.map((g) => (
            <li key={g.id} className="flex items-start gap-2">
              <span aria-hidden className="text-[var(--color-flame)]">•</span>
              <span className="flex-1"><GlyphLabel text={g.label} /></span>
              {onGo && <button className="text-xs j-btn j-btn-ghost !py-0.5 !px-2 shrink-0" onClick={() => onGo(g.tab)}>Go to {g.tabLabel}</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
