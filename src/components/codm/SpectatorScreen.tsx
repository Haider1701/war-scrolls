import { useCallback, useEffect, useRef, useState } from "react";
import { BattleBoard } from "@/components/battle/BattleBoard";
import { pictureUrl, playerView, type PlayerBattleView } from "@/lib/battleApi";
import { fogFromHex } from "@/lib/battleMap";
import { loadSpectatorView, type SpectatorView } from "@/lib/coDm";
import { CompassIcon, EyeIcon, PlayIcon, ShieldIcon, SkullIcon, SwordsIcon, UserIcon } from "lucide-react";

const POLL_MS = 8_000;

const HEALTH_STYLE: Record<string, string> = {
  Healthy: "text-[rgb(120,220,160)]",
  Bloodied: "text-[var(--color-ember)]",
  Down: "text-[var(--color-blood)]",
};

/** A full-screen, look-only view of a game: the shared map, the turn order and the party's health. */
export function SpectatorScreen({ campaignId, fallbackName, onClose }: { campaignId: string; fallbackName: string; onClose: () => void }) {
  const [view, setView] = useState<SpectatorView | null>(null);
  const [map, setMap] = useState<PlayerBattleView | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "gone">("loading");
  const picRef = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const v = await loadSpectatorView(campaignId);
    if (!v) { setState("gone"); setView(null); setMap(null); return; }
    setView(v);
    setState("ok");
    const m = v.map_id ? await playerView(v.map_id) : null;
    setMap(m);
    const path = m?.map.player_image_path ?? null;
    if (path !== picRef.current) {
      picRef.current = path;
      setImageUrl(path ? await pictureUrl(path) : null);
    }
  }, [campaignId]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const combat = view?.combat ?? null;
  const m = map?.map ?? null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label={`Watching ${view?.campaign.name ?? fallbackName}`}
      style={{ background: "linear-gradient(180deg, #0a0806 0%, #12100c 100%)", color: "var(--color-ink)" }}>
      <div className="max-w-6xl mx-auto p-4 space-y-4">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]"><EyeIcon aria-hidden="true" className="j-ico" /> Watching</div>
            <h2 className="j-glow-text text-2xl truncate" style={{ fontFamily: "var(--font-uncial)" }}>{view?.campaign.name ?? fallbackName}</h2>
          </div>
          <button className="j-btn j-btn-ghost" onClick={onClose}>Close</button>
        </div>

        {state === "loading" && <p className="text-sm italic text-[var(--color-muted)] py-10 text-center">Finding a seat…</p>}
        {state === "gone" && <p className="text-sm italic text-[var(--color-muted)] py-10 text-center" role="alert">You can't watch this game any more. The DM may have removed you.</p>}

        {state === "ok" && view && (
          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <div className="space-y-2 min-w-0">
              {m && map ? (
                <>
                  <div className="j-h text-lg"><CompassIcon aria-hidden="true" className="j-ico" /> {m.name}</div>
                  <div className="bt-board-wrap">
                    <BattleBoard
                      geom={m}
                      imageUrl={imageUrl}
                      fog={fogFromHex(m.fog, m.cols, m.rows)}
                      fogEnabled={m.fog_enabled}
                      fogStyle="player"
                      tokens={map.tokens}
                      pins={map.pins}
                      marks={map.marks}
                      activeCombatantId={map.active_combatant_id}
                      tool="move"
                      canDragToken={() => false}
                      lighting={m.lighting ?? "day"}
                      weather={m.weather ?? "none"}
                      features={map.features ?? []}
                      sightWalls={map.sight_walls}
                      unit={m.unit ?? "ft"}
                      onRetry={() => { picRef.current = null; void refresh(); }}
                    />
                  </div>
                  <p className="text-xs text-[var(--color-muted)]">Drag to look around, pinch or scroll to zoom. The map updates every few seconds.</p>
                </>
              ) : (
                <p className="text-sm italic text-[var(--color-muted)] py-10 text-center">The DM isn't showing a battle map right now.</p>
              )}
            </div>

            <aside className="space-y-4">
              <section className="j-card space-y-2" aria-label="Turn order">
                <h3 className="j-h text-base"><SwordsIcon aria-hidden="true" className="j-ico" /> {combat ? `${combat.name || "Combat"} · round ${combat.round}` : "No fight right now"}</h3>
                {combat && (
                  <ol className="space-y-1">
                    {combat.order.map((c, i) => (
                      <li key={`${c.name}-${i}`} aria-current={i === combat.turn_index ? "true" : undefined}
                        className={`flex items-center gap-2 text-sm rounded px-2 py-1 ${i === combat.turn_index ? "bg-[rgba(255,106,0,0.18)]" : ""} ${c.defeated ? "opacity-50 line-through" : ""}`}>
                        <span className="w-4 text-[var(--color-muted)]">{i === combat.turn_index ? <PlayIcon aria-hidden="true" className="j-ico" /> : ""}</span>
                        <span className="flex-1 truncate">{c.type === "player" ? <ShieldIcon aria-hidden="true" className="j-ico" /> : c.type === "monster" ? <SkullIcon aria-hidden="true" className="j-ico" /> : <UserIcon aria-hidden="true" className="j-ico" />} {c.name}</span>
                        <span className={`text-[11px] ${HEALTH_STYLE[c.health] ?? ""}`}>{c.health}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
              <section className="j-card space-y-2" aria-label="The party">
                <h3 className="j-h text-base"><ShieldIcon aria-hidden="true" className="j-ico" /> The party</h3>
                {view.party.length === 0 && <p className="text-xs italic text-[var(--color-muted)]">No heroes have joined yet.</p>}
                <ul className="space-y-1">
                  {view.party.map((p, i) => (
                    <li key={`${p.name}-${i}`} className="flex items-center gap-2 text-sm">
                      <span className="h-7 w-7 rounded overflow-hidden bg-[var(--color-page-2)] flex items-center justify-center shrink-0">
                        {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : <SwordsIcon aria-hidden="true" className="j-ico" />}
                      </span>
                      <span className="flex-1 min-w-0 truncate">{p.name}{p.class_level ? <span className="text-[var(--color-muted)]"> · {p.class_level}</span> : null}</span>
                      <span className={`text-[11px] ${HEALTH_STYLE[p.health] ?? ""}`}>{p.health}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
