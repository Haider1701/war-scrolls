import { supabase } from "@/integrations/supabase/client";
import { createCampaign } from "@/lib/dmAccess";

const db = supabase as any;

/**
 * A small ready-made campaign, so a new DM has something to run tonight.
 * Original content written for Ember Chronicle.
 */
export const STARTER_CAMPAIGN = {
  name: "The Lamplighter of Hollowmere",
  description:
    "A starter adventure for 3 to 5 level 1 characters. Hollowmere's lamps went dark the night the lamplighter vanished, and something in the marsh has noticed.",
  quests: [
    {
      title: "The Dark Lamps",
      description:
        "Every lamp in Hollowmere went out at once three nights ago, and old Edda Fenwick, the lamplighter, has not been seen since. The village elder asks the party to find her.",
      reward: "25 gold and a free room at the Sodden Boot",
      visible: true,
      objectives: [
        "Talk to Elder Bram at the village well",
        "Search Edda's cottage for clues",
        "Follow the trail of cold wax into the marsh",
      ],
    },
    {
      title: "Wax and Whispers",
      description:
        "The trail leads to a drowned chapel where the Choir of Still Water is trying to put out the last ember of the old shrine. Edda is their prisoner, kept alive to light their ritual.",
      reward: "Edda's silver tinderbox (lights any flame, even underwater)",
      visible: false,
      objectives: [
        "Find a way into the drowned chapel",
        "Free Edda before the bell tolls thirteen",
        "Relight the shrine's ember or let it die",
      ],
    },
    {
      title: "Side job: The Ferryman's Debt",
      description:
        "Old Coll the ferryman owes the wrong people money. He will ferry the party across the marsh for free if they recover his stolen lantern from the reed goblins.",
      reward: "Free crossings and a favour",
      visible: false,
      objectives: ["Find the reed goblins' nest", "Bring back Coll's lantern"],
    },
  ],
  lore: [
    {
      title: "Hollowmere",
      category: "location",
      visible: true,
      content:
        "# Hollowmere\nA fishing village of forty souls on the edge of the Greywash Marsh. Its lamps are lit every dusk by the lamplighter, a duty older than anyone remembers.\n\n**Places:** the Sodden Boot (inn), the village well, Edda's cottage, Coll's ferry.\n\nLocals pray to [[The Hearthkeeper]] and fear the [[Choir of Still Water]].",
    },
    {
      title: "The Hearthkeeper",
      category: "deity",
      visible: true,
      content:
        'A quiet goddess of home fires and safe roads. Her shrines keep a single ember burning. **Saying:** "A light kept is a door closed."',
    },
    {
      title: "Choir of Still Water",
      category: "faction",
      visible: false,
      content:
        "A small cult that believes the marsh was once a sea and wants it back. They hum instead of speaking and carry bells filled with wax.\n\n**Leader:** Sister Mira, a former priestess of [[The Hearthkeeper]].\n**Goal:** put out every ember in [[Hollowmere]] so the water can rise.",
    },
  ],
  handouts: [
    {
      title: "Note found in Edda's cottage",
      handout_type: "letter",
      content:
        "If the lamps go dark, do not look for me in the village. Follow the wax. Bring fire that water cannot drown. — E.",
    },
    {
      title: "Riddle on the chapel door",
      handout_type: "riddle",
      content:
        "I am fed but never eat. I drink and then I die. Speak my name and the door will open. (Answer: fire)",
    },
  ],
} as const;

export type StarterResult = { id: string | null; error: string | null };

/** Creates the starter campaign for this DM. Pages that fail to save are reported, not hidden. */
export async function createStarterCampaign(userId: string): Promise<StarterResult> {
  const c = STARTER_CAMPAIGN;
  const made = await createCampaign(userId, c.name, c.description);
  if (!made.id) return { id: null, error: made.error };
  const campaignId = made.id;
  let failed = 0;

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
      failed++;
      continue;
    }
    const rows = q.objectives.map((text, sort_order) => ({ quest_id: data.id, text, sort_order }));
    const res = await db.from("quest_objectives").insert(rows);
    if (res.error) failed++;
  }
  const lore = await db.from("lore_pages").insert(
    c.lore.map((l) => ({
      campaign_id: campaignId,
      title: l.title,
      category: l.category,
      content: l.content,
      is_visible_to_players: l.visible,
    })),
  );
  if (lore.error) failed++;
  const handouts = await db.from("handouts").insert(
    c.handouts.map((h) => ({
      campaign_id: campaignId,
      title: h.title,
      handout_type: h.handout_type,
      content: h.content,
    })),
  );
  if (handouts.error) failed++;

  return {
    id: campaignId,
    error: failed
      ? "The campaign was made, but some sample pages didn't save. You can add your own in Quests, Lore and Handouts."
      : null,
  };
}
