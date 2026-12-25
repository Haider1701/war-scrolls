import { useEffect, useState } from "react";
import { loadMyReviews, reviewBadge, type MyReview } from "@/lib/sheetReview";
import { CircleCheckIcon, PencilIcon } from "lucide-react";

/**
 * What the player's DM said about this sheet, one line per campaign:
 * approved, changes asked (with the DM's note), or changed after approval.
 * Shows nothing until a DM has reviewed the sheet.
 */
export function SheetReviewBanner({ characterId, refreshKey }: { characterId: string; refreshKey?: string }) {
  const [reviews, setReviews] = useState<MyReview[] | null>(null);

  useEffect(() => {
    let live = true;
    loadMyReviews(characterId).then((r) => { if (live) setReviews(r); });
    return () => { live = false; };
  }, [characterId, refreshKey]);

  if (!reviews || reviews.length === 0) return null;

  return (
    <div className="space-y-2 mb-4">
      {reviews.map((r) => {
        const b = reviewBadge(r);
        const ok = b.tone === "good";
        const text = r.status === "changes"
          ? `Your DM for ${r.campaign_name} asks for changes.`
          : r.changed
            ? `Your DM approved this sheet for ${r.campaign_name}, and you've changed it since. They'll see that.`
            : `Your DM approved this sheet for ${r.campaign_name}.`;
        return (
          <div key={r.campaign_id} className={`j-check ${ok ? "j-check-ok" : ""} text-sm`} role="status">
            <div className="flex items-start gap-2">
              <span aria-hidden>{ok ? <CircleCheckIcon aria-hidden="true" className="j-ico" /> : <PencilIcon aria-hidden="true" className="j-ico" />}</span>
              <div className="flex-1">
                <div>{text}</div>
                {r.note && <div className="text-xs mt-1 italic">“{r.note}”</div>}
                {r.fix_count > 0 && (
                  <div className="text-[11px] text-[var(--color-muted)] mt-1">
                    Your DM fixed {r.fix_count} {r.fix_count === 1 ? "thing" : "things"} on this sheet.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
