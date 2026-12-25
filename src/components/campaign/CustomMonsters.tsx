import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import {
  ABILITY_KEYS,
  CR_LIST,
  SIZES,
  crToXp,
  sanitizeAbilities,
  splitBlocks,
  type CustomMonster,
} from "@/lib/dmToolkit";
import { isMissingTable } from "./WhisperThread";
import { FlaskConicalIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

/** The same shape the Monster Library uses for Open5e monsters. */
export type LibraryMonster = {
  slug: string;
  name: string;
  size: string;
  type: string;
  subtype?: string | null;
  challenge_rating: string;
  xp: number;
  armor_class: number | number[];
  hit_points: number;
  speed: Record<string, unknown>;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  actions?: { name: string; desc: string }[];
  special_abilities?: { name: string; desc: string }[];
};

export function toLibraryMonster(m: CustomMonster): LibraryMonster {
  const a = sanitizeAbilities(m.abilities);
  return {
    slug: `custom-${m.id}`,
    name: m.name,
    size: m.size,
    type: m.creature_type,
    subtype: "homebrew",
    challenge_rating: m.challenge_rating,
    xp: crToXp(m.challenge_rating),
    armor_class: m.armor_class,
    hit_points: m.hit_points,
    speed: { walk: `${m.speed} ft.` },
    strength: a.str,
    dexterity: a.dex,
    constitution: a.con,
    intelligence: a.int,
    wisdom: a.wis,
    charisma: a.cha,
    special_abilities: splitBlocks(m.traits),
    actions: splitBlocks(m.actions),
  };
}

/** The DM's own monsters for this campaign. */
export function useCustomMonsters(campaignId: string) {
  const [list, setList] = useState<CustomMonster[]>([]);
  const [missing, setMissing] = useState(false);
  const reload = useCallback(async () => {
    const { data, error } = await db
      .from("campaign_custom_monsters")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("name");
    if (error) {
      if (isMissingTable(error)) setMissing(true);
      return;
    }
    setList(data ?? []);
  }, [campaignId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { list, missing, reload };
}

const BLANK = {
  name: "",
  size: "Medium",
  creature_type: "Monstrosity",
  challenge_rating: "1",
  armor_class: 12,
  hit_points: 10,
  speed: 30,
  abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  traits: "",
  actions: "",
  notes: "",
};

/** Make, edit and delete custom stat blocks. */
export function CustomMonsterManager({
  campaignId,
  list,
  onChanged,
  onClose,
}: {
  campaignId: string;
  list: CustomMonster[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(list.length ? null : "new");
  const [form, setForm] = useState<typeof BLANK>(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function open(m: CustomMonster | "new") {
    setError(null);
    if (m === "new") {
      setForm(BLANK);
      setEditing("new");
      return;
    }
    setForm({
      name: m.name,
      size: m.size,
      creature_type: m.creature_type,
      challenge_rating: m.challenge_rating,
      armor_class: m.armor_class,
      hit_points: m.hit_points,
      speed: m.speed,
      abilities: sanitizeAbilities(m.abilities),
      traits: m.traits,
      actions: m.actions,
      notes: m.notes,
    });
    setEditing(m.id);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    setError(null);
    const row = {
      ...form,
      name: form.name.trim().slice(0, 80),
      creature_type: form.creature_type.trim().slice(0, 40) || "Monstrosity",
      armor_class: Math.max(1, Math.min(40, Math.trunc(form.armor_class) || 10)),
      hit_points: Math.max(1, Math.min(2000, Math.trunc(form.hit_points) || 1)),
      speed: Math.max(0, Math.min(300, Math.trunc(form.speed) || 0)),
      abilities: sanitizeAbilities(form.abilities),
    };
    const { error: err } =
      editing === "new"
        ? await db.from("campaign_custom_monsters").insert({ ...row, campaign_id: campaignId })
        : await db.from("campaign_custom_monsters").update(row).eq("id", editing);
    setBusy(false);
    if (err) {
      setError("That monster didn't save. Check the numbers and try again.");
      return;
    }
    setEditing(null);
    onChanged();
  }

  async function remove(m: CustomMonster) {
    if (!window.confirm(`Delete ${m.name}?`)) return;
    await db.from("campaign_custom_monsters").delete().eq("id", m.id);
    onChanged();
  }

  const num = (k: "armor_class" | "hit_points" | "speed", label: string, max: number) => (
    <label className="text-[10px] uppercase text-[var(--color-muted)]">
      <GlyphLabel text={label} />
      <input
        className="j-input mt-1 w-full"
        type="number"
        min={0}
        max={max}
        value={form[k]}
        onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })}
      />
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.8)] p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Custom monsters"
      onClick={onClose}
    >
      <div
        className="j-page max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <h3 className="j-h text-2xl flex-1"><FlaskConicalIcon aria-hidden="true" className="j-ico" /> My monsters</h3>
          <button
            type="button"
            className="j-btn-ghost min-h-[44px] px-3 j-icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <XIcon aria-hidden="true" className="j-ico" />
          </button>
        </div>
        {editing === null && (
          <>
            {list.length === 0 && (
              <p className="text-sm italic text-[var(--color-muted)]">No custom monsters yet.</p>
            )}
            {list.map((m) => (
              <div key={m.id} className="flex items-center gap-2">
                <span className="flex-1">
                  <b>{m.name}</b>{" "}
                  <span className="text-xs text-[var(--color-muted)]">
                    CR {m.challenge_rating} · HP {m.hit_points} · AC {m.armor_class}
                  </span>
                </span>
                <button
                  type="button"
                  className="j-btn-ghost min-h-[44px] px-3 text-sm"
                  onClick={() => open(m)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="j-btn-ghost min-h-[44px] px-3 text-sm j-icon-btn"
                  aria-label={`Delete ${m.name}`}
                  onClick={() => void remove(m)}
                >
                  <Trash2Icon aria-hidden="true" className="j-ico" />
                </button>
              </div>
            ))}
            <button type="button" className="j-btn min-h-[44px]" onClick={() => open("new")}>
              <PlusIcon aria-hidden="true" className="j-ico" /> New monster
            </button>
          </>
        )}
        {editing !== null && (
          <form className="space-y-2" onSubmit={save}>
            <input aria-label="Monster name"
              className="j-input w-full min-h-[44px]"
              placeholder="Monster name"
              maxLength={80}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoFocus
            />
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] uppercase text-[var(--color-muted)]">
                Size
                <select
                  className="j-input mt-1 w-full"
                  value={form.size}
                  onChange={(e) => setForm({ ...form, size: e.target.value })}
                >
                  {SIZES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="text-[10px] uppercase text-[var(--color-muted)]">
                Type
                <input
                  className="j-input mt-1 w-full"
                  maxLength={40}
                  value={form.creature_type}
                  onChange={(e) => setForm({ ...form, creature_type: e.target.value })}
                />
              </label>
              <label className="text-[10px] uppercase text-[var(--color-muted)]">
                CR
                <select
                  className="j-input mt-1 w-full"
                  value={form.challenge_rating}
                  onChange={(e) => setForm({ ...form, challenge_rating: e.target.value })}
                >
                  {CR_LIST.map((c) => (
                    <option key={c} value={c}>
                      {c} ({crToXp(c)} XP)
                    </option>
                  ))}
                </select>
              </label>
              {num("armor_class", "Armor class", 40)}
              {num("hit_points", "Hit points", 2000)}
              {num("speed", "Speed (ft.)", 300)}
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {ABILITY_KEYS.map((k) => (
                <label
                  key={k}
                  className="text-[10px] uppercase text-center text-[var(--color-muted)]"
                >
                  {k}
                  <input
                    className="j-input mt-1 w-full text-center !px-1"
                    type="number"
                    min={1}
                    max={30}
                    value={form.abilities[k]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        abilities: { ...form.abilities, [k]: Number(e.target.value) },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <textarea aria-label="Traits, one per line"
              className="j-input w-full"
              rows={3}
              maxLength={3000}
              placeholder={
                "Traits, one per line. E.g.\nPack Tactics. Advantage when an ally is near."
              }
              value={form.traits}
              onChange={(e) => setForm({ ...form, traits: e.target.value })}
            />
            <textarea aria-label="Actions, one per line"
              className="j-input w-full"
              rows={4}
              maxLength={4000}
              placeholder={"Actions, one per line. E.g.\nBite. +5 to hit, 2d6+3 piercing."}
              value={form.actions}
              onChange={(e) => setForm({ ...form, actions: e.target.value })}
            />
            <textarea aria-label="Notes (tactics, loot)"
              className="j-input w-full"
              rows={2}
              maxLength={2000}
              placeholder="Notes (tactics, loot)"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
            {error && (
              <p role="alert" className="text-sm text-[var(--color-blood)]">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="j-btn-ghost min-h-[44px] px-3"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="j-btn min-h-[44px]"
                disabled={busy || !form.name.trim()}
              >
                {busy ? "Saving…" : "Save monster"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
