import { useState } from "react";
import type { Character } from "@/lib/types";
import { PlayerRollPrompt, useCharacterCampaign } from "./RollRequests";
import { SafetyAlert, SafetyButtons } from "./SafetyTools";
import { OctagonXIcon } from "lucide-react";

/** Table Mode, top: the DM's roll requests, safety alerts and the X-card, for a character in a campaign. */
export function TableCampaignBar({
  character,
  readOnly,
}: {
  character: Character;
  readOnly: boolean;
}) {
  const campaignId = useCharacterCampaign(character.id);
  const [safetyOpen, setSafetyOpen] = useState(false);
  if (!campaignId || readOnly) return null;
  return (
    <div className="space-y-2">
      <SafetyAlert campaignId={campaignId} isDm={false} />
      <PlayerRollPrompt campaignId={campaignId} character={character} readOnly={readOnly} />
      <div className="text-right">
        <button
          type="button"
          className="j-btn-ghost !py-1 text-xs min-h-[36px] px-3"
          aria-expanded={safetyOpen}
          onClick={() => setSafetyOpen((v) => !v)}
        >
          <OctagonXIcon aria-hidden="true" className="j-ico" /> Safety
        </button>
      </div>
      {safetyOpen && (
        <div className="j-card">
          <p className="text-xs text-[var(--color-muted)] mb-2">Nobody sees who pressed these.</p>
          <SafetyButtons campaignId={campaignId} compact />
        </div>
      )}
    </div>
  );
}
