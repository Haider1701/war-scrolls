import { useRollSharing } from "@/components/DiceRoller";
import type { ShareSetting } from "@/lib/sharedRolls";
import { DicesIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const OPTIONS: { id: ShareSetting; label: string; help: string }[] = [
  { id: "party", label: "Party", help: "Everyone in the campaign sees your rolls" },
  { id: "dm", label: "DM only", help: "Only your DM sees your rolls" },
  { id: "off", label: "Just me", help: "Rolls stay on this screen" },
];

/** Picks who sees this player's dice rolls. */
export function RollShareToggle({ compact = false }: { compact?: boolean }) {
  const { share, setShare } = useRollSharing();
  const current = OPTIONS.find((o) => o.id === share) ?? OPTIONS[0];
  return (
    <div className={`flex items-center gap-2 flex-wrap text-xs ${compact ? "" : "j-card !py-2"}`}>
      <span className="text-[var(--color-muted)] uppercase tracking-widest text-[10px]"><DicesIcon aria-hidden="true" className="j-ico" /> Rolls go to</span>
      <div role="radiogroup" aria-label="Who sees your rolls" className="flex gap-1">
        {OPTIONS.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={share === o.id} title={o.help}
            className={`j-btn !py-1 !px-2 ${share === o.id ? "" : "j-btn-ghost"}`} onClick={() => setShare(o.id)}>
            <GlyphLabel text={o.label} />
          </button>
        ))}
      </div>
      {!compact && <span className="text-[var(--color-muted)] italic">{current.help}.</span>}
    </div>
  );
}
