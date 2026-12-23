import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { generateNpc, npcToText, type QuickNpc } from "@/lib/dmToolkit";
import { toShareArgs, type ShareableRequest } from "@/lib/sharedRolls";
import { DicesIcon, DramaIcon, EyeIcon, EyeOffIcon, LibraryIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

/** Quick NPC: a full NPC in one tap, no AI needed. Save it as a hidden lore page. */
export function QuickNpcCard({ campaignId }: { campaignId: string }) {
  const [npc, setNpc] = useState<QuickNpc>(() => generateNpc());
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    const { error: err } = await db.from("lore_pages").insert({
      campaign_id: campaignId,
      title: npc.name,
      category: "npc",
      content: npcToText(npc),
      is_visible_to_players: false,
    });
    setBusy(false);
    if (err) {
      setError("Couldn't save the NPC. Try again.");
      return;
    }
    setSaved(`${npc.name} saved to Lore as a hidden NPC page.`);
  }

  return (
    <section className="j-card space-y-3" aria-label="Quick NPC">
      <div className="flex items-center justify-between gap-2">
        <h3 className="j-h text-lg"><DramaIcon aria-hidden="true" className="j-ico" /> Quick NPC</h3>
        <button
          type="button"
          className="j-btn min-h-[44px]"
          onClick={() => {
            setNpc(generateNpc());
            setSaved(null);
          }}
        >
          <DicesIcon aria-hidden="true" className="j-ico" /> New NPC
        </button>
      </div>
      <div className="space-y-1 text-sm">
        <div className="j-h text-xl">{npc.name}</div>
        <div className="text-[var(--color-muted)]">
          {npc.ancestry} {npc.job}
        </div>
        <div>
          <b>Looks:</b> {npc.look}
        </div>
        <div>
          <b>Manner:</b> {npc.manner}
        </div>
        <div>
          <b>Wants:</b> {npc.want}
        </div>
        <div>
          <b>Secret:</b> {npc.secret}
        </div>
      </div>
      <button
        type="button"
        className="j-btn-ghost min-h-[44px] px-3"
        disabled={busy}
        onClick={() => void save()}
      >
        <LibraryIcon aria-hidden="true" className="j-ico" /> Save to Lore (hidden)
      </button>
      {saved && (
        <p role="status" className="text-sm j-glow-text">
          {saved}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
    </section>
  );
}

type HiddenRoll = {
  id: string;
  label: string;
  total: number;
  breakdown: string;
  created_at: string;
  visibility: string;
};
const DICE = [4, 6, 8, 10, 12, 20, 100];

/**
 * Hidden rolls: the DM rolls behind the screen. The dice are rolled by the database,
 * players don't see the result, and the DM can reveal any of these rolls later.
 */
export function HiddenRollsCard({ campaignId, userId }: { campaignId: string; userId: string }) {
  const [rolls, setRolls] = useState<HiddenRoll[]>([]);
  const [label, setLabel] = useState("");
  const [formula, setFormula] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [revealMissing, setRevealMissing] = useState(false);

  const load = useCallback(async () => {
    const { data } = await db
      .from("campaign_rolls")
      .select("id,label,total,breakdown,created_at,visibility")
      .eq("campaign_id", campaignId)
      .eq("roller_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(40);
    setRolls(((data ?? []) as HiddenRoll[]).filter((r) => r.visibility === "dm").slice(0, 10));
  }, [campaignId, userId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function roll(req: { kind: "die"; sides: number } | { kind: "formula"; formula: string }) {
    setError(null);
    const name =
      label.trim() || (req.kind === "die" ? `Hidden d${req.sides}` : `Hidden ${req.formula}`);
    const shareable: ShareableRequest =
      req.kind === "die"
        ? { kind: "die", sides: req.sides, label: name }
        : { kind: "formula", formula: req.formula, label: name };
    const args = toShareArgs(shareable, "normal", "dm", campaignId, null);
    if (!args) {
      setError("Use a dice formula like 1d20+3 or 2d6.");
      return;
    }
    const { error: err } = await db.rpc("share_roll", args);
    if (err) {
      setError("That roll didn't go through. Try again.");
      return;
    }
    await load();
  }

  async function reveal(id: string) {
    setError(null);
    const { error: err } = await db.rpc("reveal_dm_roll", { _roll_id: id });
    if (err) {
      if (/reveal_dm_roll|function|schema cache/i.test(err.message ?? "")) setRevealMissing(true);
      else setError("Couldn't show that roll. Try again.");
      return;
    }
    await load();
  }

  return (
    <section className="j-card space-y-3" aria-label="Hidden rolls">
      <h3 className="j-h text-lg"><EyeOffIcon aria-hidden="true" className="j-ico" /> Hidden rolls</h3>
      <p className="text-xs text-[var(--color-muted)]">
        Roll behind the screen. Players can't see these until you tap Show.
      </p>
      <input aria-label="What is it for? (e.g. Goblin stealth)"
        className="j-input w-full min-h-[44px]"
        placeholder="What is it for? (e.g. Goblin stealth)"
        maxLength={80}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <div className="grid grid-cols-7 gap-1">
        {DICE.map((d) => (
          <button
            key={d}
            type="button"
            className="j-btn !px-0 min-h-[44px]"
            onClick={() => void roll({ kind: "die", sides: d })}
          >
            d{d}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (formula.trim()) void roll({ kind: "formula", formula: formula.trim() });
        }}
      >
        <input aria-label="Formula, e.g. 1d20+5"
          className="j-input flex-1 min-h-[44px]"
          placeholder="Formula, e.g. 1d20+5"
          maxLength={60}
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
        />
        <button type="submit" className="j-btn min-h-[44px]" disabled={!formula.trim()}>
          Roll
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
      {revealMissing && (
        <p className="text-xs italic text-[var(--color-muted)]">
          Showing a hidden roll needs the app's database update first.
        </p>
      )}
      {rolls.length > 0 && (
        <ul className="space-y-1">
          {rolls.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <b className="j-h text-xl w-12 text-center">{r.total}</b>
              <span className="flex-1">
                <span className="block"><GlyphLabel text={r.label} /></span>
                <span className="text-xs text-[var(--color-muted)]">{r.breakdown}</span>
              </span>
              <button
                type="button"
                className="j-btn-ghost min-h-[44px] px-3 text-xs"
                onClick={() => void reveal(r.id)}
              >
                <EyeIcon aria-hidden="true" className="j-ico" /> Show
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
