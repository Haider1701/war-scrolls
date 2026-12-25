import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import {
  BOND_KINDS,
  GOAL_KINDS,
  bondKind,
  bondStrength,
  stepProgress,
  type GoalKind,
} from "@/lib/playerStory";
import { isMissingTable } from "@/components/campaign/WhisperThread";
import { useParty } from "@/components/campaign/RecapVotes";
import { LinkIcon, PlusIcon, SquareCheckIcon, SquareIcon, StarIcon, TargetIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Goal = {
  id: string;
  text: string;
  kind: GoalKind;
  progress: number;
  done: boolean;
  share_with_dm: boolean;
};
type Bond = {
  id: string;
  character_id: string;
  campaign_id: string;
  target_character_id: string | null;
  target_name: string;
  kind: string;
  strength: number;
  note: string;
  show_party: boolean;
};

/**
 * "My Story": the character's goals (with progress) and bonds with party members and NPCs.
 * Goals stay private unless shared with the DM; bonds stay private unless shown to the party.
 */
export function MyStoryTab({
  characterId,
  characterName,
  campaignIds,
  readOnly,
}: {
  characterId: string;
  characterName: string;
  campaignIds: string[];
  readOnly: boolean;
}) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [bonds, setBonds] = useState<Bond[]>([]);
  const [aboutMe, setAboutMe] = useState<Bond[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gText, setGText] = useState("");
  const [gKind, setGKind] = useState<GoalKind>("short");
  const campaignId = campaignIds[0] ?? null;
  const { party } = useParty(campaignId);
  const [bTarget, setBTarget] = useState("");
  const [bName, setBName] = useState("");
  const [bKind, setBKind] = useState("friend");
  const [bStrength, setBStrength] = useState(1);
  const [bNote, setBNote] = useState("");
  const [bShow, setBShow] = useState(false);

  const load = useCallback(async () => {
    const [g, b] = await Promise.all([
      db
        .from("character_goals")
        .select("*")
        .eq("character_id", characterId)
        .order("sort_order")
        .order("created_at"),
      db.from("character_bonds").select("*").eq("character_id", characterId).order("created_at"),
    ]);
    if (g.error || b.error) {
      if (isMissingTable(g.error) || isMissingTable(b.error)) setMissing(true);
      return;
    }
    setGoals(g.data ?? []);
    setBonds(b.data ?? []);
    if (campaignId) {
      const o = await db
        .from("character_bonds")
        .select("*")
        .eq("campaign_id", campaignId)
        .eq("target_character_id", characterId)
        .eq("show_party", true);
      setAboutMe((o.data ?? []).filter((x: Bond) => x.character_id !== characterId));
    }
  }, [characterId, campaignId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(p: PromiseLike<{ error: any }>, fail = "That didn't save. Try again.") {
    setError(null);
    const { error: err } = await p;
    if (err) setError(fail);
    await load();
  }

  if (missing)
    return (
      <div className="j-card text-sm italic text-[var(--color-muted)]">
        Goals and bonds appear once the app's database update is applied.
      </div>
    );

  const others = party.filter((m) => m.character_id !== characterId);
  const nameFor = (id: string | null) => party.find((m) => m.character_id === id)?.character_name;

  function addGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!gText.trim()) return;
    void run(
      db
        .from("character_goals")
        .insert({
          character_id: characterId,
          text: gText.trim().slice(0, 300),
          kind: gKind,
          share_with_dm: gKind !== "secret",
          sort_order: goals.length,
        }),
    );
    setGText("");
  }

  function addBond(e: React.FormEvent) {
    e.preventDefault();
    if (!campaignId) return;
    const target = others.find((m) => m.character_id === bTarget);
    const name = target ? target.character_name : bName.trim();
    if (!name) return;
    void run(
      db.from("character_bonds").insert({
        character_id: characterId,
        campaign_id: campaignId,
        target_character_id: target?.character_id ?? null,
        target_name: name.slice(0, 80),
        kind: bKind,
        strength: bStrength,
        note: bNote.trim().slice(0, 500),
        show_party: bShow,
      }),
      target ? "That didn't save. You may already have a bond with this character." : undefined,
    );
    setBTarget("");
    setBName("");
    setBNote("");
    setBStrength(1);
    setBShow(false);
  }

  return (
    <div className="j-fade space-y-4 max-w-2xl mx-auto">
      <div>
        <h2 className="j-h text-2xl"><StarIcon aria-hidden="true" className="j-ico" /> {characterName}'s Story</h2>
        <p className="text-xs text-[var(--color-muted)]">
          Goals you're chasing and the people who matter to you.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}

      <section className="j-card space-y-3" aria-label="Goals">
        <h3 className="j-h text-xl"><TargetIcon aria-hidden="true" className="j-ico" /> Goals</h3>
        {goals.length === 0 && (
          <p className="text-sm italic text-[var(--color-muted)]">
            No goals yet. What does your character want?
          </p>
        )}
        {GOAL_KINDS.map((k) => {
          const list = goals.filter((g) => g.kind === k.id);
          if (!list.length) return null;
          return (
            <div key={k.id} className="space-y-2">
              <h4 className="text-xs uppercase tracking-widest text-[var(--color-muted)]">
                <GlyphLabel text={k.label} />
              </h4>
              {list.map((g) => (
                <div
                  key={g.id}
                  className="rounded border border-[rgba(255,106,0,0.2)] p-2 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      className="j-tap text-lg"
                      disabled={readOnly}
                      aria-label={g.done ? `Mark ${g.text} not done` : `Mark ${g.text} done`}
                      onClick={() =>
                        void run(
                          db
                            .from("character_goals")
                            .update({ done: !g.done, progress: g.done ? g.progress : 100 })
                            .eq("id", g.id),
                        )
                      }
                    >
                      {g.done ? <SquareCheckIcon aria-hidden="true" className="j-ico" /> : <SquareIcon aria-hidden="true" className="j-ico" />}
                    </button>
                    <span className={`flex-1 text-sm ${g.done ? "line-through opacity-60" : ""}`}>
                      {g.text}
                    </span>
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-1 text-xs j-icon-btn"
                      disabled={readOnly}
                      aria-label={`Delete goal ${g.text}`}
                      onClick={() => void run(db.from("character_goals").delete().eq("id", g.id))}
                    >
                      <XIcon aria-hidden="true" className="j-ico" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-0 !px-3"
                      disabled={readOnly || g.progress <= 0}
                      aria-label="Less progress"
                      onClick={() =>
                        void run(
                          db
                            .from("character_goals")
                            .update({ progress: stepProgress(g.progress, -25), done: false })
                            .eq("id", g.id),
                        )
                      }
                    >
                      −
                    </button>
                    <div
                      className="flex-1 h-2 bg-black/60 rounded overflow-hidden"
                      role="progressbar"
                      aria-valuenow={g.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Progress"
                    >
                      <div
                        className="h-full bg-[var(--color-ember)]"
                        style={{ width: `${g.progress}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-0 !px-3"
                      disabled={readOnly || g.progress >= 100}
                      aria-label="More progress"
                      onClick={() => {
                        const p = stepProgress(g.progress, 25);
                        void run(
                          db
                            .from("character_goals")
                            .update({ progress: p, done: p >= 100 })
                            .eq("id", g.id),
                        );
                      }}
                    >
                      <PlusIcon aria-hidden="true" className="j-ico" />
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[var(--color-muted)] min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={g.share_with_dm}
                      disabled={readOnly}
                      onChange={() =>
                        void run(
                          db
                            .from("character_goals")
                            .update({ share_with_dm: !g.share_with_dm })
                            .eq("id", g.id),
                        )
                      }
                    />
                    DM can see this (only if your sheet is shared with them)
                  </label>
                </div>
              ))}
            </div>
          );
        })}
        {!readOnly && (
          <form className="flex flex-wrap gap-2" onSubmit={addGoal}>
            <input aria-label="New goal"
              className="j-input flex-1 min-w-[12rem] j-tap"
              placeholder="New goal"
              maxLength={300}
              value={gText}
              onChange={(e) => setGText(e.target.value)}
            />
            <select
              className="j-input j-tap"
              value={gKind}
              onChange={(e) => setGKind(e.target.value as GoalKind)}
              aria-label="Goal type"
            >
              {GOAL_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {stripEmoji(k.label)}
                </option>
              ))}
            </select>
            <button type="submit" className="j-tap j-btn" disabled={!gText.trim()}>
              <PlusIcon aria-hidden="true" className="j-ico" /> Add
            </button>
          </form>
        )}
      </section>

      <section className="j-card space-y-3" aria-label="Bonds">
        <h3 className="j-h text-xl"><LinkIcon aria-hidden="true" className="j-ico" /> Bonds</h3>
        {!campaignId ? (
          <p className="text-sm italic text-[var(--color-muted)]">
            Join a campaign to add bonds with your party.
          </p>
        ) : (
          <>
            {bonds.length === 0 && (
              <p className="text-sm italic text-[var(--color-muted)]">
                No bonds yet. Who does your character trust, love or resent?
              </p>
            )}
            {bonds.map((b) => {
              const k = bondKind(b.kind);
              return (
                <div
                  key={b.id}
                  className="rounded border border-[rgba(255,106,0,0.2)] p-2 space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg"><Glyph g={k.icon} /></span>
                    <span className="flex-1">
                      <b>{nameFor(b.target_character_id) ?? b.target_name}</b>{" "}
                      <span className="text-xs text-[var(--color-muted)]">
                        · <GlyphLabel text={k.label} /> · {bondStrength(b.strength)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-1 text-xs j-icon-btn"
                      disabled={readOnly}
                      aria-label={`Delete bond with ${b.target_name}`}
                      onClick={() => void run(db.from("character_bonds").delete().eq("id", b.id))}
                    >
                      <XIcon aria-hidden="true" className="j-ico" />
                    </button>
                  </div>
                  {b.note && (
                    <p className="text-xs whitespace-pre-wrap text-[var(--color-muted)]">
                      {b.note}
                    </p>
                  )}
                  <div className="flex items-center gap-2 text-xs flex-wrap">
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-0 !px-3"
                      disabled={readOnly || b.strength <= -3}
                      aria-label="Colder"
                      onClick={() =>
                        void run(
                          db
                            .from("character_bonds")
                            .update({ strength: b.strength - 1 })
                            .eq("id", b.id),
                        )
                      }
                    >
                      −
                    </button>
                    <span>{b.strength > 0 ? `+${b.strength}` : b.strength}</span>
                    <button
                      type="button"
                      className="j-tap j-btn-ghost !py-0 !px-3"
                      disabled={readOnly || b.strength >= 3}
                      aria-label="Warmer"
                      onClick={() =>
                        void run(
                          db
                            .from("character_bonds")
                            .update({ strength: b.strength + 1 })
                            .eq("id", b.id),
                        )
                      }
                    >
                      <PlusIcon aria-hidden="true" className="j-ico" />
                    </button>
                    <label className="flex items-center gap-1 min-h-[44px] ml-2">
                      <input
                        type="checkbox"
                        checked={b.show_party}
                        disabled={readOnly}
                        onChange={() =>
                          void run(
                            db
                              .from("character_bonds")
                              .update({ show_party: !b.show_party })
                              .eq("id", b.id),
                          )
                        }
                      />{" "}
                      Party can see
                    </label>
                  </div>
                </div>
              );
            })}
            {!readOnly && (
              <form
                className="space-y-2 border-t border-[rgba(255,106,0,0.2)] pt-3"
                onSubmit={addBond}
              >
                <div className="grid grid-cols-2 gap-2">
                  <select
                    className="j-input j-tap"
                    value={bTarget}
                    onChange={(e) => setBTarget(e.target.value)}
                    aria-label="Who"
                  >
                    <option value="">Someone else (type a name)</option>
                    {others.map((m) => (
                      <option key={m.character_id} value={m.character_id}>
                        {m.character_name} ({m.player_name})
                      </option>
                    ))}
                  </select>
                  {!bTarget && (
                    <input aria-label="NPC or person's name"
                      className="j-input j-tap"
                      placeholder="NPC or person's name"
                      maxLength={80}
                      value={bName}
                      onChange={(e) => setBName(e.target.value)}
                    />
                  )}
                  <select
                    className="j-input j-tap"
                    value={bKind}
                    onChange={(e) => setBKind(e.target.value)}
                    aria-label="Kind of bond"
                  >
                    {BOND_KINDS.map((k) => (
                      <option key={k.id} value={k.id}>
                        {stripEmoji(k.icon)} {stripEmoji(k.label)}
                      </option>
                    ))}
                  </select>
                  <select
                    className="j-input j-tap"
                    value={bStrength}
                    onChange={(e) => setBStrength(Number(e.target.value))}
                    aria-label="How strong"
                  >
                    {[3, 2, 1, 0, -1, -2, -3].map((n) => (
                      <option key={n} value={n}>
                        {bondStrength(n)}
                      </option>
                    ))}
                  </select>
                </div>
                <input aria-label="Why? (optional)"
                  className="j-input w-full j-tap"
                  placeholder="Why? (optional)"
                  maxLength={500}
                  value={bNote}
                  onChange={(e) => setBNote(e.target.value)}
                />
                <label className="flex items-center gap-2 text-xs min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={bShow}
                    onChange={(e) => setBShow(e.target.checked)}
                  />{" "}
                  Let the party and DM see this bond
                </label>
                <button type="submit" className="j-tap j-btn" disabled={!bTarget && !bName.trim()}>
                  <PlusIcon aria-hidden="true" className="j-ico" /> Add bond
                </button>
              </form>
            )}
            {aboutMe.length > 0 && (
              <div className="border-t border-[rgba(255,106,0,0.2)] pt-2 space-y-1">
                <h4 className="text-xs uppercase tracking-widest text-[var(--color-muted)]">
                  How others feel about you
                </h4>
                {aboutMe.map((b) => (
                  <p key={b.id} className="text-sm">
                    {bondKind(b.kind).icon} <b>{nameFor(b.character_id) ?? "A party member"}</b>:{" "}
                    {bondKind(b.kind).label}, {bondStrength(b.strength).toLowerCase()}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
