import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { bondStrength } from "@/lib/playerStory";
import { isMissingTable } from "./WhisperThread";
import { Glyph } from "@/components/ui/Glyph";
import { PlusIcon } from "lucide-react";

const db = supabase as any;

type Faction = {
  id: string;
  name: string;
  description: string;
  leader: string;
  standing: number;
  emblem: string;
  visible_to_players: boolean;
};

const STANDING_WORD = (n: number) =>
  (
    ({
      "-3": "Enemies",
      "-2": "Hostile",
      "-1": "Wary",
      "0": "Neutral",
      "1": "Friendly",
      "2": "Allies",
      "3": "Sworn allies",
    }) as Record<string, string>
  )[String(n)] ?? bondStrength(n);
const EMBLEMS = ["⚑", "🛡️", "🗡️", "👑", "🐉", "🌙", "🔥", "🌲", "⚓", "💀", "⚖️", "🕯️"];

/**
 * Faction tracker. The DM adds factions, moves the party's standing with each one and keeps
 * secret notes; players see only the factions the DM marks visible, never the notes.
 */
export function FactionTracker({ campaignId, isDm }: { campaignId: string; isDm: boolean }) {
  const [factions, setFactions] = useState<Faction[]>([]);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [emblem, setEmblem] = useState(EMBLEMS[0]);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("campaign_factions")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("sort_order")
      .order("name");
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      else setError("Couldn't open the factions.");
      return;
    }
    setFactions(data ?? []);
    if (isDm) {
      const s = await db
        .from("campaign_faction_secrets")
        .select("faction_id,notes")
        .eq("campaign_id", campaignId);
      setSecrets(
        Object.fromEntries(
          (s.data ?? []).map((r: { faction_id: string; notes: string }) => [r.faction_id, r.notes]),
        ),
      );
    }
  }, [campaignId, isDm]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const ch = supabase
      .channel(`factions-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_factions",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [campaignId, load]);

  if (missing)
    return (
      <div className="j-card text-sm italic text-[var(--color-muted)]">
        Factions appear once the app's database update is applied.
      </div>
    );

  async function run(p: PromiseLike<{ error: any }>) {
    setError(null);
    const { error: err } = await p;
    if (err) setError("That didn't save. Try again.");
    await load();
  }
  function patch(f: Faction, change: Partial<Faction>) {
    setFactions((list) => list.map((x) => (x.id === f.id ? { ...x, ...change } : x)));
    void run(db.from("campaign_factions").update(change).eq("id", f.id));
  }
  function saveSecret(f: Faction, notes: string) {
    void run(
      db
        .from("campaign_faction_secrets")
        .upsert(
          { faction_id: f.id, campaign_id: campaignId, notes: notes.slice(0, 4000) },
          { onConflict: "faction_id" },
        ),
    );
  }

  return (
    <section className="space-y-3" aria-label="Factions">
      <h3 className="j-h text-xl">⚑ Factions</h3>
      <p className="text-xs text-[var(--color-muted)]">
        {isDm
          ? "Track the groups in your world and how they feel about the party. Players only see factions you make visible."
          : "The groups your party knows about and where you stand with them."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
      {factions.length === 0 && (
        <div className="j-card py-6 text-center text-sm italic text-[var(--color-muted)]">
          {isDm ? "No factions yet." : "Your DM hasn't shared any factions yet."}
        </div>
      )}
      {factions.map((f) => (
        <article key={f.id} className="j-card space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-2xl" aria-hidden>
              <Glyph g={f.emblem} />
            </span>
            <div className="flex-1">
              <h4 className="j-h">
                {f.name}
                {isDm && !f.visible_to_players && " "}
                {isDm && !f.visible_to_players && (
                  <span className="ml-2 text-[10px] uppercase text-[var(--color-muted)]">
                    hidden
                  </span>
                )}
              </h4>
              {f.leader && (
                <div className="text-xs text-[var(--color-muted)]">Led by {f.leader}</div>
              )}
            </div>
            <span className={`j-cond-pill ${f.standing < 0 ? "!border-[var(--color-blood)]" : ""}`}>
              {STANDING_WORD(f.standing)}
            </span>
          </div>
          <div className="flex items-center gap-1" aria-label={`Standing ${f.standing}`}>
            {[-3, -2, -1, 0, 1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                disabled={!isDm}
                aria-label={`Set standing to ${STANDING_WORD(n)}`}
                aria-pressed={f.standing === n}
                className={`flex-1 h-3 rounded ${n === 0 ? "bg-[rgba(255,255,255,0.2)]" : n < 0 ? "bg-[var(--color-blood)]" : "bg-[#4caf6e]"} ${f.standing === n ? "ring-2 ring-[var(--color-ember)]" : "opacity-40"} ${isDm ? "min-h-[44px] !h-auto" : ""}`}
                onClick={() => patch(f, { standing: n })}
              />
            ))}
          </div>
          {f.description && openId !== f.id && (
            <p className="text-sm whitespace-pre-wrap">{f.description}</p>
          )}
          {isDm &&
            (openId === f.id ? (
              <FactionEditor
                faction={f}
                secret={secrets[f.id] ?? ""}
                onClose={() => setOpenId(null)}
                onSave={(change, secret) => {
                  patch(f, change);
                  if (secret !== (secrets[f.id] ?? "")) saveSecret(f, secret);
                  setOpenId(null);
                }}
                onDelete={() => {
                  if (window.confirm(`Delete ${f.name}?`))
                    void run(db.from("campaign_factions").delete().eq("id", f.id));
                }}
              />
            ) : (
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  className="j-btn-ghost min-h-[44px] px-3 text-sm"
                  onClick={() => setOpenId(f.id)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="j-btn-ghost min-h-[44px] px-3 text-sm"
                  onClick={() => patch(f, { visible_to_players: !f.visible_to_players })}
                >
                  {f.visible_to_players ? "Hide from players" : "Show to players"}
                </button>
                {secrets[f.id] && (
                  <span className="text-xs italic text-[var(--color-muted)] self-center">
                    Has secret notes
                  </span>
                )}
              </div>
            ))}
        </article>
      ))}
      {isDm && (
        <form
          className="j-card flex gap-2 flex-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void run(
              db.from("campaign_factions").insert({
                campaign_id: campaignId,
                name: name.trim().slice(0, 80),
                emblem,
                sort_order: factions.length,
              }),
            );
            setName("");
          }}
        >
          <select
            className="j-input min-h-[44px]"
            value={emblem}
            onChange={(e) => setEmblem(e.target.value)}
            aria-label="Emblem"
          >
            {EMBLEMS.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
          <input aria-label="New faction name"
            className="j-input flex-1 min-h-[44px] min-w-[10rem]"
            placeholder="New faction name"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="j-btn min-h-[44px]" disabled={!name.trim()}>
            <PlusIcon aria-hidden="true" className="j-ico" /> Add
          </button>
        </form>
      )}
    </section>
  );
}

function FactionEditor({
  faction,
  secret,
  onSave,
  onClose,
  onDelete,
}: {
  faction: Faction;
  secret: string;
  onSave: (change: Partial<Faction>, secret: string) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(faction.name);
  const [leader, setLeader] = useState(faction.leader);
  const [description, setDescription] = useState(faction.description);
  const [notes, setNotes] = useState(secret);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim())
          onSave(
            {
              name: name.trim().slice(0, 80),
              leader: leader.trim().slice(0, 80),
              description: description.slice(0, 2000),
            },
            notes,
          );
      }}
    >
      <input
        className="j-input w-full min-h-[44px]"
        aria-label="Name"
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input aria-label="Leader"
        className="j-input w-full min-h-[44px]"
        placeholder="Leader"
        maxLength={80}
        value={leader}
        onChange={(e) => setLeader(e.target.value)}
      />
      <textarea aria-label="What players know about them"
        className="j-input w-full"
        rows={3}
        placeholder="What players know about them"
        maxLength={2000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <textarea aria-label="Secret notes (only you see these)"
        className="j-input w-full"
        rows={3}
        placeholder="Secret notes (only you see these)"
        maxLength={4000}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="flex gap-2 justify-end flex-wrap">
        <button
          type="button"
          className="j-btn-ghost min-h-[44px] px-3 text-[var(--color-blood)]"
          onClick={onDelete}
        >
          Delete
        </button>
        <button type="button" className="j-btn-ghost min-h-[44px] px-3" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="j-btn min-h-[44px]" disabled={!name.trim()}>
          Save
        </button>
      </div>
    </form>
  );
}
