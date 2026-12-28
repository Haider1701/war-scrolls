import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { BattleBoard, type BoardPing, type BoardTool } from "./BattleBoard";
import { useSharedBattleMap } from "./useSharedBattleMap";
import { usePartyPortraits } from "./usePartyPortraits";
import {
  addPlayerMark,
  moveToken,
  pictureUrl,
  pingMap,
  toggleDoor,
  type BattleFeature,
  type BattlePing,
  playerView,
  removeMark,
  type BattlePin,
  type BattleToken,
  type PlayerBattleView,
} from "@/lib/battleApi";
import { fogFromHex, snapToken, toStoredPoints, type DistanceRule, type Pt } from "@/lib/battleMap";
import { CompassIcon, LibraryIcon, MapPinIcon, SwordsIcon, XIcon } from "lucide-react";
import { Glyph } from "@/components/ui/Glyph";

type Props = { userId: string; campaignIds: string[] };

const TOOLS: { id: BoardTool; icon: string; label: string }[] = [
  { id: "move", icon: "✋", label: "Move and look around" },
  { id: "measure", icon: "📏", label: "Measure" },
  { id: "ping", icon: "❗", label: "Ping a spot" },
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
  const portraits = usePartyPortraits(shared?.campaign_id, false);
  const [view, setView] = useState<PlayerBattleView | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tool, setTool] = useState<BoardTool>("move");
  const [drawColor, setDrawColor] = useState("#2f7fd1");
  const [rule] = useState<DistanceRule>("5e");
  const [pin, setPin] = useState<BattlePin | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, setPending] = useState<Record<string, Pt>>({});
  const [pings, setPings] = useState<BoardPing[]>([]);
  const pingTimers = useRef<number[]>([]);
  useEffect(() => () => pingTimers.current.forEach((t) => window.clearTimeout(t)), []);
  const showPing = useCallback((p: BoardPing) => {
    if (!p?.id) return;
    setPings((ps) => (ps.some((x) => x.id === p.id) ? ps : [...ps.slice(-9), p]));
    pingTimers.current.push(
      window.setTimeout(() => setPings((ps) => ps.filter((x) => x.id !== p.id)), 3000),
    );
  }, []);
  const revRef = useRef<number | null>(null);
  const picRef = useRef<string | null>(null);
  // Loads can finish out of order; only the newest one may change what's shown.
  const seqRef = useRef(0);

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
    const seq = ++seqRef.current;
    const v = await playerView(mapId);
    if (seq !== seqRef.current) return;
    setLoading(false);
    if (!v) {
      setView(null);
      return;
    }
    revRef.current = v.map.rev;
    setView(v);
    setPending({});
    const path = v.map.player_image_path;
    if (path !== picRef.current) {
      const url = await pictureUrl(path);
      if (seq !== seqRef.current) return;
      // Remember the picture only once its link came back, so a failed link is tried again.
      if (url || !path) picRef.current = path;
      setImageUrl(url);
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
      .channel(`battle-player-${mapId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "battle_maps", filter: `id=eq.${mapId}` },
        (p: any) => {
          if (p?.new?.rev !== revRef.current) later();
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "battle_pings", filter: `map_id=eq.${mapId}` },
        (p: { new: BattlePing }) => showPing(p.new),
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
  }, [mapId, shared, refresh, showPing]);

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

  async function onFeatureTap(f: BattleFeature) {
    if (f.kind === "door" || f.kind === "secret_door") {
      if (f.state === "locked") {
        say("That door is locked.");
        return;
      }
      const res = await toggleDoor(f.id);
      if (res.error) say(res.error, true);
      else say(res.state === "open" ? "Door opened." : "Door closed.");
      void refresh();
      return;
    }
    if (f.kind === "trap") say(`A trap${f.label ? `: ${f.label}` : ""}. Watch your step.`);
    else say(`${f.label || "A way out"}. Ask your DM if you want to go there.`);
  }

  async function onPing(p: Pt) {
    showPing({ id: `local-${Date.now()}`, x: p.x, y: p.y, color: drawColor });
    const err = await pingMap(m.id, p, drawColor);
    if (err) say(err, true);
  }

  const help: Partial<Record<BoardTool, string>> = {
    move:
      m.players_move && mine.length
        ? "Drag your token to move it. Tap a door to open or close it, or a pin to read it."
        : "Drag to look around, pinch or scroll to zoom. Tap a door to open it, or a pin to read it.",
    measure: "Drag from one square to another to see the distance.",
    ping: "Tap a spot to make it flash for everyone at the table.",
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
        <h2 className="j-h text-xl mr-auto"><CompassIcon aria-hidden="true" className="j-ico" /> {m.name}</h2>
        {activeToken && (
          <span className="text-xs rounded-full px-2 py-1 bg-[rgba(255,106,0,0.15)]">
            <SwordsIcon aria-hidden="true" className="j-ico" /> {activeToken.mine ? "Your turn" : `${activeToken.name}'s turn`}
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
            <Glyph g={t.icon} />
          </button>
        ))}
        {["free", "line", "circle", "cone", "square", "ray", "ping"].includes(tool) && (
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
          portraits={portraits}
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
          onPlace={(p) => {
            if (tool === "ping") void onPing(p);
          }}
          lighting={m.lighting ?? "day"}
          weather={m.weather ?? "none"}
          features={view.features ?? []}
          sightWalls={view.sight_walls}
          pings={pings}
          ownVision
          unit={m.unit ?? "ft"}
          onFeatureTap={(f) => void onFeatureTap(f)}
          onRetry={() => {
            picRef.current = null;
            void refresh();
          }}
        />
      </div>

      {pin && (
        <div className="j-card space-y-1" role="dialog" aria-label={pin.title}>
          <div className="flex items-center gap-2">
            <span>{pin.icon || <MapPinIcon aria-hidden="true" className="j-ico" />}</span>
            <b className="flex-1">{pin.title}</b>
            <button
              className="j-btn j-btn-ghost !py-0 !px-2 text-xs j-icon-btn"
              onClick={() => setPin(null)}
              aria-label="Close"
            >
              <XIcon aria-hidden="true" className="j-ico" />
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
              <LibraryIcon aria-hidden="true" className="j-ico" /> Read "{pin.lore_title}" in Lore
            </button>
          )}
        </div>
      )}
      <div className="text-[10px] text-[var(--color-muted)]">
        You only see what the DM has revealed
        {m.lighting === "dark" ? ", and in the dark only what light or your own eyes reach" : ""}.
      </div>
    </div>
  );
}
