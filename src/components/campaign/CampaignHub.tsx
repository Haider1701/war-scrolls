import { useState, type ReactNode } from "react";
import { supabase } from "@/lib/db";
import { PartyNotes } from "./PartyNotes";
import { useParty } from "./RecapVotes";
import { FactionTracker } from "./FactionTracker";
import { LivingNpcs } from "./LivingNpcs";
import { XpRewards } from "./XpRewards";
import { CampaignTimeline } from "./CampaignTimeline";
import { DowntimePanel } from "./DowntimePanel";
import { Achievements } from "./Achievements";
import { CalendarEvents } from "./CalendarEvents";
import { SafetyTools } from "./SafetyTools";
import { CastleIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

export type HubProps = { campaignId: string; userId: string; isDm: boolean };
type Section = { id: string; label: string; render: (p: HubProps) => ReactNode };

/** Inspiration for every character in the party. The DM can give or take it; players see who has it. */
function PartyInspiration({ campaignId, isDm }: HubProps) {
  const { party, missing, reload } = useParty(campaignId);
  const [error, setError] = useState<string | null>(null);
  if (missing) return null;
  async function give(characterId: string, value: boolean) {
    setError(null);
    const { error: err } = await db.rpc("dm_give_inspiration", {
      _campaign_id: campaignId,
      _character_id: characterId,
      _value: value,
    });
    if (err) setError("That didn't save. Try again.");
    await reload();
  }
  return (
    <section className="j-card space-y-2" aria-label="Inspiration">
      <h3 className="j-h text-xl">✦ Inspiration</h3>
      <p className="text-xs text-[var(--color-muted)]">
        {isDm
          ? "Reward great roleplay. The player sees it on their Table Mode right away."
          : "Who has inspiration right now. Your DM gives it out."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
      {party.length === 0 && (
        <p className="text-sm italic text-[var(--color-muted)]">
          No characters in this campaign yet.
        </p>
      )}
      {party.map((m) => (
        <div key={m.character_id} className="flex items-center gap-2">
          <span className={`text-xl ${m.inspiration ? "j-glow-text" : "opacity-30"}`}>✦</span>
          <span className="flex-1 text-sm">
            <b>{m.character_name}</b>{" "}
            <span className="text-[var(--color-muted)]">
              ({m.player_name}
              {m.level_text ? ` · ${m.level_text}` : ""})
            </span>
          </span>
          {isDm && (
            <button
              type="button"
              className="j-tap j-btn-ghost !py-1 text-sm"
              onClick={() => void give(m.character_id, !m.inspiration)}
            >
              {m.inspiration ? "Take back" : "Give"}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

/** Sections of the Campaign Hub, in order. Other parts of the app add theirs here. */
export const HUB_SECTIONS: Section[] = [
  { id: "notes", label: "📝 Party Notes", render: (p) => <PartyNotes {...p} /> },
  { id: "rewards", label: "✦ Inspiration", render: (p) => <PartyInspiration {...p} /> },
  { id: "npcs", label: "🗣 NPCs", render: (p) => <LivingNpcs {...p} /> },
  {
    id: "factions",
    label: "⚑ Factions",
    render: (p) => <FactionTracker campaignId={p.campaignId} isDm={p.isDm} />,
  },
  { id: "xp", label: "⭐ XP", render: (p) => <XpRewards {...p} /> },
  { id: "timeline", label: "📜 Timeline", render: (p) => <CampaignTimeline {...p} /> },
  { id: "downtime", label: "🛠 Downtime", render: (p) => <DowntimePanel {...p} /> },
  {
    id: "badges",
    label: "🏆 Badges",
    render: (p) => <Achievements campaignId={p.campaignId} isDm={p.isDm} />,
  },
  {
    id: "calendar",
    label: "📅 Calendar",
    render: (p) => <CalendarEvents campaignId={p.campaignId} isDm={p.isDm} />,
  },
  {
    id: "safety",
    label: "🛑 Safety",
    render: (p) => <SafetyTools campaignId={p.campaignId} isDm={p.isDm} />,
  },
];

/**
 * Campaign Hub: one tab for the things the whole party shares. Both the DM and the
 * players open it; what each person can change is checked by the database.
 */
export function CampaignHub(props: HubProps) {
  const [section, setSection] = useState(HUB_SECTIONS[0].id);
  const current = HUB_SECTIONS.find((s) => s.id === section) ?? HUB_SECTIONS[0];
  return (
    <div className="j-fade space-y-4">
      <div>
        <h2 className="j-h text-2xl"><CastleIcon aria-hidden="true" className="j-ico" /> Campaign Hub</h2>
        <p className="text-xs text-[var(--color-muted)]">
          Everything the party shares in one place.
        </p>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Hub sections">
        {HUB_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={s.id === current.id}
            className={`j-tab j-tap whitespace-nowrap ${s.id === current.id ? "j-glow-text border-b-2 border-[var(--color-ember)]" : "text-[var(--color-muted)]"}`}
            onClick={() => setSection(s.id)}
          >
            <GlyphLabel text={s.label} />
          </button>
        ))}
      </div>
      <div role="tabpanel">{current.render(props)}</div>
    </div>
  );
}
