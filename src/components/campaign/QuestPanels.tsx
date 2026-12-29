import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";

import { MyQuestTracker } from "./MyQuestTracker";
import { EyeIcon, PencilIcon, PlusIcon, ScrollTextIcon, SquareCheckIcon, SquareIcon, Trash2Icon, XIcon } from "lucide-react";
import { Glyph } from "@/components/ui/Glyph";
const db = supabase as any;
type QuestStatus = "active" | "completed" | "failed";
type Objective = { id: string; quest_id: string; text: string; is_done: boolean; sort_order: number };
type Quest = { id: string; campaign_id: string; title: string; description: string; status: QuestStatus; is_visible_to_players: boolean; reward: string | null; sort_order: number; created_at: string; objectives: Objective[] };
const groups: { status: QuestStatus; title: string; icon: string }[] = [
  { status: "active", title: "Active", icon: "⚑" },
  { status: "completed", title: "Completed", icon: "✓" },
  { status: "failed", title: "Failed", icon: "✕" },
];

export function DmQuestPanel({ campaignId }: { campaignId: string }) {
  const [quests, setQuests] = useState<Quest[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Quest | null | "new">(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data } = await db.from("quests").select("*, quest_objectives(*)").eq("campaign_id", campaignId).order("sort_order").order("created_at");
    setQuests((data ?? []).map((q: any) => ({ ...q, objectives: [...(q.quest_objectives ?? [])].sort((a: Objective, b: Objective) => a.sort_order - b.sort_order) })));
    setLoading(false);
  }, [campaignId]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useEffect(() => {
    const channel = supabase.channel(`quests-dm-${campaignId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "quests", filter: `campaign_id=eq.${campaignId}` }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "quest_objectives" }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [campaignId, load]);

  async function saveQuest(draft: QuestDraft) {
    if (!draft.title.trim()) return;
    setBusy(true);
    let id = draft.id;
    if (id) {
      const { error } = await db.from("quests").update({ title: draft.title.trim(), description: draft.description.trim(), reward: draft.reward.trim() || null }).eq("id", id);
      if (error) { alert(error.message); setBusy(false); return; }
    } else {
      const { data, error } = await db.from("quests").insert({ campaign_id: campaignId, title: draft.title.trim(), description: draft.description.trim(), reward: draft.reward.trim() || null, sort_order: quests.length }).select("id").single();
      if (error || !data) { alert(error?.message ?? "Could not save quest."); setBusy(false); return; }
      id = data.id;
    }
    if (id) {
      // Objectives are matched by id, so editing the quest keeps which ones are done.
      const keep = draft.objectives.map((o, index) => ({ ...o, text: o.text.trim(), sort_order: index })).filter((o) => o.text);
      const before = quests.find((q) => q.id === id)?.objectives ?? [];
      const gone = before.filter((o) => !keep.some((k) => k.id === o.id)).map((o) => o.id);
      const problems: string[] = [];
      if (gone.length) {
        const { error } = await db.from("quest_objectives").delete().in("id", gone);
        if (error) problems.push(error.message);
      }
      for (const o of keep.filter((k) => k.id)) {
        const old = before.find((b) => b.id === o.id);
        if (old && old.text === o.text && old.sort_order === o.sort_order) continue;
        const { error } = await db.from("quest_objectives").update({ text: o.text, sort_order: o.sort_order }).eq("id", o.id);
        if (error) problems.push(error.message);
      }
      const added = keep.filter((k) => !k.id).map((o) => ({ quest_id: id, text: o.text, sort_order: o.sort_order }));
      if (added.length) {
        const { error } = await db.from("quest_objectives").insert(added);
        if (error) problems.push(error.message);
      }
      if (problems.length) { alert(`Some objectives couldn't be saved: ${problems[0]}`); }
    }
    await load(); setBusy(false); setEditing(null);
  }

  async function updateQuest(id: string, patch: Partial<Quest>) {
    const { error } = await db.from("quests").update(patch).eq("id", id);
    if (error) alert(error.message); else void load();
  }
  async function toggleObjective(objective: Objective) {
    const { error } = await db.from("quest_objectives").update({ is_done: !objective.is_done }).eq("id", objective.id);
    if (error) alert(error.message); else void load();
  }
  async function deleteQuest(quest: Quest) {
    if (!window.confirm(`Delete “${quest.title}” and its objectives?`)) return;
    const { error } = await db.from("quests").delete().eq("id", quest.id);
    if (error) alert(error.message); else void load();
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3"><div className="flex-1"><h3 className="j-h text-xl"><ScrollTextIcon aria-hidden="true" className="j-ico" /> Quest Log</h3><p className="text-xs text-[var(--color-muted)]">Campaign objectives and rewards</p></div><button className="j-btn" onClick={() => setEditing("new")}><PlusIcon aria-hidden="true" className="j-ico" /> New Quest</button></div>
    {loading ? <div className="py-10 text-center text-[var(--color-muted)]"><span className="j-spinner" /> Gathering the scrolls…</div> : groups.map((group) => {
      const list = quests.filter((q) => q.status === group.status);
      return <div key={group.status} className="space-y-2"><h4 className="j-h text-base"><Glyph g={group.icon} /> {group.title} <span className="text-xs text-[var(--color-muted)]">{list.length}</span></h4>
        {list.length === 0 ? <div className="text-xs italic text-[var(--color-muted)] px-2">No {group.status} quests.</div> : list.map((quest) => <article key={quest.id} className="j-card space-y-3">
          <div className="flex flex-wrap items-start gap-2"><div className="min-w-0 flex-1 basis-full sm:basis-0"><h5 className="j-h text-base break-words">{quest.title}</h5>{quest.description && <p className="text-sm whitespace-pre-wrap mt-1">{quest.description}</p>}</div>
            <select aria-label={`${quest.title} status`} className="j-input !w-auto !py-1 text-xs" value={quest.status} onChange={(e) => void updateQuest(quest.id, { status: e.target.value as QuestStatus })}>{groups.map((g) => <option key={g.status} value={g.status}>{g.title}</option>)}</select>
            <button className="j-btn j-btn-ghost !py-1 j-icon-btn" title="Edit quest" aria-label={`Edit ${quest.title}`} onClick={() => setEditing(quest)}><PencilIcon aria-hidden="true" className="j-ico" /></button><button className="j-btn j-btn-ghost !py-1 j-icon-btn" title="Delete quest" aria-label={`Delete ${quest.title}`} onClick={() => void deleteQuest(quest)}><Trash2Icon aria-hidden="true" className="j-ico" /></button></div>
          {quest.reward && <p className="text-xs text-[var(--color-flame)]">Reward · {quest.reward}</p>}
          {quest.objectives.length > 0 && <div className="space-y-1">{quest.objectives.map((objective) => <label key={objective.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={objective.is_done} onChange={() => void toggleObjective(objective)} className="mt-1 accent-[var(--color-ember)]"/><span className={objective.is_done ? "line-through opacity-60" : ""}>{objective.text}</span></label>)}<div className="text-[10px] uppercase text-[var(--color-muted)]">{quest.objectives.filter((o) => o.is_done).length}/{quest.objectives.length} objectives</div></div>}
          <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]"><input type="checkbox" checked={quest.is_visible_to_players} onChange={(e) => void updateQuest(quest.id, { is_visible_to_players: e.target.checked })} className="accent-[var(--color-ember)]"/><EyeIcon aria-hidden="true" className="j-ico" /> Visible to players</label>
        </article>)}
      </div>;
    })}
    {editing && <QuestEditor quest={editing === "new" ? null : editing} busy={busy} onClose={() => setEditing(null)} onSave={saveQuest}/>}
  </section>;
}

type QuestDraft = { id?: string; title: string; description: string; reward: string; objectives: { id?: string; text: string }[] };

function QuestEditor({ quest, busy, onClose, onSave }: { quest: Quest | null; busy: boolean; onClose: () => void; onSave: (d: QuestDraft) => void }) {
  const [title, setTitle] = useState(quest?.title ?? "");
  const [description, setDescription] = useState(quest?.description ?? "");
  const [reward, setReward] = useState(quest?.reward ?? "");
  const [objectives, setObjectives] = useState<{ id?: string; text: string }[]>(quest?.objectives.map((o) => ({ id: o.id, text: o.text })) ?? [{ text: "" }]);
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label={quest ? "Edit quest" : "New quest"}><div className="j-page w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-3">
    <div className="flex items-center"><h3 className="j-h text-xl flex-1">{quest ? "Edit Quest" : "New Quest"}</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
    <label className="block text-xs text-[var(--color-muted)]">Title<input autoFocus className="j-input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120}/></label>
    <label className="block text-xs text-[var(--color-muted)]">Description<textarea className="j-textarea mt-1" rows={4} value={description} onChange={(e) => setDescription(e.target.value)}/></label>
    <label className="block text-xs text-[var(--color-muted)]">Reward (optional)<input className="j-input mt-1" value={reward} onChange={(e) => setReward(e.target.value)} maxLength={240}/></label>
    <div className="space-y-2"><div className="text-xs text-[var(--color-muted)]">Objectives</div>{objectives.map((value, i) => <div key={value.id ?? `new-${i}`} className="flex gap-2"><input className="j-input" placeholder={`Objective ${i + 1}`} value={value.text} onChange={(e) => setObjectives((items) => items.map((x, n) => n === i ? { ...x, text: e.target.value } : x))}/><button className="j-btn j-btn-ghost" onClick={() => setObjectives((items) => items.filter((_, n) => n !== i))} aria-label="Remove objective">−</button></div>)}<button className="j-btn j-btn-ghost !py-1" onClick={() => setObjectives((x) => [...x, { text: "" }])}><PlusIcon aria-hidden="true" className="j-ico" /> Objective</button></div>
    <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !title.trim()} onClick={() => onSave({ ...(quest ? { id: quest.id } : {}), title, description, reward, objectives })}>{busy ? "Saving…" : "Save Quest"}</button></div>
  </div></div>;
}

export function PlayerQuestPanel({ campaignIds, characterId, readOnly }: { campaignIds: string[]; characterId?: string; readOnly?: boolean }) {
  const [quests, setQuests] = useState<Quest[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!campaignIds.length) { setQuests([]); setLoading(false); return; }
    const { data } = await db.from("quests").select("*, quest_objectives(*)").in("campaign_id", campaignIds).eq("is_visible_to_players", true).order("sort_order").order("created_at");
    setQuests((data ?? []).map((q: any) => ({ ...q, objectives: [...(q.quest_objectives ?? [])].sort((a: Objective, b: Objective) => a.sort_order - b.sort_order) })));
    setLoading(false);
  }, [campaignIds.join(",")]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useEffect(() => {
    if (!campaignIds.length) return;
    const key = crypto.randomUUID();
    const channel = supabase.channel(`quests-player-${key}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "quests" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "quest_objectives" }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [campaignIds.join(","), load]);
  return <section className="space-y-4"><div><h3 className="j-h text-xl"><ScrollTextIcon aria-hidden="true" className="j-ico" /> Quests</h3><p className="text-xs text-[var(--color-muted)]">Your campaign objectives</p></div>
    {characterId && !loading && <MyQuestTracker characterId={characterId} campaignQuests={quests.filter((q) => q.status === "active")} readOnly={readOnly} />}
    {loading ? <div className="py-8 text-center text-[var(--color-muted)]"><span className="j-spinner"/></div> : !quests.length ? <div className="j-card py-10 text-center text-sm italic text-[var(--color-muted)]">No active quests yet.</div> : groups.map((group) => { const list = quests.filter((q) => q.status === group.status); return list.length ? <div key={group.status} className="space-y-2"><h4 className="j-h"><Glyph g={group.icon} /> {group.title}</h4>{list.map((q) => <article key={q.id} className="j-card space-y-2"><h5 className="j-h">{q.title}</h5>{q.description && <p className="text-sm whitespace-pre-wrap">{q.description}</p>}{q.reward && <p className="text-xs text-[var(--color-flame)]">Reward · {q.reward}</p>}{q.objectives.map((o) => <div key={o.id} className={`text-sm ${o.is_done ? "line-through opacity-60" : ""}`}>{o.is_done ? <SquareCheckIcon aria-hidden="true" className="j-ico" /> : <SquareIcon aria-hidden="true" className="j-ico" />} {o.text}</div>)}<div className="text-[10px] text-[var(--color-muted)]">{q.objectives.filter((o) => o.is_done).length}/{q.objectives.length}</div></article>)}</div> : null; })}
  </section>;
}