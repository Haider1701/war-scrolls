import { JoinWithCodeCard } from "@/components/codm/JoinWithCodeCard";
import { isGuest } from "@/lib/guest";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { type Character, MAX_NPCS, MAX_PLAYERS } from "@/lib/types";
import { Embers } from "./Embers";
import { SideSwitch } from "./SideSwitch";
import { useIsDm } from "@/lib/dmAccess";
import { useDmBadge } from "@/hooks/use-dm-badge";
import { DramaIcon, FlameIcon, FlameKindlingIcon, HouseIcon, KeyIcon, LandmarkIcon, PlusIcon, SwordsIcon, XIcon } from "lucide-react";

const db = supabase as any;

export function CharacterSelect({
  userId, characters, onPlay, onCreate, onDeleted, onSignOut,
}: {
  userId: string;
  characters: Character[];
  onPlay: (id: string) => void;
  onCreate: () => void;
  onDeleted: () => void;
  onSignOut: () => void;
}) {
  const [confirming, setConfirming] = useState<Character | null>(null);
  const [deleting, setDeleting] = useState(false);
  const isDm = useIsDm(userId);
  const [codeOpen, setCodeOpen] = useState(false);
  const dmBadge = useDmBadge(userId, isDm);

  const players = characters.filter((c) => c.character_type === "player");
  const activePlayers = players.filter((c) => (c.fate ?? "active") === "active");
  const hallOfFame = players.filter((c) => c.fate === "retired" || c.fate === "fallen");
  const npcs = characters.filter((c) => c.character_type === "npc");
  const playersAtLimit = players.length >= MAX_PLAYERS;
  const npcsAtLimit = npcs.length >= MAX_NPCS;
  const allAtLimit = playersAtLimit && npcsAtLimit;

  async function doDelete(c: Character) {
    setDeleting(true);
    try {
      const tables = ["ability_scores","skills","attacks","spells","spell_meta","sessions","npcs","equipment","currency","traits","free_notes","character_images"];
      for (const t of tables) {
        await db.from(t).delete().eq("character_id", c.id);
      }
      await db.from("characters").delete().eq("id", c.id);
      setConfirming(null);
      onDeleted();
    } finally { setDeleting(false); }
  }

  return (
    <div className="min-h-screen relative p-4 md:p-6">
      <Embers />
      <header className="max-w-6xl mx-auto flex items-center mb-6 gap-3">
        <div className="j-h text-xl sm:text-2xl"><FlameIcon aria-hidden="true" className="j-ico" /> Ember Chronicle</div>
        <div className="flex-1" />
        <SideSwitch current="player" compact badge={dmBadge} />
        <button className="j-btn j-btn-ghost" onClick={onSignOut}>{isGuest() ? "Leave guest mode" : "Sign Out"}</button>
      </header>
      <div className="max-w-6xl mx-auto">
        {/* The title row carries both actions, so nobody has to scroll past their characters to find them. */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 mb-2">
          <div className="flex-1 min-w-0 text-center sm:text-left">
            <h1 className="j-h text-3xl sm:text-4xl">Choose Your Character</h1>
            <p className="text-[var(--color-muted)] italic mt-1">
              Players {players.length}/{MAX_PLAYERS} · NPCs {npcs.length}/{MAX_NPCS}
            </p>
          </div>
          <div className="flex flex-wrap justify-center sm:justify-end gap-2 shrink-0">
            {allAtLimit
              ? <span className="text-xs text-[var(--color-muted)] italic self-center">All slots full. Delete a character to make room.</span>
              : <button className="j-btn" onClick={onCreate} title="You will choose Player or NPC next"><PlusIcon aria-hidden="true" className="j-ico" /> New Character</button>}
            <button className="j-btn j-btn-ghost" onClick={() => setCodeOpen(true)} aria-haspopup="dialog">
              <KeyIcon aria-hidden="true" className="j-ico" /> Have a co-DM or watch code?
            </button>
          </div>
        </div>
        <div className="j-divider-ornate mb-8">✦ ✦ ✦</div>

        <Section
          title="Your Player Characters"
          accent="player"
          empty="No heroes yet. Forge one to begin your saga."
          items={activePlayers}
          onPlay={onPlay}
          onAsk={setConfirming}
          showNew={!allAtLimit}
          onNew={onCreate}
          atLimit={playersAtLimit}
          limitNote={`${MAX_PLAYERS} player maximum`}
        />

        {hallOfFame.length > 0 && <>
          <div className="h-8" />
          <Section
            title="Hall of Fame"
            accent="player"
            empty=""
            items={hallOfFame}
            onPlay={onPlay}
            onAsk={setConfirming}
            showNew={false}
            onNew={onCreate}
            atLimit={false}
            limitNote=""
            note="Retired and fallen heroes. They still use a player slot. Open one to bring them back, or start a new hero who carries on their legacy."
          />
        </>}

        <div className="h-8" />

        <Section
          title="Your NPCs"
          accent="npc"
          empty="No NPCs recorded. Add allies, rivals, and shopkeepers."
          items={npcs}
          onPlay={onPlay}
          onAsk={setConfirming}
          showNew={!allAtLimit && players.length > 0 ? false : false /* unified + button above */}
          onNew={onCreate}
          atLimit={npcsAtLimit}
          limitNote={`${MAX_NPCS} NPC maximum`}
        />

      </div>

      {codeOpen && <CodeDialog userId={userId} onClose={() => setCodeOpen(false)} />}

      {confirming && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 j-fade" onClick={() => !deleting && setConfirming(null)}>
          <div className="j-page p-6 sm:p-8 max-w-md w-full max-h-[90vh] overflow-y-auto relative" onClick={(e) => e.stopPropagation()}>
            <div className="j-spine" />
            <div className="pl-4">
              <h3 className="j-h text-2xl mb-3">Delete {confirming.character_type === "npc" ? "NPC" : "Character"}?</h3>
              <p className="mb-6">Are you sure you want to delete <span className="j-glow-text">{confirming.name || "this character"}</span>? This cannot be undone.</p>
              <div className="flex gap-2 justify-end">
                <button className="j-btn j-btn-ghost" onClick={() => setConfirming(null)} disabled={deleting}>Cancel</button>
                <button className="j-btn" onClick={() => doDelete(confirming)} disabled={deleting}>
                  {deleting ? <span className="inline-flex items-center gap-2"><span className="j-spinner" /> Deleting…</span> : "Delete Forever"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({
  title, accent, empty, items, onPlay, onAsk, atLimit, limitNote, note,
}: {
  note?: string;
  title: string;
  accent: "player" | "npc";
  empty: string;
  items: Character[];
  onPlay: (id: string) => void;
  onAsk: (c: Character) => void;
  showNew: boolean;
  onNew: () => void;
  atLimit: boolean;
  limitNote: string;
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between mb-3 px-1">
        <h2 className="j-h text-xl">{title}</h2>
        <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">
          {items.length} {atLimit ? `· ${limitNote}` : ""}
        </span>
      </div>
      {note && <p className="text-xs text-[var(--color-muted)] italic mb-3 px-1">{note}</p>}
      {items.length === 0 ? (
        <div className="j-card text-center py-8 text-[var(--color-muted)] italic">{empty}</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((c) => (
            <div key={c.id}
              className={`j-page p-5 relative hover:shadow-[0_0_28px_-6px_var(--color-ember)] transition ${accent === "npc" ? "border-l-4 !border-l-[#8a5cff]" : "border-l-4 !border-l-[var(--color-ember)]"}`}>
              <div className="j-spine" />
              <div className="pl-4">
                <div className="aspect-square w-full rounded overflow-hidden mb-3 bg-[var(--color-page-2)] flex items-center justify-center">
                  {c.image_url ? (
                    <img src={c.image_url} alt={c.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-5xl opacity-40">{accent === "npc" ? <DramaIcon aria-hidden="true" className="j-ico" /> : <SwordsIcon aria-hidden="true" className="j-ico" />}</div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="j-h text-2xl truncate">{c.name || "Unnamed"}</h3>
                  <span className={`text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded border ${accent === "npc" ? "border-[#8a5cff] text-[#b89cff]" : "border-[var(--color-ember)] text-[var(--color-flame)]"}`}>
                    {accent}
                  </span>
                </div>
                <p className="text-sm text-[var(--color-flame)] italic truncate">{c.class_level || c.subtitle || "—"}</p>
                <p className="text-xs text-[var(--color-muted)] truncate">{c.race || "—"}</p>
                {(c.fate === "fallen" || c.fate === "retired") && <p className="text-xs mt-1"><span className="font-semibold">{c.fate === "fallen" ? <><FlameKindlingIcon aria-hidden="true" className="j-ico" /> Fallen</> : <><HouseIcon aria-hidden="true" className="j-ico" /> Retired</>}</span>{c.fate_at ? ` · ${new Date(c.fate_at).toLocaleDateString()}` : ""}{c.epitaph ? <span className="block italic text-[var(--color-muted)] line-clamp-2">“{c.epitaph}”</span> : null}</p>}
                {c.legacy_gift && (c.fate ?? "active") === "active" && <p className="text-xs mt-1 truncate" title={c.legacy_gift}><LandmarkIcon aria-hidden="true" className="j-ico" /> {c.legacy_gift}</p>}
                <div className="flex gap-2 mt-4">
                  <button className="j-btn flex-1" onClick={() => onPlay(c.id)}>Open</button>
                  <button className="j-btn j-btn-ghost" onClick={() => onAsk(c)}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** The co-DM / watch code pop-up: the page blurs behind it; Esc, the X or a click outside closes it. */
function CodeDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  // The parent passes a new function each render; keep the latest without re-running the setup.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = before;
      back?.focus?.();
    };
  }, []);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md j-fade"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="code-dialog-title"
        className="j-page p-6 sm:p-8 max-w-md w-full max-h-[90vh] overflow-y-auto relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="absolute top-3 right-3 j-btn j-btn-ghost !p-1.5"
          onClick={onClose}
          aria-label="Close"
          title="Close"
        >
          <XIcon aria-hidden="true" className="j-ico" />
        </button>
        <h2 id="code-dialog-title" className="j-h text-xl mb-1 pr-8">Have a co-DM or watch code?</h2>
        <p className="text-sm text-[var(--color-muted)] italic mb-4">Enter the code a DM gave you to help run their game or watch it.</p>
        <JoinWithCodeCard userId={userId} withPaste />
      </div>
    </div>
  );
}
