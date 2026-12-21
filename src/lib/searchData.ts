import { supabase } from "@/integrations/supabase/client";
import type { SearchRecord } from "@/lib/search";

const db = supabase as any;

/** One table failing (say, offline mid-load) still leaves the rest searchable. */
async function settle(reads: Promise<void>[]) {
  const results = await Promise.allSettled(reads);
  if (results.length && results.every((r) => r.status === "rejected"))
    throw new Error("search load failed");
}

type Tab = { id: string; label: string };
type CharacterLite = {
  id: string;
  name: string | null;
  class_level?: string | null;
  subtitle?: string | null;
  backstory?: string | null;
  goals?: string | null;
};

/** Everything the reader can search from inside one character's journal. */
export async function loadJournalSearch(opts: {
  character: CharacterLite;
  characters: CharacterLite[];
  tabs: Tab[];
  campaignIds: string[];
}): Promise<SearchRecord[]> {
  const { character, characters, tabs, campaignIds } = opts;
  const cid = character.id;
  const has = (id: string) => tabs.some((t) => t.id === id);
  const out: SearchRecord[] = [];

  for (const t of tabs) {
    out.push({
      id: `tab-${t.id}`,
      kind: "page",
      title: t.label.replace(/^[^\p{L}\p{N}]+/u, ""),
      target: t.id,
    });
  }
  for (const c of characters) {
    if (c.id === cid) continue;
    out.push({
      id: c.id,
      kind: "character",
      title: c.name || "Unnamed",
      body: c.class_level || c.subtitle || null,
      target: `character:${c.id}`,
    });
  }
  if (character.backstory || character.goals) {
    out.push({
      id: `backstory-${cid}`,
      kind: "page",
      title: "Backstory",
      body: [character.backstory, character.goals].filter(Boolean).join("\n"),
      target: "backstory",
    });
  }

  const reads: Promise<void>[] = [
    db
      .from("spells")
      .select("id,name,school,description")
      .eq("character_id", cid)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const s of data ?? [])
          out.push({
            id: s.id,
            kind: "spell",
            title: s.name,
            body: [s.school, s.description].filter(Boolean).join(" · "),
            target: "spells",
          });
      }),
    db
      .from("npcs")
      .select("id,name,role,description")
      .eq("character_id", cid)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const n of data ?? [])
          out.push({
            id: n.id,
            kind: "npc",
            title: n.name,
            body: [n.role, n.description].filter(Boolean).join(" · "),
            target: "npcs",
          });
      }),
    db
      .from("equipment")
      .select("id,name,rarity")
      .eq("character_id", cid)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const e of data ?? [])
          out.push({ id: e.id, kind: "item", title: e.name, body: e.rarity, target: "npcs" });
      }),
    db
      .from("sessions")
      .select("id,session_number,title,notes,encounter_notes")
      .eq("character_id", cid)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const s of data ?? []) {
          const title = [
            s.session_number != null ? `Session ${s.session_number}` : "Session",
            s.title,
          ]
            .filter(Boolean)
            .join(": ");
          out.push({
            id: s.id,
            kind: "session",
            title,
            body: [s.notes, s.encounter_notes].filter(Boolean).join("\n"),
            target: "sessions",
          });
        }
      }),
    db
      .from("free_notes")
      .select("id,content")
      .eq("character_id", cid)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const n of data ?? [])
          if (n.content)
            out.push({ id: n.id, kind: "note", title: "Notes", body: n.content, target: "notes" });
      }),
  ];

  if (campaignIds.length) {
    if (has("quests"))
      reads.push(
        db
          .from("quests")
          .select("id,title,description,is_visible_to_players")
          .in("campaign_id", campaignIds)
          .eq("is_visible_to_players", true)
          .then(({ data, error }: any) => {
            if (error) throw error;
            for (const q of data ?? [])
              if (q.is_visible_to_players)
                out.push({
                  id: q.id,
                  kind: "quest",
                  title: q.title,
                  body: q.description,
                  target: "quests",
                });
          }),
      );
    if (has("lore"))
      reads.push(
        db
          .from("lore_pages")
          .select("id,title,content,category,is_visible_to_players")
          .in("campaign_id", campaignIds)
          .eq("is_visible_to_players", true)
          .then(({ data, error }: any) => {
            if (error) throw error;
            for (const l of data ?? [])
              if (l.is_visible_to_players)
                out.push({
                  id: l.id,
                  kind: "lore",
                  title: l.title,
                  body: [l.category, l.content].filter(Boolean).join(" · "),
                  target: "lore",
                });
          }),
      );
    if (has("handouts"))
      reads.push(
        db
          .from("handouts")
          .select("id,title,content,is_revealed")
          .in("campaign_id", campaignIds)
          .eq("is_revealed", true)
          .then(({ data, error }: any) => {
            if (error) throw error;
            for (const h of data ?? [])
              if (h.is_revealed)
                out.push({
                  id: h.id,
                  kind: "handout",
                  title: h.title,
                  body: h.content,
                  target: "handouts",
                });
          }),
      );
  }

  await settle(reads);
  return out;
}

/** Everything a DM can search inside one campaign. */
export async function loadCampaignSearch(
  campaignId: string,
  views: [string, string][],
): Promise<SearchRecord[]> {
  const out: SearchRecord[] = views.map(([id, label]) => ({
    id: `view-${id}`,
    kind: "page",
    title: label.replace(/^[^\p{L}\p{N}]+/u, ""),
    target: id,
  }));
  await settle([
    db
      .from("quests")
      .select("id,title,description")
      .eq("campaign_id", campaignId)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const q of data ?? [])
          out.push({
            id: q.id,
            kind: "quest",
            title: q.title,
            body: q.description,
            target: "quests",
          });
      }),
    db
      .from("lore_pages")
      .select("id,title,content,category")
      .eq("campaign_id", campaignId)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const l of data ?? [])
          out.push({
            id: l.id,
            kind: "lore",
            title: l.title,
            body: [l.category, l.content].filter(Boolean).join(" · "),
            target: "lore",
          });
      }),
    db
      .from("handouts")
      .select("id,title,content")
      .eq("campaign_id", campaignId)
      .then(({ data, error }: any) => {
        if (error) throw error;
        for (const h of data ?? [])
          out.push({
            id: h.id,
            kind: "handout",
            title: h.title,
            body: h.content,
            target: "handouts",
          });
      }),
  ]);
  return out;
}
