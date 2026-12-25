import { useState } from "react";
import { supabase } from "@/lib/db";
import { formatCoins, purseInGp, type Coins } from "@/lib/loot";
import { rollLoot, TIER_LABELS, type LootKind, type RolledLoot } from "@/lib/lootRoller";
import { friendlyError } from "@/lib/friendlyError";
import { CoinsIcon, DicesIcon, RotateCwIcon, XIcon } from "lucide-react";

const db = supabase as any;

/** DM tool: roll treasure for a fight by challenge rating, look it over, then drop it in the party loot. */
export function LootRollerDialog({ campaignId, userId, onAddCoins, onClose, onAdded }: {
  campaignId: string; userId: string;
  onAddCoins: (coins: Coins) => Promise<boolean>;
  onClose: () => void; onAdded: () => void;
}) {
  const [cr, setCr] = useState("3");
  const [kind, setKind] = useState<LootKind>("individual");
  const [count, setCount] = useState("4");
  const [result, setResult] = useState<RolledLoot | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function roll() {
    setSkip(new Set());
    setResult(rollLoot(Number(cr) || 0, kind, Number(count) || 1));
  }

  async function add() {
    if (!result) return;
    setBusy(true); setError("");
    const rows = result.items.filter((_, i) => !skip.has(i)).map((it) => ({
      campaign_id: campaignId, name: it.name.slice(0, 120), quantity: it.quantity, value_gp: it.value_gp,
      notes: it.notes.slice(0, 1000) || null, holder_character_id: null, holder_name: null, added_by: userId,
    }));
    if (rows.length) {
      const { error: e } = await db.from("campaign_loot").insert(rows);
      if (e) { setBusy(false); setError(friendlyError(e, "add the loot")); return; }
    }
    const ok = purseInGp(result.coins) > 0 ? await onAddCoins(result.coins) : true;
    setBusy(false);
    if (!ok) { setError("The items were added, but the coins couldn't go in the purse. Add them by hand."); return; }
    onAdded();
  }

  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Roll loot">
    <div className="j-page w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1"><DicesIcon aria-hidden="true" className="j-ico" /> Roll loot</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <p className="text-xs text-[var(--color-muted)]">Roll treasure by challenge rating. Check it, untick what you don't want, then add it to the party loot.</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-[var(--color-muted)]">CR<input inputMode="decimal" className="j-input mt-1" value={cr} onChange={(e) => setCr(e.target.value.replace(/[^\d./]/g, "").slice(0, 4))} /></label>
        <label className="text-xs text-[var(--color-muted)]">Kind<select className="j-input mt-1" value={kind} onChange={(e) => setKind(e.target.value as LootKind)}><option value="individual">Pockets</option><option value="hoard">Hoard</option></select></label>
        {kind === "individual" && <label className="text-xs text-[var(--color-muted)]">Creatures<input inputMode="numeric" className="j-input mt-1" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, "").slice(0, 2))} /></label>}
      </div>
      <button className="j-btn w-full" onClick={roll}>{result ? <><RotateCwIcon aria-hidden="true" className="j-ico" /> Roll again</> : <><DicesIcon aria-hidden="true" className="j-ico" /> Roll</>}</button>
      {result && <div className="j-card space-y-2" aria-live="polite">
        <div className="text-xs text-[var(--color-muted)]">{TIER_LABELS[result.tier]} · {kind === "hoard" ? "hoard" : `${Number(count) || 1} creature(s)`}</div>
        <div><span className="j-h"><CoinsIcon aria-hidden="true" className="j-ico" /> Coins:</span> <span className="j-glow-text">{formatCoins(result.coins)}</span> <span className="text-xs text-[var(--color-muted)]">({purseInGp(result.coins)} gp)</span></div>
        {result.items.length === 0 ? <div className="text-xs italic text-[var(--color-muted)]">No items this time.</div> :
          <ul className="space-y-1 text-sm">{result.items.map((it, i) => <li key={i}><label className="flex items-start gap-2">
            <input type="checkbox" checked={!skip.has(i)} onChange={() => setSkip((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
            <span><b>{it.name}</b> ×{it.quantity} <span className="text-xs text-[var(--color-muted)]">{it.value_gp != null ? `${it.value_gp} gp each · ` : ""}{it.notes}</span></span>
          </label></li>)}</ul>}
      </div>}
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !result} onClick={() => void add()}>{busy ? "Adding…" : "Add to party loot"}</button></div>
    </div>
  </div>;
}
