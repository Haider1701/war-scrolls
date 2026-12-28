import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { ACHIEVEMENT_PRESETS } from "@/lib/sharedProgress";
import { distinctNames } from "@/lib/names";
import { useParty } from "./RecapVotes";
import { isMissingTable } from "./WhisperThread";
import { TrophyIcon, XIcon } from "lucide-react";
import { Glyph } from "@/components/ui/Glyph";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Badge = {
  id: string;
  character_id: string | null;
  title: string;
  icon: string;
  description: string;
  created_at: string;
};

/** Badges the DM gives to one character or to the whole party. */
export function Achievements({ campaignId, isDm }: { campaignId: string; isDm: boolean }) {
  const { party } = useParty(campaignId);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ character_id: "", icon: "🏆", title: "", description: "" });

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("campaign_achievements")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false });
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    setBadges(data ?? []);
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`badges-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_achievements",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      db.removeChannel(ch);
    };
  }, [campaignId, load]);

  if (missing)
    return (
      <p className="j-card text-sm italic text-[var(--color-muted)]">
        Achievements appear once the database update is applied.
      </p>
    );

  async function give(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setError(null);
    const { error: err } = await db.from("campaign_achievements").insert({
      campaign_id: campaignId,
      character_id: form.character_id || null,
      icon: [...form.icon.trim()].slice(0, 2).join("") || "🏆",
      title: form.title.trim().slice(0, 80),
      description: form.description.trim().slice(0, 300),
    });
    if (err) {
      setError("That badge didn't save. Try again.");
      return;
    }
    setForm({ ...form, title: "", description: "" });
    await load();
  }

  async function remove(b: Badge) {
    if (!window.confirm(`Remove "${b.title}"?`)) return;
    await db.from("campaign_achievements").delete().eq("id", b.id);
    await load();
  }

  const labels = distinctNames(party.map((m) => ({ key: m.character_id, name: m.character_name, player: m.player_name })));
  const nameOf = (id: string | null) => (id ? (labels[id] ?? "A former member") : "Whole party");
  const groups = [
    { id: null as string | null, name: "Whole party" },
    ...party.map((m) => ({ id: m.character_id, name: labels[m.character_id] ?? m.character_name })),
  ]
    .map((g) => ({ ...g, list: badges.filter((b) => b.character_id === g.id) }))
    .filter((g) => g.list.length > 0);

  return (
    <div className="space-y-4">
      {isDm && (
        <form className="j-card space-y-2" onSubmit={give} aria-label="Give a badge">
          <h3 className="j-h text-xl"><TrophyIcon aria-hidden="true" className="j-ico" /> Give a badge</h3>
          <select
            className="j-input w-full min-h-[44px]"
            value=""
            aria-label="Pick a ready-made badge"
            onChange={(e) => {
              const p = ACHIEVEMENT_PRESETS[Number(e.target.value)];
              if (p) setForm({ ...form, ...p });
            }}
          >
            <option value="">Pick a ready-made badge…</option>
            {ACHIEVEMENT_PRESETS.map((p, i) => (
              <option key={p.title} value={i}>
                {stripEmoji(p.icon)} {p.title}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              className="j-input w-16 min-h-[44px] text-center"
              maxLength={4}
              value={form.icon}
              onChange={(e) => setForm({ ...form, icon: e.target.value })}
              aria-label="Icon"
            />
            <input aria-label="Badge name"
              className="j-input flex-1 min-h-[44px]"
              maxLength={80}
              placeholder="Badge name"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <input aria-label="What it was for"
            className="j-input w-full min-h-[44px]"
            maxLength={300}
            placeholder="What it was for"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <select
            className="j-input w-full min-h-[44px]"
            value={form.character_id}
            onChange={(e) => setForm({ ...form, character_id: e.target.value })}
            aria-label="Who gets it"
          >
            <option value="">The whole party</option>
            {party.map((m) => (
              <option key={m.character_id} value={m.character_id}>
                {labels[m.character_id] ?? m.character_name}
              </option>
            ))}
          </select>
          {error && (
            <p role="alert" className="text-sm text-[var(--color-blood)]">
              {error}
            </p>
          )}
          <button type="submit" className="j-btn min-h-[44px]" disabled={!form.title.trim()}>
            Give badge
          </button>
        </form>
      )}
      {groups.length === 0 && (
        <p className="j-card text-sm italic text-[var(--color-muted)]">
          No badges yet. {isDm ? "Give the first one above." : "Your DM gives these out."}
        </p>
      )}
      {groups.map((g) => (
        <section key={g.id ?? "party"} className="j-card space-y-2" aria-label={`${g.name} badges`}>
          <h3 className="j-h text-lg">{nameOf(g.id)}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {g.list.map((b) => (
              <div
                key={b.id}
                className="flex items-start gap-2 rounded border border-[var(--color-ember)]/30 p-2"
              >
                <span className="text-2xl" aria-hidden="true">
                  <Glyph g={b.icon} />
                </span>
                <div className="flex-1">
                  <div className="font-semibold">{b.title}</div>
                  {b.description && (
                    <div className="text-xs text-[var(--color-muted)]">{b.description}</div>
                  )}
                </div>
                {isDm && (
                  <button
                    type="button"
                    className="j-btn-ghost !py-1 text-xs min-h-[36px] px-2 j-icon-btn"
                    aria-label={`Remove ${b.title}`}
                    onClick={() => void remove(b)}
                  >
                    <XIcon aria-hidden="true" className="j-ico" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
