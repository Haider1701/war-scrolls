import { supabase } from "@/integrations/supabase/client";
import { createCampaign } from "@/lib/dmAccess";
import { createBuiltMap, syncObjectWalls } from "@/lib/battleApi";
import { premadeById } from "@/lib/premadeCampaigns";

// The generated types don't list every table used here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type PremadeResult = { id: string | null; error: string | null };

/**
 * Makes a premade campaign for this DM: the campaign itself, then its
 * quests, lore, handouts, factions, prep list, random tables, monsters and
 * maps. Parts that fail to save are counted and reported, never hidden.
 * `onStep` gets a short line for each step, for the progress message.
 */
export async function createPremadeCampaign(
  userId: string,
  premadeId: string,
  onStep?: (text: string) => void,
): Promise<PremadeResult> {
  const c = premadeById(premadeId);
  if (!c) return { id: null, error: "That campaign isn't available." };
  onStep?.("Making the campaign…");
  const made = await createCampaign(userId, c.name, c.description);
  if (!made.id) return { id: null, error: made.error };
  const campaignId = made.id;
  const failed: string[] = [];

  onStep?.("Writing the quests…");
  for (const [i, q] of c.quests.entries()) {
    const { data, error } = await db
      .from("quests")
      .insert({
        campaign_id: campaignId,
        title: q.title,
        description: q.description,
        reward: q.reward,
        is_visible_to_players: q.visible,
        sort_order: i,
      })
      .select("id")
      .single();
    if (error || !data) {
      failed.push("quests");
      continue;
    }
    const rows = q.objectives.map((text, sort_order) => ({ quest_id: data.id, text, sort_order }));
    const res = await db.from("quest_objectives").insert(rows);
    if (res.error) failed.push("quest steps");
  }

  onStep?.("Writing the lore and people…");
  const lore = await db.from("lore_pages").insert(
    c.lore.map((l) => ({
      campaign_id: campaignId,
      title: l.title,
      category: l.category,
      content: l.content,
      is_visible_to_players: l.visible,
    })),
  );
  if (lore.error) failed.push("lore");

  const handouts = await db.from("handouts").insert(
    c.handouts.map((h) => ({
      campaign_id: campaignId,
      title: h.title,
      handout_type: h.handout_type,
      content: h.content,
    })),
  );
  if (handouts.error) failed.push("handouts");

  for (const [i, f] of c.factions.entries()) {
    const { data, error } = await db
      .from("campaign_factions")
      .insert({
        campaign_id: campaignId,
        name: f.name,
        description: f.description,
        leader: f.leader,
        standing: f.standing,
        emblem: f.emblem,
        visible_to_players: f.visible,
        sort_order: i,
      })
      .select("id")
      .single();
    if (error || !data) {
      failed.push("factions");
      continue;
    }
    if (f.secret) {
      const s = await db
        .from("campaign_faction_secrets")
        .insert({ faction_id: data.id, campaign_id: campaignId, notes: f.secret });
      if (s.error) failed.push("faction secrets");
    }
  }

  const prep = await db
    .from("campaign_prep_items")
    .insert(c.prep.map((text, position) => ({ campaign_id: campaignId, text, position })));
  if (prep.error) failed.push("prep list");

  const tables = await db
    .from("campaign_random_tables")
    .insert(c.tables.map((t) => ({ campaign_id: campaignId, name: t.name, entries: t.entries })));
  if (tables.error) failed.push("random tables");

  const monsters = await db
    .from("campaign_custom_monsters")
    .insert(c.monsters.map((m) => ({ ...m, campaign_id: campaignId })));
  if (monsters.error) failed.push("monsters");

  // Maps last: each one is drawn in this browser and uploaded.
  for (const [i, pm] of c.maps.entries()) {
    onStep?.(`Drawing map ${i + 1} of ${c.maps.length}: ${pm.name}…`);
    try {
      const plan = pm.build();
      const res = await createBuiltMap(campaignId, pm.name, plan.cols, plan.rows, 4, {
        unit: "ft",
        tiles: plan.tiles,
        objects: plan.objects,
      });
      if (res.error || !res.map) {
        failed.push(`map "${pm.name}"`);
        continue;
      }
      if (plan.objects.some((o) => o.solid)) {
        const we = await syncObjectWalls(res.map, plan.objects);
        if (we) failed.push(`walls on "${pm.name}"`);
      }
    } catch {
      failed.push(`map "${pm.name}"`);
    }
  }

  const unique = [...new Set(failed)];
  return {
    id: campaignId,
    error: unique.length
      ? `The campaign was made, but some parts didn't save: ${unique.join(", ")}. You can add them yourself or start it again.`
      : null,
  };
}
