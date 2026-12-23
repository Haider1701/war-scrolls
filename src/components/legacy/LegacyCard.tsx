import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import type { Character } from "@/lib/types";
import { FlameKindlingIcon, HouseIcon, LandmarkIcon, ScrollTextIcon } from "lucide-react";

const db = supabase as any;
type OldHero = { id: string; name: string; fate: string; class_level: string | null };
type Gear = { id: string; name: string | null; emoji_icon: string | null; rarity: string | null };

/** Retire a hero, mark them fallen, bring them back, or have a new hero carry on an old one's legacy. */
export function LegacyCard({ character, onChange, readOnly }: { character: Character; onChange: (c: Character) => void; readOnly?: boolean }) {
  const fate = character.fate ?? "active";
  const [mode, setMode] = useState<null | "retired" | "fallen" | "legacy">(null);
  const [epitaph, setEpitaph] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  if (character.character_type !== "player") return null;

  async function setFate(next: "active" | "retired" | "fallen") {
    setBusy(true); setError(""); setMsg("");
    const text = next === "active" ? null : epitaph.trim().slice(0, 500) || null;
    const { data, error: e } = await db.rpc("set_character_fate", { _character_id: character.id, _fate: next, _epitaph: text });
    setBusy(false);
    if (e) { setError(isNotSetUp(e) ? NOT_SET_UP : friendlyError(e, "change that")); return; }
    onChange({ ...character, fate: next, epitaph: text, fate_at: next === "active" ? null : new Date().toISOString() });
    setMode(null); setEpitaph("");
    const n = Number(data) || 0;
    setMsg(next === "active" ? `${character.name || "Your hero"} is back at the table.` : `${character.name || "Your hero"} is in your Hall of Fame${n ? ` and on the memorial wall of ${n} campaign${n === 1 ? "" : "s"}` : ""}.`);
  }

  return <div className="j-card space-y-2 mt-4">
    <div className="j-h text-lg"><LandmarkIcon aria-hidden="true" className="j-ico" /> Fate & legacy</div>
    {fate !== "active" && <div className="text-sm">
      <div className="font-semibold">{fate === "fallen" ? <><FlameKindlingIcon aria-hidden="true" className="j-ico" /> Fell in battle</> : <><HouseIcon aria-hidden="true" className="j-ico" /> Retired from adventuring</>}{character.fate_at ? ` on ${new Date(character.fate_at).toLocaleDateString()}` : ""}.</div>
      {character.epitaph && <p className="italic">“{character.epitaph}”</p>}
      {!readOnly && <button className="j-btn j-btn-ghost mt-2" disabled={busy} onClick={() => void setFate("active")}>Bring {character.name || "them"} back</button>}
    </div>}
    {character.legacy_gift && <p className="text-sm"><LandmarkIcon aria-hidden="true" className="j-ico" /> {character.legacy_gift}</p>}
    {fate === "active" && !readOnly && !mode && <div className="flex flex-wrap gap-2">
      <button className="j-btn j-btn-ghost" onClick={() => setMode("retired")}><HouseIcon aria-hidden="true" className="j-ico" /> Retire this hero</button>
      <button className="j-btn j-btn-ghost" onClick={() => setMode("fallen")}><FlameKindlingIcon aria-hidden="true" className="j-ico" /> Mark as fallen</button>
      {!character.legacy_gift && !character.legacy_from && <button className="j-btn j-btn-ghost" onClick={() => setMode("legacy")}><ScrollTextIcon aria-hidden="true" className="j-ico" /> Carry on a legacy</button>}
    </div>}
    {(mode === "retired" || mode === "fallen") && <div className="space-y-2">
      <p className="text-sm">{mode === "fallen" ? "They'll move to your Hall of Fame and onto the memorial wall of their campaign. You can bring them back later (raise dead happens)." : "They hang up their sword and move to your Hall of Fame. You can bring them back any time."}</p>
      <label className="block text-xs text-[var(--color-muted)]">Last words or epitaph (optional)<textarea className="j-textarea mt-1 text-sm" rows={2} maxLength={500} value={epitaph} onChange={(e) => setEpitaph(e.target.value)} placeholder={mode === "fallen" ? "Held the bridge so the others could run." : "Opened a tavern in Phandalin."} /></label>
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={() => setMode(null)}>Cancel</button><button className="j-btn" disabled={busy} onClick={() => void setFate(mode)}>{mode === "fallen" ? "Mark as fallen" : "Retire"}</button></div>
    </div>}
    {mode === "legacy" && <LegacyPicker character={character} onClose={() => setMode(null)} onDone={(gift, from) => { onChange({ ...character, legacy_gift: gift, legacy_from: from }); setMode(null); setMsg(gift); }} />}
    {msg && <p className="text-sm" role="status">{msg}</p>}
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
  </div>;
}

function LegacyPicker({ character, onClose, onDone }: { character: Character; onClose: () => void; onDone: (gift: string, from: string) => void }) {
  const [heroes, setHeroes] = useState<OldHero[] | null>(null);
  const [pick, setPick] = useState("");
  const [gear, setGear] = useState<Gear[]>([]);
  const [item, setItem] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    db.from("characters").select("id,name,fate,class_level").eq("user_id", character.user_id).neq("id", character.id).in("fate", ["retired", "fallen"])
      .then(({ data, error: e }: any) => { if (e) setError(isNotSetUp(e) ? NOT_SET_UP : friendlyError(e, "load your heroes")); setHeroes((data ?? []) as OldHero[]); });
  }, [character.id, character.user_id]);
  useEffect(() => {
    setItem(""); setGear([]);
    if (!pick) return;
    db.from("equipment").select("id,name,emoji_icon,rarity").eq("character_id", pick).then(({ data }: any) => setGear((data ?? []) as Gear[]));
  }, [pick]);
  async function claim() {
    setBusy(true); setError("");
    const { data, error: e } = await db.rpc("claim_legacy", { _new: character.id, _old: pick, _item: item || null });
    setBusy(false);
    if (e) { setError(friendlyError(e, "carry on that legacy")); return; }
    onDone(String(data ?? ""), pick);
  }
  if (heroes === null) return <p className="text-sm italic">Looking through your Hall of Fame…</p>;
  if (heroes.length === 0) return <div className="text-sm space-y-2"><p>You have no retired or fallen heroes yet. When one of your heroes retires or falls, a new hero can carry on their legacy and take one heirloom.</p>{error && <div className="j-affliction" role="alert">{error}</div>}<button className="j-btn j-btn-ghost" onClick={onClose}>OK</button></div>;
  return <div className="space-y-2 text-sm">
    <p>Pick the hero whose story {character.name || "this hero"} carries on. You can take one item from their gear as an heirloom. This can only be done once.</p>
    <label className="block text-xs text-[var(--color-muted)]">Whose legacy<select className="j-input mt-1" value={pick} onChange={(e) => setPick(e.target.value)}>
      <option value="">Choose a hero…</option>
      {heroes.map((h) => <option key={h.id} value={h.id}>{h.fate === "fallen" ? "🕯️" : "🏡"} {h.name || "Unnamed"}{h.class_level ? ` (${h.class_level})` : ""}</option>)}
    </select></label>
    {pick && <label className="block text-xs text-[var(--color-muted)]">Heirloom<select className="j-input mt-1" value={item} onChange={(e) => setItem(e.target.value)}>
      <option value="">No item, just the story</option>
      {gear.map((g) => <option key={g.id} value={g.id}>{g.emoji_icon ?? ""} {g.name || "Item"}{g.rarity && g.rarity !== "common" ? ` (${g.rarity})` : ""}</option>)}
    </select></label>}
    {item && <p className="text-xs text-[var(--color-muted)]">The item moves to {character.name || "this hero"}. If it needed attunement, attune again.</p>}
    {error && <div className="j-affliction" role="alert">{error}</div>}
    <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !pick} onClick={() => void claim()}>Carry on the legacy</button></div>
  </div>;
}
