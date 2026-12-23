import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import { ABILITY_KEYS, ABILITY_NAMES } from "@/lib/characterRules";
import { SheetChecklist } from "./SheetChecklist";
import {
  buildFixPatch, fixSheet, loadCampaignReviews, reviewBadge, reviewSheet,
  type CampaignReview, type ReviewStatus,
} from "@/lib/sheetReview";
import { CircleCheckIcon, PencilIcon, SaveIcon, ShieldIcon, WrenchIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

const TEXT_FIELDS = [
  { k: "class_level", label: "Class & level" },
  { k: "class_level_2", label: "Second class" },
  { k: "race", label: "Race" },
  { k: "background", label: "Background" },
] as const;
const NUM_FIELDS = [
  { k: "hp_max", label: "Max HP" },
  { k: "armor_class", label: "AC" },
  { k: "speed", label: "Speed" },
] as const;

function toneColor(tone: "good" | "warn" | "muted") {
  return tone === "good" ? "var(--color-ally)" : tone === "warn" ? "var(--color-flame)" : "var(--color-muted)";
}

/**
 * The DM's review box on a player's sheet: what's missing, approve or ask for
 * changes with a note, and small fixes to the main numbers.
 */
export function SheetReviewPanel({ campaignId, character, onFixed, onReviewed }: {
  campaignId: string;
  character: Character;
  /** Called after a fix saved, so the sheet can be read again. */
  onFixed: () => void;
  onReviewed?: () => void;
}) {
  const [review, setReview] = useState<CampaignReview | null | undefined>(undefined);
  const [unavailable, setUnavailable] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  const [scores, setScores] = useState<Record<string, number> | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  async function loadReview() {
    const map = await loadCampaignReviews(campaignId);
    if (!map) { setUnavailable(true); setReview(null); return; }
    const r = map.get(character.id) ?? null;
    setReview(r);
    setNote(r?.note ?? "");
  }

  useEffect(() => { loadReview(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [campaignId, character.id]);

  // Fresh form values whenever the sheet changes or the form opens.
  useEffect(() => {
    if (!fixOpen) return;
    let live = true;
    db.from("ability_scores").select(ABILITY_KEYS.join(",")).eq("character_id", character.id).maybeSingle()
      .then(({ data }: { data: Record<string, number> | null }) => {
        if (!live) return;
        const s = data ?? Object.fromEntries(ABILITY_KEYS.map((k) => [k, 10]));
        setScores(s);
        const f: Record<string, string> = {};
        for (const { k } of TEXT_FIELDS) f[k] = String((character as any)[k] ?? "");
        for (const { k } of NUM_FIELDS) f[k] = String((character as any)[k] ?? "");
        for (const k of ABILITY_KEYS) f[k] = String(s[k] ?? 10);
        setForm(f);
      });
    return () => { live = false; };
  }, [fixOpen, character]);

  async function decide(status: ReviewStatus) {
    if (status === "changes" && !note.trim()) { setMsg("Write what needs changing, so the player knows."); return; }
    setBusy(status); setMsg(null);
    const err = await reviewSheet(campaignId, character.id, status, note.trim());
    setBusy(null);
    if (err) { setMsg(err); return; }
    setMsg(status === "approved" ? "Sheet approved. The player can see it." : "Sent. The player sees your note on their sheet.");
    await loadReview();
    onReviewed?.();
  }

  async function saveFixes() {
    const before: Record<string, string | number | null | undefined> = { ...(scores ?? {}) };
    for (const { k } of TEXT_FIELDS) before[k] = (character as any)[k];
    for (const { k } of NUM_FIELDS) before[k] = (character as any)[k];
    const patch = buildFixPatch(before, form);
    if (Object.keys(patch).length === 0) { setMsg("Nothing changed."); return; }
    setBusy("fix"); setMsg(null);
    const err = await fixSheet(campaignId, character.id, patch);
    setBusy(null);
    if (err) { setMsg(err); return; }
    setMsg(`Saved ${Object.keys(patch).length} ${Object.keys(patch).length === 1 ? "fix" : "fixes"}. The player is told you made changes.`);
    setFixOpen(false);
    await loadReview();
    onFixed();
    onReviewed?.();
  }

  const badge = reviewBadge(review);
  const input = "w-full rounded-lg px-2 py-1 text-sm bg-[rgba(8,6,4,0.6)] border border-[rgba(255,106,0,0.25)] text-[var(--color-ink)]";

  return (
    <section className="j-check mb-4 text-sm" aria-label="Review this sheet">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <span aria-hidden><ShieldIcon aria-hidden="true" className="j-ico" /></span>
        <span className="font-semibold flex-1">Review this sheet</span>
        {review !== undefined && !unavailable && (
          <span className="text-xs px-2 py-0.5 rounded-full" style={{ border: `1px solid ${toneColor(badge.tone)}`, color: toneColor(badge.tone) }}>
            <GlyphLabel text={badge.label} />
          </span>
        )}
      </div>

      <SheetChecklist character={character} audience="dm" refreshKey={String(review?.reviewed_at ?? "")} />

      {unavailable ? (
        <p className="text-xs italic text-[var(--color-muted)]">Approving and fixing sheets will work once the sheet review update is switched on.</p>
      ) : (
        <>
          <label className="block text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1" htmlFor="dm-review-note">
            Note to the player
          </label>
          <textarea
            id="dm-review-note"
            value={note}
            maxLength={1000}
            rows={2}
            onChange={(e) => setNote(e.target.value)}
            placeholder="For example: pick one more skill, and your AC should be 16 with the shield."
            className={input}
            style={{ resize: "vertical" }}
          />
          <div className="flex gap-2 flex-wrap mt-2">
            <button className="j-btn !py-1 !px-3 text-xs" disabled={!!busy} onClick={() => decide("approved")}>
              {busy === "approved" ? "Saving…" : <><CircleCheckIcon aria-hidden="true" className="j-ico" /> Approve sheet</>}
            </button>
            <button className="j-btn j-btn-ghost !py-1 !px-3 text-xs" disabled={!!busy} onClick={() => decide("changes")}>
              {busy === "changes" ? "Saving…" : <><PencilIcon aria-hidden="true" className="j-ico" /> Ask for changes</>}
            </button>
            <button className="j-btn j-btn-ghost !py-1 !px-3 text-xs" aria-expanded={fixOpen} onClick={() => setFixOpen(!fixOpen)}>
              <WrenchIcon aria-hidden="true" className="j-ico" /> {fixOpen ? "Close fixes" : "Fix it myself"}
            </button>
          </div>

          {fixOpen && (
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {TEXT_FIELDS.map(({ k, label }) => (
                  <label key={k} className="text-xs">
                    <span className="text-[var(--color-muted)]"><GlyphLabel text={label} /></span>
                    <input className={input} value={form[k] ?? ""} maxLength={200} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-3 md:grid-cols-9 gap-2">
                {NUM_FIELDS.map(({ k, label }) => (
                  <label key={k} className="text-xs">
                    <span className="text-[var(--color-muted)]"><GlyphLabel text={label} /></span>
                    <input className={input} inputMode="numeric" value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                  </label>
                ))}
                {ABILITY_KEYS.map((k) => (
                  <label key={k} className="text-xs">
                    <span className="text-[var(--color-muted)]">{ABILITY_NAMES[k].slice(0, 3).toUpperCase()}</span>
                    <input className={input} inputMode="numeric" value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
                  </label>
                ))}
              </div>
              <button className="j-btn !py-1 !px-3 text-xs" disabled={!!busy || !scores} onClick={saveFixes}>
                {busy === "fix" ? "Saving…" : <><SaveIcon aria-hidden="true" className="j-ico" /> Save fixes</>}
              </button>
            </div>
          )}
        </>
      )}
      {msg && <p className="text-xs mt-2" role="status">{msg}</p>}
      {review && review.fix_count > 0 && (
        <p className="text-[11px] text-[var(--color-muted)] mt-1">You've made {review.fix_count} {review.fix_count === 1 ? "fix" : "fixes"} to this sheet.</p>
      )}
    </section>
  );
}
