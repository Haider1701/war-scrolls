import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import {
  MAX_RESOURCES, regainResource, restResources, sanitizeResources, spendResource,
  type ClassResource, type ResourceReset,
} from "@/lib/inventory";
import { SparklesIcon, XIcon } from "lucide-react";

const db = supabase as any;

const SUGGESTIONS: { name: string; max: number; reset: ResourceReset }[] = [
  { name: "Channel Divinity", max: 1, reset: "short" },
  { name: "Rage", max: 2, reset: "long" },
  { name: "Ki points", max: 2, reset: "short" },
  { name: "Bardic Inspiration", max: 3, reset: "long" },
  { name: "Action Surge", max: 1, reset: "short" },
  { name: "Wild Shape", max: 2, reset: "short" },
  { name: "Lay on Hands", max: 5, reset: "long" },
  { name: "Sorcery points", max: 2, reset: "long" },
];

/** Uses per rest for class features (Rage, Ki, Channel Divinity...). Saved on the character. */
export function ClassResourcesPanel({ characterId, readOnly }: { characterId: string; readOnly: boolean }) {
  const [list, setList] = useState<ClassResource[] | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", max: "1", reset: "long" as ResourceReset });

  useEffect(() => {
    let alive = true;
    db.from("characters").select("class_resources").eq("id", characterId).maybeSingle().then(({ data, error: err }: any) => {
      if (!alive) return;
      if (err) { setNeedsUpdate(err.code === "42703" || /class_resources/.test(err.message ?? "")); setList([]); return; }
      setList(sanitizeResources(data?.class_resources));
    });
    return () => { alive = false; };
  }, [characterId]);

  async function save(next: ClassResource[]) {
    if (readOnly) return;
    setList(next);
    setError(null);
    const { error: err } = await db.from("characters").update({ class_resources: next }).eq("id", characterId);
    if (err) setError("That didn't save. Check your connection and try again.");
  }

  function add(name: string, max: number, reset: ResourceReset) {
    if (!list || !name.trim() || list.length >= MAX_RESOURCES) return;
    const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    save(sanitizeResources([...list, { id, name: name.trim(), max, used: 0, reset }]));
    setDraft({ name: "", max: "1", reset: "long" });
  }

  if (list === null) return null;

  return (
    <section className="j-card space-y-3" aria-label="Class resources">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="j-h text-xl"><SparklesIcon aria-hidden="true" className="j-ico" /> Class resources</h3>
        {list.length > 0 && !readOnly && !needsUpdate && (
          <div className="flex gap-2">
            <button type="button" className="j-btn-ghost j-tap text-sm" onClick={() => save(restResources(list, "short"))}>Short rest refill</button>
            <button type="button" className="j-btn-ghost j-tap text-sm" onClick={() => save(restResources(list, "long"))}>Long rest refill</button>
          </div>
        )}
      </div>

      {needsUpdate && (
        <p className="text-sm text-[var(--color-muted)] italic">Class resources need a small database update before they can be saved. They'll appear here once it's applied.</p>
      )}
      {error && <p role="alert" className="text-sm text-[var(--color-blood)]">{error}</p>}

      {!needsUpdate && list.length === 0 && (
        <p className="text-sm text-[var(--color-muted)] italic">
          Track features with limited uses, like Rage or Channel Divinity.{readOnly ? "" : " Add one below, or tap a suggestion."}
        </p>
      )}

      {list.map((r) => (
        <div key={r.id} className="flex items-center gap-2 flex-wrap">
          <div className="flex-1 min-w-[8rem]">
            <div>{r.name || "Unnamed"}</div>
            <div className="text-xs text-[var(--color-muted)]">{r.max - r.used} of {r.max} left · refills on a {r.reset} rest</div>
          </div>
          <div className="flex gap-1 flex-wrap" aria-label={`${r.name}: ${r.max - r.used} of ${r.max} left`}>
            {Array.from({ length: Math.min(r.max, 20) }).map((_, i) => (
              <span key={i} className={`inline-block w-4 h-4 rounded-full border ${i < r.max - r.used ? "bg-[rgba(255,106,0,0.6)] border-[var(--color-ember)]" : "border-[var(--color-muted)] opacity-40"}`} />
            ))}
          </div>
          {!readOnly && (
            <div className="flex gap-1">
              <button type="button" className="j-btn j-tap !px-3" disabled={r.used >= r.max} onClick={() => save(spendResource(list, r.id))} aria-label={`Use one ${r.name}`}>Use</button>
              <button type="button" className="j-btn-ghost j-tap !px-3" disabled={r.used <= 0} onClick={() => save(regainResource(list, r.id))} aria-label={`Get one ${r.name} back`}>+1</button>
              <button type="button" className="text-[var(--color-blood)] j-tap !px-2" onClick={() => save(list.filter((x) => x.id !== r.id))} aria-label={`Remove ${r.name}`}><XIcon aria-hidden="true" className="j-ico" /></button>
            </div>
          )}
        </div>
      ))}

      {!readOnly && !needsUpdate && list.length < MAX_RESOURCES && (
        <>
          <form className="flex gap-2 flex-wrap items-end" onSubmit={(e) => { e.preventDefault(); add(draft.name, parseInt(draft.max, 10) || 1, draft.reset); }}>
            <label className="flex-1 min-w-[8rem] text-xs text-[var(--color-muted)]">Name
              <input className="j-input block w-full j-tap" maxLength={40} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Rage" />
            </label>
            <label className="text-xs text-[var(--color-muted)]">Uses
              <input type="number" min={1} max={99} inputMode="numeric" className="j-num block j-tap" value={draft.max} onChange={(e) => setDraft({ ...draft, max: e.target.value })} />
            </label>
            <label className="text-xs text-[var(--color-muted)]">Refills on
              <select className="j-input block j-tap" value={draft.reset} onChange={(e) => setDraft({ ...draft, reset: e.target.value as ResourceReset })}>
                <option value="short">Short rest</option>
                <option value="long">Long rest</option>
              </select>
            </label>
            <button type="submit" className="j-btn j-tap" disabled={!draft.name.trim()}>Add</button>
          </form>
          {list.length === 0 && (
            <div className="flex gap-2 flex-wrap">
              {SUGGESTIONS.map((s) => (
                <button key={s.name} type="button" className="j-cond-pill j-tap" onClick={() => add(s.name, s.max, s.reset)}>{s.name}</button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
