import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp } from "@/lib/dbReady";
import { FlameKindlingIcon, HouseIcon, LandmarkIcon, PlusIcon, Trash2Icon } from "lucide-react";

const db = supabase as any;
type Memorial = { id: string; campaign_id: string; character_id: string | null; name: string; title: string | null; image_url: string | null; fate: "retired" | "fallen"; epitaph: string | null; player_name: string | null; created_at: string };

/** A campaign's hall of fame: heroes who retired or fell. The DM can add NPCs and edit or remove entries. */
export function MemorialWall({ campaignId, isDm }: { campaignId: string; isDm?: boolean }) {
  const [rows, setRows] = useState<Memorial[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [fate, setFate] = useState<"fallen" | "retired">("fallen");
  const [epitaph, setEpitaph] = useState("");
  const load = useCallback(async () => {
    const { data, error: e } = await db.from("campaign_memorials").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: false });
    if (isNotSetUp(e)) { setRows([]); return; }
    if (e) { setError(friendlyError(e, "load the hall of fame")); return; }
    setRows((data ?? []) as Memorial[]);
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);

  async function add() {
    if (!name.trim()) return;
    const { error: e } = await db.from("campaign_memorials").insert({ campaign_id: campaignId, name: name.trim().slice(0, 80), title: title.trim().slice(0, 160) || null, fate, epitaph: epitaph.trim().slice(0, 500) || null });
    if (e) { setError(friendlyError(e, "add that")); return; }
    setName(""); setTitle(""); setEpitaph(""); setAdding(false); void load();
  }
  async function remove(m: Memorial) {
    if (!window.confirm(`Take ${m.name} off the wall?`)) return;
    const { error: e } = await db.from("campaign_memorials").delete().eq("id", m.id);
    if (e) setError(friendlyError(e, "remove that")); else void load();
  }

  if (rows === null) return null;
  if (rows.length === 0 && !isDm) return null;
  return <section className="space-y-3 mt-6">
    <div className="flex items-center gap-2"><h3 className="j-h text-xl flex-1"><LandmarkIcon aria-hidden="true" className="j-ico" /> Hall of Fame</h3>{isDm && <button className="j-btn j-btn-ghost" onClick={() => setAdding((v) => !v)}>{adding ? "Close" : <><PlusIcon aria-hidden="true" className="j-ico" /> Honor an NPC</>}</button>}</div>
    {rows.length === 0 && <p className="text-sm italic text-[var(--color-muted)]">No one here yet. When a player retires a hero or marks them fallen, they appear here for the whole party.</p>}
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {adding && <div className="j-card space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <input aria-label="Name" className="j-input" placeholder="Name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="Who they were (Innkeeper of the Yawning Portal)" className="j-input" placeholder="Who they were (Innkeeper of the Yawning Portal)" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="flex gap-2"><select aria-label="Fallen or retired" className="j-input" value={fate} onChange={(e) => setFate(e.target.value as "fallen" | "retired")}><option value="fallen">Fallen</option><option value="retired">Retired</option></select>
        <input aria-label="Epitaph (optional)" className="j-input flex-1" placeholder="Epitaph (optional)" maxLength={500} value={epitaph} onChange={(e) => setEpitaph(e.target.value)} /></div>
      <div className="flex justify-end"><button className="j-btn" disabled={!name.trim()} onClick={() => void add()}>Add to the wall</button></div>
    </div>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map((m) => <article key={m.id} className="j-card flex gap-3">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded bg-[var(--color-page-2)] flex items-center justify-center text-2xl">{m.image_url ? <img src={m.image_url} alt="" className="h-full w-full object-cover grayscale" /> : m.fate === "fallen" ? <FlameKindlingIcon aria-hidden="true" className="j-ico" /> : <HouseIcon aria-hidden="true" className="j-ico" />}</div>
      <div className="flex-1 min-w-0">
        <div className="j-h text-lg break-words">{m.name}</div>
        <div className="text-xs text-[var(--color-muted)]">{m.fate === "fallen" ? "Fell" : "Retired"} · {new Date(m.created_at).toLocaleDateString()}{m.title ? ` · ${m.title}` : ""}{m.player_name ? ` · played by ${m.player_name}` : ""}</div>
        {m.epitaph && <p className="text-sm italic mt-1">“{m.epitaph}”</p>}
      </div>
      {isDm && <button className="j-btn j-btn-ghost !py-1 !px-2 self-start j-icon-btn" aria-label={`Remove ${m.name}`} onClick={() => void remove(m)}><Trash2Icon aria-hidden="true" className="j-ico" /></button>}
    </article>)}</div>
  </section>;
}
