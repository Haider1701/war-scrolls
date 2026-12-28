import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import {
  findTarget,
  modifierFor,
  ROLL_TARGETS,
  scoreAnswers,
  targetKey,
  targetLabel,
  type RollAnswer,
} from "@/lib/tableExtras";
import { useParty } from "./RecapVotes";
import { isMissingTable } from "./WhisperThread";
import { CircleCheckIcon, CircleXIcon, DicesIcon } from "lucide-react";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type OpenRequest = {
  id: string;
  kind: string;
  name: string;
  dc: number | null;
  mode: string;
  secret: boolean;
  created_at: string;
};

const MODES: Record<string, string> = { normal: "Normal", adv: "Advantage", dis: "Disadvantage" };

/** DM: ask the whole party to roll, and watch the answers come in. */
export function DmRollRequestCard({ campaignId }: { campaignId: string }) {
  const { party } = useParty(campaignId);
  const [open, setOpen] = useState<OpenRequest | null>(null);
  const [answers, setAnswers] = useState<RollAnswer[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    target: "skill:Perception",
    dc: "",
    show_dc: false,
    mode: "normal",
    secret: false,
  });

  const load = useCallback(async () => {
    const { data, error: err } = await db.rpc("open_roll_request", { _campaign_id: campaignId });
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      return;
    }
    const req: OpenRequest | null = data?.[0] ?? null;
    setOpen(req);
    if (req) {
      const a = await db.from("campaign_roll_answers").select("*").eq("request_id", req.id);
      setAnswers(a.data ?? []);
    } else setAnswers([]);
  }, [campaignId]);

  useEffect(() => {
    void load();
    const ch = db
      .channel(`roll-answers-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_roll_answers",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      db.removeChannel(ch);
    };
  }, [campaignId, load]);

  if (missing) return null;

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const [kind, ...rest] = form.target.split(":");
    const name = rest.join(":");
    const dc = form.dc.trim() ? Math.max(1, Math.min(40, Math.floor(Number(form.dc)) || 10)) : null;
    setError(null);
    const { error: err } = await db.from("campaign_roll_requests").insert({
      campaign_id: campaignId,
      kind,
      name,
      dc,
      show_dc: dc != null && form.show_dc,
      mode: form.mode,
      secret: form.secret,
    });
    if (err) {
      setError("That request didn't go out. Try again.");
      return;
    }
    await load();
  }

  async function close() {
    if (!open) return;
    await db.from("campaign_roll_requests").update({ open: false }).eq("id", open.id);
    await load();
  }

  const scored = scoreAnswers(answers, open?.dc ?? null);
  const waiting = party.filter((m) => !answers.some((a) => a.character_id === m.character_id));
  const groups = [
    { kind: "skill", label: "Skills" },
    { kind: "save", label: "Saving throws" },
    { kind: "check", label: "Ability checks" },
  ];

  return (
    <section className="j-card space-y-3" aria-label="Group roll">
      <h3 className="j-h text-lg"><DicesIcon aria-hidden="true" className="j-ico" /> Ask the party to roll</h3>
      {open ? (
        <div className="space-y-2">
          <div className="text-sm">
            <b>{targetLabel(open.kind, open.name)}</b>
            {open.dc != null && <span> · DC {open.dc}</span>}
            {open.mode !== "normal" && <span> · {MODES[open.mode]}</span>}
            {open.secret && (
              <span className="j-cond-pill ml-1 text-[10px]">results only to you</span>
            )}
          </div>
          {scored.length === 0 && (
            <p className="text-sm italic text-[var(--color-muted)]">Waiting for the first roll…</p>
          )}
          {scored.map((a) => (
            <div key={a.character_id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{a.character_name}</span>
              <span className="font-mono text-[var(--color-muted)] text-xs">{a.breakdown}</span>
              <b
                className={
                  a.natural_roll === 20
                    ? "j-glow-text"
                    : a.natural_roll === 1
                      ? "text-[var(--color-blood)]"
                      : ""
                }
              >
                {a.total}
              </b>
              {a.pass !== null && (
                <span aria-label={a.pass ? "passed" : "failed"}>{a.pass ? <CircleCheckIcon aria-hidden="true" className="j-ico" /> : <CircleXIcon aria-hidden="true" className="j-ico" />}</span>
              )}
            </div>
          ))}
          {waiting.length > 0 && (
            <p className="text-xs text-[var(--color-muted)]">
              Still to roll: {waiting.map((m) => m.character_name).join(", ")}
            </p>
          )}
          <button
            type="button"
            className="j-btn-ghost min-h-[44px] px-3"
            onClick={() => void close()}
          >
            Close this roll
          </button>
        </div>
      ) : (
        <form className="space-y-2" onSubmit={ask}>
          <select
            className="j-input w-full min-h-[44px]"
            value={form.target}
            onChange={(e) => setForm({ ...form, target: e.target.value })}
            aria-label="What to roll"
          >
            {groups.map((g) => (
              <optgroup key={g.kind} label={g.label}>
                {ROLL_TARGETS.filter((t) => t.kind === g.kind).map((t) => (
                  <option key={targetKey(t)} value={targetKey(t)}>
                    {stripEmoji(t.emoji)} {g.kind === "skill" ? t.name : targetLabel(t.kind, t.name)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="j-input w-20 min-h-[44px]"
              type="number"
              min={1}
              max={40}
              placeholder="DC"
              value={form.dc}
              onChange={(e) => setForm({ ...form, dc: e.target.value })}
              aria-label="DC (optional)"
            />
            <select
              className="j-input min-h-[44px]"
              value={form.mode}
              onChange={(e) => setForm({ ...form, mode: e.target.value })}
              aria-label="Roll mode"
            >
              {Object.entries(MODES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.show_dc}
              disabled={!form.dc.trim()}
              onChange={(e) => setForm({ ...form, show_dc: e.target.checked })}
            />{" "}
            Players see the DC
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.secret}
              onChange={(e) => setForm({ ...form, secret: e.target.checked })}
            />{" "}
            Only I see the results
          </label>
          {error && (
            <p role="alert" className="text-sm text-[var(--color-blood)]">
              {error}
            </p>
          )}
          <button type="submit" className="j-btn min-h-[44px]">
            Ask everyone to roll
          </button>
        </form>
      )}
    </section>
  );
}

/** Player: when the DM asks for a roll, a one-tap banner shows in Table Mode. */
export function PlayerRollPrompt({
  campaignId,
  character,
  readOnly,
}: {
  campaignId: string | null;
  character: Character;
  readOnly: boolean;
}) {
  const [req, setReq] = useState<OpenRequest | null>(null);
  const [answered, setAnswered] = useState<Record<string, RollAnswer>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    if (!campaignId) return;
    const { data, error: err } = await db.rpc("open_roll_request", { _campaign_id: campaignId });
    if (err) return;
    const next: OpenRequest | null = data?.[0] ?? null;
    setReq(next);
    if (next) {
      const a = await db
        .from("campaign_roll_answers")
        .select("*")
        .eq("request_id", next.id)
        .eq("character_id", character.id)
        .maybeSingle();
      if (a.data) setAnswered((m) => ({ ...m, [next.id]: a.data }));
    }
  }, [campaignId, character.id]);

  // Players can't subscribe to the DM's request table, so look every few seconds while Table Mode is open.
  useEffect(() => {
    if (!campaignId || readOnly) return;
    void check();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, 8000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [campaignId, readOnly, check]);

  if (!req || readOnly) return null;
  const done = answered[req.id];

  async function roll() {
    if (!req || busy) return;
    setBusy(true);
    setError(null);
    const target = findTarget(req.kind, req.name);
    const kind = req.kind;
    const [a, s] = await Promise.all([
      db.from("ability_scores").select("*").eq("character_id", character.id).maybeSingle(),
      target && kind !== "check"
        ? db
            .from("skills")
            .select("name,kind,proficient")
            .eq("character_id", character.id)
            .eq("kind", kind)
            .eq("name", req.name)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const prof: Record<string, boolean> = s.data?.proficient
      ? { [`${kind}:${req.name}`]: true }
      : {};
    const mod = modifierFor(
      req.kind,
      req.name,
      a.data ?? null,
      prof,
      character.proficiency_bonus ?? 2,
    );
    const { data, error: err } = await db.rpc("answer_roll_request", {
      _request_id: req.id,
      _character_id: character.id,
      _modifier: mod,
    });
    setBusy(false);
    if (err) {
      setError(
        /already rolled/.test(err.message ?? "")
          ? "You already rolled for this one."
          : /closed/.test(err.message ?? "")
            ? "Your DM closed this roll."
            : "That roll didn't go through. Try again.",
      );
      void check();
      return;
    }
    setAnswered((m) => ({ ...m, [req.id]: data }));
  }

  return (
    <section
      className="j-card space-y-2 border-2 border-[var(--color-ember)]"
      aria-live="polite"
      aria-label="Roll request from your DM"
    >
      <div className="text-sm">
        <DicesIcon aria-hidden="true" className="j-ico" /> Your DM asks for a <b>{targetLabel(req.kind, req.name)}</b>
        {req.dc != null && <span> (DC {req.dc})</span>}
        {req.mode !== "normal" && <span> with {MODES[req.mode].toLowerCase()}</span>}.
      </div>
      {done ? (
        <p className="text-sm">
          You rolled <b className={done.natural_roll === 20 ? "j-glow-text" : ""}>{done.total}</b>{" "}
          <span className="font-mono text-xs text-[var(--color-muted)]">{done.breakdown}</span>
          {req.secret ? " · only your DM sees it" : ""}
        </p>
      ) : (
        <button
          type="button"
          className="j-btn w-full min-h-[48px]"
          disabled={busy}
          onClick={() => void roll()}
        >
          {busy ? "Rolling…" : `Roll ${req.name}`}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
    </section>
  );
}

/** The campaign a character plays in, if any (a character joins one campaign). */
export function useCharacterCampaign(characterId: string): string | null {
  const [campaignId, setCampaignId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    db.from("campaign_members")
      .select("campaign_id")
      .eq("character_id", characterId)
      .limit(1)
      .then(({ data }: any) => {
        if (alive) setCampaignId(data?.[0]?.campaign_id ?? null);
      });
    return () => {
      alive = false;
    };
  }, [characterId]);
  return campaignId;
}
