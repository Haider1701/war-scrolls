import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BattleBoard, type BoardTool } from "./BattleBoard";
import { useSharedBattleMap } from "./useSharedBattleMap";
import {
  addPlayerMark,
  moveToken,
  pictureUrl,
  playerView,
  removeMark,
  type BattlePin,
  type BattleToken,
  type PlayerBattleView,
} from "@/lib/battleApi";
import { fogFromHex, snapToken, toStoredPoints, type DistanceRule, type Pt } from "@/lib/battleMap";

type Props = { userId: string; campaignIds: string[] };

const TOOLS: { id: BoardTool; icon: string; label: string }[] = [
  { id: "move", icon: "✋", label: "Move and look around" },
  { id: "measure", icon: "📏", label: "Measure" },
  { id: "free", icon: "✏️", label: "Draw" },
  { id: "line", icon: "╱", label: "Line" },
  { id: "circle", icon: "◯", label: "Circle area" },
  { id: "cone", icon: "◺", label: "Cone area" },
  { id: "square", icon: "◻", label: "Square area" },
  { id: "ray", icon: "━", label: "Line area" },
];

const POLL_MS = 20_000;

export function PlayerBattleMapTab({ userId, campaignIds }: Props) {
  const shared = useSharedBattleMap(campaignIds);
  const mapId = shared?.id ?? null;
  const [view, setView] = useState<PlayerBattleView | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tool, setTool] = useState<BoardTool>("move");
  const [drawColor, setDrawColor] = useState("#2f7fd1");
  const [rule] = useState<DistanceRule>("5e");
  const [pin, setPin] = useState<BattlePin | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, setPending] = useState<Record<string, Pt>>({});
  const revRef = useRef<number | null>(null);
  const picRef = useRef<string | null>(null);

  const say = (text: string, bad = false) => {
    setMsg({ text, bad });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 4000);
  };

  const refresh = useCallback(async () => {
    if (!mapId) {
      setView(null);
      setLoading(false);
      return;
    }
    const v = await playerView(mapId);
    setLoading(false);
    if (!v) {
      setView(null);
      return;
    }
    revRef.current = v.map.rev;
    setView(v);
    setPending({});
    if (v.map.player_image_path !== picRef.current) {
      picRef.current = v.map.player_image_path;
      setImageUrl(await pictureUrl(v.map.player_image_path));
    }
  }, [mapId]);

  useEffect(() => {
    setLoading(true);
    picRef.current = null;
    setImageUrl(null);
    void refresh();
  }, [refresh]);

  // Live updates: the map's revision number changes when anything players can see changes.
  useEffect(() => {
    if (!mapId || !shared) return;
    let t: number | undefined;
    const later = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => void refresh(), 250);
    };
    const ch = supabase
      .channel(`battle-player-${mapId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "battle_maps", filter: `id=eq.${mapId}` },
        (p: any) => {
          if (p?.new?.rev !== revRef.current) later();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "combat_sessions",
          filter: `campaign_id=eq.${shared.campaign_id}`,
        },
        later,
      )
      .subscribe();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(ch);
    };
  }, [mapId, shared, refresh]);

  if (loading)
    return (
      <div className="py-14 text-center text-sm italic text-[var(--color-muted)]">
        Unrolling the battle map…
      </div>
    );
  if (!mapId || !view) {
    return (
      <div className="py-14 text-center text-sm italic text-[var(--color-muted)]">
        The DM isn't showing a battle map right now.
      </div>
    );
  }

  const m = view.map;
  const fog = fogFromHex(m.fog, m.cols, m.rows);
  const tokens: BattleToken[] = view.tokens.map((t) =>
    pending[t.id] ? { ...t, ...pending[t.id] } : t,
  );
  const mine = view.tokens.filter((t) => t.mine);
  const activeToken = view.active_combatant_id
    ? view.tokens.find((t) => t.combatant_id === view.active_combatant_id)
    : null;

  async function onTokenMove(t: BattleToken, p: Pt) {
    const at = snapToken(p, t.size, m.cols, m.rows);
    setPending((s) => ({ ...s, [t.id]: at }));
    const err = await moveToken(t.id, at);
    if (err) {
      say(err, true);
      setPending((s) => {
        const n = { ...s };
        delete n[t.id];
        return n;
      });
    }
    void refresh();
  }

  async function onDraw(kind: "free" | "line" | "circle" | "cone" | "square" | "ray", pts: Pt[]) {
    const points = toStoredPoints(pts, m.cols, m.rows);
    if (points.length < 2) return;
    const { error } = await addPlayerMark(m.id, {
      kind,
      points,
      color: drawColor,
      width: kind === "free" || kind === "line" ? 0.12 : 0.05,
      label: "",
    });
    if (error) say(error, true);
    void refresh();
  }

  const help: Partial<Record<BoardTool, string>> = {
    move:
      m.players_move && mine.length
        ? "Drag your token to move it. Tap a pin to read it. Tap your own drawing to remove it."
        : "Drag to look around, pinch or scroll to zoom. Tap a pin to read it.",
    measure: "Drag from one square to another to see the distance.",
    free: "Draw with your finger or mouse. Everyone at the table sees it.",
    line: "Drag to draw a straight line.",
    circle: "Drag from the centre outwards.",
    cone: "Drag from the caster in the direction of the cone.",
    square: "Drag corner to corner.",
    ray: "Drag from the caster to where the line ends.",
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="j-h text-xl mr-auto">🧭 {m.name}</h2>
        {activeToken && (
          <span className="text-xs rounded-full px-2 py-1 bg-[rgba(255,106,0,0.15)]">
            ⚔️ {activeToken.mine ? "Your turn" : `${activeToken.name}'s turn`}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Map tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`j-map-tool ${tool === t.id ? "is-active" : ""}`}
            onClick={() => setTool(t.id)}
            title={t.label}
            aria-label={t.label}
            aria-pressed={tool === t.id}
          >
            {t.icon}
          </button>
        ))}
        {["free", "line", "circle", "cone", "square", "ray"].includes(tool) && (
          <input
            type="color"
            value={drawColor}
            onChange={(e) => setDrawColor(e.target.value)}
            className="h-7 w-9 bg-transparent ml-1"
            aria-label="Drawing colour"
          />
        )}
      </div>
      <div className="text-xs text-[var(--color-muted)]">{help[tool]}</div>
      {msg && (
        <div
          role="status"
          className={`text-sm rounded-lg px-3 py-2 ${msg.bad ? "bg-[rgba(139,26,26,0.35)] text-[#ffb3a8]" : "bg-[rgba(255,106,0,0.12)]"}`}
        >
          {msg.text}
        </div>
      )}

      <div className="bt-board-wrap">
        <BattleBoard
          geom={m}
          imageUrl={imageUrl}
          fog={fog}
          fogEnabled={m.fog_enabled}
          fogStyle="player"
          tokens={tokens}
          pins={view.pins}
          marks={view.marks}
          activeCombatantId={view.active_combatant_id}
          tool={tool}
          drawColor={drawColor}
          distanceRule={rule}
          canDragToken={(t) => !!t.mine && m.players_move}
          onTokenMove={(t, p) => void onTokenMove(t, p)}
          onTokenTap={(t) => {
            if (t.mine && !m.players_move) say("The DM is moving tokens right now.");
          }}
          onPinTap={(p) => setPin(p)}
          onMarkTap={async (mk) => {
            if (!mk.mine) return;
            if (!window.confirm("Remove your drawing?")) return;
            const err = await removeMark(mk.id);
            if (err) say(err, true);
            void refresh();
          }}
          onDraw={(k, pts) => void onDraw(k, pts)}
          onRetry={() => {
            picRef.current = null;
            void refresh();
          }}
        />
      </div>

      {pin && (
        <div className="j-card space-y-1" role="dialog" aria-label={pin.title}>
          <div className="flex items-center gap-2">
            <span>{pin.icon || "📍"}</span>
            <b className="flex-1">{pin.title}</b>
            <button
              className="j-btn j-btn-ghost !py-0 !px-2 text-xs"
              onClick={() => setPin(null)}
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          {pin.note && <div className="whitespace-pre-wrap text-sm">{pin.note}</div>}
          {pin.lore_page_id && pin.lore_title && (
            <button
              className="j-btn j-btn-ghost !py-1 text-xs"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("ember:open-lore", { detail: pin.lore_page_id }),
                )
              }
            >
              📚 Read "{pin.lore_title}" in Lore
            </button>
          )}
        </div>
      )}
      <div className="text-[10px] text-[var(--color-muted)]">
        You only see what the DM has revealed.
      </div>
    </div>
  );
}
