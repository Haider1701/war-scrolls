import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import { friendlyError } from "@/lib/friendlyError";
import { BUILT_IN_RECIPES, canCraft, checkMaterials, craftCheck, planConsume, sanitizeRecipe, type InventoryRow, type Recipe } from "@/lib/crafting";
import { formatPrice, parsePrice, payFromPurse, purseCp } from "@/lib/shops";
import type { Coins } from "@/lib/loot";
import * as accountStorage from "@/lib/accountStorage";
import { CheckIcon, DicesIcon, HammerIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { Glyph } from "@/components/ui/Glyph";

const db = supabase as any;
const recipesKey = (id: string) => `ember:recipes:${id}`;
const logKey = (id: string) => `ember:craftlog:${id}`;
type LogLine = { at: string; text: string };

function readJson<T>(key: string, fallback: T): T {
  try { const raw = accountStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function d20(): number {
  const a = new Uint32Array(1); crypto.getRandomValues(a); return (a[0] % 20) + 1;
}

/** Turn materials and coins into items with a tool check. Custom recipes stay on this device. */
export function CraftingTab({ characterId, readOnly }: { characterId: string; readOnly?: boolean }) {
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [purse, setPurse] = useState<Coins | null>(null);
  const [custom, setCustom] = useState<Recipe[]>(() => readJson<Recipe[]>(recipesKey(characterId), []));
  const [log, setLog] = useState<LogLine[]>(() => readJson<LogLine[]>(logKey(characterId), []));
  const [open, setOpen] = useState<Recipe | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [inv, cur] = await Promise.all([
      db.from("equipment").select("id,name,quantity").eq("character_id", characterId),
      db.from("currency").select("cp,sp,ep,gp,pp").eq("character_id", characterId).maybeSingle(),
    ]);
    if (inv.error || cur.error) { setError(friendlyError(inv.error ?? cur.error, "load your pack")); return; }
    setInventory((inv.data ?? []) as InventoryRow[]);
    setPurse((cur.data ?? null) as Coins | null);
  }, [characterId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setCustom(readJson<Recipe[]>(recipesKey(characterId), [])); setLog(readJson<LogLine[]>(logKey(characterId), [])); }, [characterId]);

  const recipes = useMemo(() => [...custom, ...BUILT_IN_RECIPES], [custom]);
  const wallet = purseCp(purse);

  function saveCustom(next: Recipe[]) { setCustom(next); try { accountStorage.setItem(recipesKey(characterId), JSON.stringify(next)); } catch { /* full */ } }
  function addLog(text: string) {
    const next = [{ at: new Date().toISOString(), text }, ...log].slice(0, 30);
    setLog(next); try { accountStorage.setItem(logKey(characterId), JSON.stringify(next)); } catch { /* full */ }
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl"><HammerIcon aria-hidden="true" className="j-ico" /> Crafting</h3><p className="text-xs text-[var(--color-muted)]">Spend coins, materials and downtime days, make a tool check, and the item lands in your gear. Your purse: {formatPrice(wallet)}</p></div>
      {!readOnly && <button className="j-btn j-btn-ghost" onClick={() => setAdding(true)}><PlusIcon aria-hidden="true" className="j-ico" /> My recipe</button>}
    </div>
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-2">{recipes.map((r) => {
      const mats = checkMaterials(r, inventory);
      const can = canCraft(r, inventory, wallet);
      return <article key={r.id} className="j-card space-y-1">
        <div className="flex items-start gap-2">
          <span className="text-2xl" aria-hidden>{r.makes.emoji ? <Glyph g={r.makes.emoji} /> : <HammerIcon aria-hidden="true" className="j-ico" />}</span>
          <div className="flex-1 min-w-0"><div className="j-h text-lg break-words">{r.name}{r.custom ? <span className="ml-1 text-xs text-[var(--color-muted)]">(yours)</span> : null}</div>
            <div className="text-xs text-[var(--color-muted)]">{r.tool ? `${r.tool}, ` : ""}DC {r.dc} · {r.days} day{r.days === 1 ? "" : "s"} · {r.costCp ? formatPrice(r.costCp) : "free"}</div></div>
          {r.custom && !readOnly && <button className="j-btn j-btn-ghost !py-1 !px-2 j-icon-btn" aria-label={`Delete ${r.name}`} onClick={() => saveCustom(custom.filter((c) => c.id !== r.id))}><Trash2Icon aria-hidden="true" className="j-ico" /></button>}
        </div>
        {/* Each material on one line: what's needed on the left, what you have on the right
            (red when it's short), so a missing material lines up instead of filling the line. */}
        {mats.length > 0 && <ul className="text-xs space-y-0.5">{mats.map((m) => <li key={m.name} className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate">{m.need} × {m.name}</span>
          <span className={`shrink-0 text-right ${m.have >= m.need ? "text-[var(--color-muted)]" : "text-[var(--color-blood)]"}`}>
            {m.have >= m.need ? <CheckIcon aria-hidden="true" className="j-ico" /> : <XIcon aria-hidden="true" className="j-ico" />} {m.have >= m.need ? `have ${m.have}` : `missing ${m.need - m.have}`}
          </span>
        </li>)}</ul>}
        {!readOnly && <button className="j-btn w-full !py-1" disabled={!can.ok} title={can.reason} onClick={() => setOpen(r)}>{can.ok ? "Craft" : can.reason}</button>}
      </article>;
    })}</div>
    {log.length > 0 && <div className="j-card"><div className="j-h mb-1">Crafting log</div><ul className="space-y-0.5 text-xs">{log.slice(0, 10).map((l) => <li key={l.at}>{new Date(l.at).toLocaleDateString()} · {l.text}</li>)}</ul></div>}
    {open && <CraftDialog recipe={open} characterId={characterId} onClose={() => setOpen(null)} onDone={(text) => { addLog(text); setOpen(null); void load(); }} />}
    {adding && <RecipeForm onClose={() => setAdding(false)} onSave={(r) => { saveCustom([r, ...custom.filter((c) => c.id !== r.id)].slice(0, 40)); setAdding(false); }} />}
  </section>;
}

function CraftDialog({ recipe, characterId, onClose, onDone }: { recipe: Recipe; characterId: string; onClose: () => void; onDone: (text: string) => void }) {
  const [bonus, setBonus] = useState(() => readJson<string>(`ember:craftbonus:${characterId}:${recipe.tool}`, "0"));
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ roll: number; total: number; success: boolean } | null>(null);
  const [error, setError] = useState("");

  async function craft() {
    setBusy(true); setError("");
    try { accountStorage.setItem(`ember:craftbonus:${characterId}:${recipe.tool}`, JSON.stringify(bonus)); } catch { /* full */ }
    const roll = own ? Math.max(1, Math.min(20, Math.trunc(Number(own)))) : d20();
    const check = craftCheck(roll, Math.trunc(Number(bonus) || 0), recipe.dc);
    setResult({ roll, ...check });
    if (!check.success) {
      setBusy(false);
      onDoneLater(`Tried ${recipe.name}: rolled ${check.total} vs DC ${recipe.dc}, failed. Coins and materials kept, ${recipe.days} day${recipe.days === 1 ? "" : "s"} spent.`);
      return;
    }
    // Read the pack and purse fresh, so nothing that changed meanwhile gets lost.
    const [inv, cur] = await Promise.all([
      db.from("equipment").select("id,name,quantity").eq("character_id", characterId),
      db.from("currency").select("cp,sp,ep,gp,pp").eq("character_id", characterId).maybeSingle(),
    ]);
    if (inv.error || cur.error) { setBusy(false); setError(friendlyError(inv.error ?? cur.error, "craft that")); return; }
    const rows = (inv.data ?? []) as InventoryRow[];
    const can = canCraft(recipe, rows, purseCp(cur.data));
    if (!can.ok) { setBusy(false); setError(can.reason); return; }
    if (recipe.costCp > 0) {
      const next = payFromPurse(cur.data as Coins, recipe.costCp);
      if (!next) { setBusy(false); setError("Not enough coins"); return; }
      const { error: e } = await db.from("currency").update(next).eq("character_id", characterId);
      if (e) { setBusy(false); setError(friendlyError(e, "pay for the materials")); return; }
    }
    const plan = planConsume(recipe, rows);
    for (const step of plan) {
      const { error: e } = step.left > 0
        ? await db.from("equipment").update({ quantity: step.left }).eq("id", step.id)
        : await db.from("equipment").delete().eq("id", step.id);
      if (e) { setBusy(false); setError(friendlyError(e, "use up the materials")); return; }
    }
    const key = recipe.makes.name.trim().toLowerCase();
    const same = rows.find((r) => (r.name ?? "").trim().toLowerCase() === key && !plan.some((s) => s.id === r.id && s.left === 0));
    const sameLeft = same ? plan.find((s) => s.id === same.id)?.left ?? (Number(same.quantity) || 1) : 0;
    const { error: e } = same
      ? await db.from("equipment").update({ quantity: sameLeft + recipe.makes.qty }).eq("id", same.id)
      : await db.from("equipment").insert({ character_id: characterId, name: recipe.makes.name, quantity: recipe.makes.qty, emoji_icon: recipe.makes.emoji ?? "⚒️", rarity: recipe.makes.rarity ?? "common", weight: recipe.makes.weight ?? 0 });
    setBusy(false);
    if (e) { setError(friendlyError(e, "add the item to your gear")); return; }
    onDoneLater(`Made ${recipe.makes.qty} × ${recipe.makes.name} (rolled ${check.total} vs DC ${recipe.dc}).`);
  }
  const [doneText, setDoneText] = useState("");
  function onDoneLater(text: string) { setDoneText(text); }

  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label={`Craft ${recipe.name}`}>
    <div className="j-page w-full max-w-sm max-h-[90dvh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">Craft {recipe.name}</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={() => (doneText ? onDone(doneText) : onClose())} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      {!result && <>
        <p className="text-sm">{recipe.tool ? `${recipe.tool} check` : "Ability check"}, DC {recipe.dc}. Costs {recipe.costCp ? formatPrice(recipe.costCp) : "no coins"}{recipe.materials.length ? ` and ${recipe.materials.map((m) => `${m.qty} × ${m.name}`).join(", ")}` : ""}. Takes {recipe.days} day{recipe.days === 1 ? "" : "s"}.</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-[var(--color-muted)]">Your bonus<input inputMode="numeric" className="j-input mt-1" value={bonus} onChange={(e) => setBonus(e.target.value.replace(/[^\d-]/g, "").slice(0, 3))} /></label>
          <label className="text-xs text-[var(--color-muted)]">Rolled real dice? d20<input inputMode="numeric" className="j-input mt-1" value={own} placeholder="auto" onChange={(e) => setOwn(e.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
        </div>
        <p className="text-xs text-[var(--color-muted)]">If the check fails you keep your coins and materials; only the time is lost.</p>
      </>}
      {result && <div className={`j-card text-center ${result.success ? "" : "j-affliction"}`}><div className="text-xs">d20 {result.roll} + {Math.trunc(Number(bonus) || 0)}</div><div className="j-h text-3xl">{result.total}</div><div className="font-semibold">{result.success ? (busy ? "Success! Crafting…" : doneText ? "Success!" : "Success") : "Not this time"}</div>{doneText && <p className="text-sm mt-1">{doneText}</p>}</div>}
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2">{!result ? <><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy} onClick={() => void craft()}><DicesIcon aria-hidden="true" className="j-ico" /> Roll and craft</button></> : <button className="j-btn" disabled={busy} onClick={() => (doneText ? onDone(doneText) : onClose())}>Done</button>}</div>
    </div>
  </div>;
}

function RecipeForm({ onClose, onSave }: { onClose: () => void; onSave: (r: Recipe) => void }) {
  const [name, setName] = useState("");
  const [makesQty, setMakesQty] = useState("1");
  const [tool, setTool] = useState("");
  const [dc, setDc] = useState("12");
  const [cost, setCost] = useState("");
  const [days, setDays] = useState("1");
  const [mats, setMats] = useState("");
  const [error, setError] = useState("");
  function save() {
    const costCp = cost.trim() ? parsePrice(cost) : 0;
    if (costCp === null) { setError("Write the cost like 5 gp or 2 gp 5 sp."); return; }
    const materials = mats.split(/\n|,/).map((line) => { const m = line.trim().match(/^(\d+)\s*[x×]?\s*(.+)$/i); return m ? { name: m[2], qty: Number(m[1]) } : { name: line.trim(), qty: 1 }; }).filter((m) => m.name);
    const r = sanitizeRecipe({ name, makes: { name, qty: Number(makesQty) || 1 }, tool, dc: Number(dc), costCp, days: Number(days), materials });
    if (!r) { setError("Give the recipe a name."); return; }
    onSave(r);
  }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="New recipe">
    <div className="j-page w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">New recipe</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <div className="grid grid-cols-[1fr_5rem] gap-2">
        <label className="text-xs text-[var(--color-muted)]">Makes<input className="j-input mt-1" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Smoke bomb" autoFocus /></label>
        <label className="text-xs text-[var(--color-muted)]">How many<input inputMode="numeric" className="j-input mt-1" value={makesQty} onChange={(e) => setMakesQty(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-[var(--color-muted)]">Tool<input className="j-input mt-1" value={tool} maxLength={60} onChange={(e) => setTool(e.target.value)} placeholder="Alchemist's supplies" /></label>
        <label className="text-xs text-[var(--color-muted)]">DC<input inputMode="numeric" className="j-input mt-1" value={dc} onChange={(e) => setDc(e.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
        <label className="text-xs text-[var(--color-muted)]">Cost<input className="j-input mt-1" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="5 gp" /></label>
        <label className="text-xs text-[var(--color-muted)]">Days<input inputMode="numeric" className="j-input mt-1" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
      </div>
      <label className="block text-xs text-[var(--color-muted)]">Materials from your gear, one per line (like "2 x Bat guano")<textarea className="j-textarea mt-1 text-sm" rows={3} value={mats} onChange={(e) => setMats(e.target.value)} /></label>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" onClick={save}>Save recipe</button></div>
    </div>
  </div>;
}
