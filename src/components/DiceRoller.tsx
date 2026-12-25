import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { rollDie, rollFormula, rollWithMode, type RollMode } from "@/lib/dice";
import { supabase } from "@/lib/db";
import { useToast } from "@/components/Toast";
import { Die3D, useDiceLook } from "@/components/Die3D";
import {
  SHARE_KEY, popupLines, readShareSetting, rollTitle, shareErrorText, toShareArgs,
  type SharedRoll, type ShareSetting,
} from "@/lib/sharedRolls";
import { GlyphLabel } from "@/components/ui/Glyph";

export type RollRequest =
  | { kind: "skill"; label: string; modifier: number }
  | { kind: "save"; label: string; modifier: number }
  | { kind: "attack"; label: string; attackBonus: number; damageFormula: string }
  | { kind: "die"; label: string; sides: number; modifier?: number }
  | { kind: "formula"; label: string; formula: string };

export type Displayed = {
  id: number;
  title: string;
  lines: {
    label: string;
    value: string;
    big?: boolean;
    crit?: "hit" | "miss";
    pair?: { picked: number; dropped: number; mode: "adv" | "dis" };
  }[];
  summary: string; // one-line summary for logs
  /** Small line under the result, e.g. "Shown to your party". */
  note?: string;
};

/** Where shared rolls go: a campaign, and the character rolling (null = the DM). */
export type ShareTarget = { campaignId: string; characterId: string | null };

type Api = {
  roll: (req: RollRequest) => Promise<Displayed>;
  mode: RollMode;
  setMode: (m: RollMode) => void;
  share: ShareSetting;
  setShare: (s: ShareSetting) => void;
  target: ShareTarget | null;
  /** Makes this screen's rolls go to a campaign; returns a function that lets go again. */
  claimTarget: (t: ShareTarget) => () => void;
};
const Ctx = createContext<Api>({
  roll: async () => ({ id: 0, title: "", lines: [], summary: "" }),
  mode: "normal",
  setMode: () => {},
  share: "party",
  setShare: () => {},
  target: null,
  claimTarget: () => () => {},
});
export const useDiceRoller = () => useContext(Ctx).roll;
export const useRollMode = () => {
  const { mode, setMode } = useContext(Ctx);
  return { mode, setMode };
};
/** Who sees this device's rolls: the party, only the DM, or nobody. */
export const useRollSharing = () => {
  const { share, setShare, target } = useContext(Ctx);
  return { share, setShare, canShare: target !== null };
};

/**
 * Sends rolls from this screen to a campaign while the component is shown.
 * Pass null (or unmount) to keep rolls on this device again.
 */
export function useShareRollsTo(target: ShareTarget | null) {
  const { claimTarget } = useContext(Ctx);
  const campaignId = target?.campaignId ?? null;
  const characterId = target?.characterId ?? null;
  useEffect(() => {
    if (!campaignId) return;
    // Only the newest screen to claim it may let go, so a page that is turning
    // away can't switch sharing off for the page that replaced it.
    return claimTarget({ campaignId, characterId });
  }, [campaignId, characterId, claimTarget]);
}

const SPIN_MS = 620;

export function DiceRollerProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Displayed | null>(null);
  const [spin, setSpin] = useState<number | null>(null);
  const [mode, setMode] = useState<RollMode>("normal");
  const modeRef = useRef<RollMode>("normal");
  modeRef.current = mode;
  const [share, setShareState] = useState<ShareSetting>("party");
  const shareRef = useRef<ShareSetting>("party");
  shareRef.current = share;
  const [target, setTargetState] = useState<ShareTarget | null>(null);
  const targetRef = useRef<ShareTarget | null>(null);
  targetRef.current = target;
  const seqRef = useRef(0);
  const toast = useToast();
  const look = useDiceLook();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    try { setShareState(readShareSetting(window.localStorage.getItem(SHARE_KEY))); } catch { /* private mode */ }
  }, []);
  const setShare = useCallback((s: ShareSetting) => {
    setShareState(s);
    try { window.localStorage.setItem(SHARE_KEY, s); } catch { /* private mode */ }
  }, []);
  const ownerRef = useRef<symbol | null>(null);
  const claimTarget = useCallback((t: ShareTarget) => {
    const token = Symbol("share-target");
    ownerRef.current = token;
    targetRef.current = t;
    setTargetState(t);
    return () => {
      if (ownerRef.current !== token) return;
      ownerRef.current = null;
      targetRef.current = null;
      setTargetState(null);
    };
  }, []);
  const timerRef = useRef<number | null>(null);
  const closeRef = useRef<number | null>(null);

  const clear = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (closeRef.current) window.clearTimeout(closeRef.current);
    timerRef.current = null; closeRef.current = null;
  };

  const roll = useCallback(async (req: RollRequest): Promise<Displayed> => {
    clear();
    const seq = ++seqRef.current;
    const rollMode = modeRef.current;
    const startedAt = Date.now();

    // Visual spin phase (does not affect result)
    setActive(null);
    setSpin(rollDie(20));
    const spinTimer = window.setInterval(() => setSpin(rollDie(20)), 45);
    timerRef.current = spinTimer;

    // With a campaign open and sharing on, the dice are rolled by the server so
    // the party sees the same, untouchable result. Otherwise roll here.
    const t = targetRef.current;
    const vis = shareRef.current;
    const args = t && vis !== "off" ? toShareArgs(req, rollMode, vis, t.campaignId, t.characterId) : null;
    let displayed: Displayed;
    if (args) {
      const { data, error } = await (supabase as any).rpc("share_roll", args);
      const row = (Array.isArray(data) ? data[0] : data) as SharedRoll | null;
      if (!error && row && row.id) {
        displayed = {
          id: Date.now(),
          title: rollTitle(row),
          lines: popupLines(row),
          summary: row.breakdown + (row.damage_total !== null ? ` · dmg ${row.damage_total}` : "") + (row.crit === "hit" ? " CRIT" : ""),
          note: row.visibility === "dm" ? "Shown to your DM" : "Shown to your party",
        };
      } else {
        displayed = compute(req, rollMode);
        const why = shareErrorText(error?.message);
        displayed.note = why;
        toastRef.current(why);
      }
    } else {
      // Compute the ACTUAL result ONCE — single source of truth for popup + history
      displayed = compute(req, rollMode);
    }

    // A newer roll started while this one was on its way: let that one show.
    if (seq !== seqRef.current) return displayed;
    const wait = Math.max(0, SPIN_MS - (Date.now() - startedAt));
    window.setTimeout(() => {
      window.clearInterval(spinTimer);
      if (timerRef.current === spinTimer) timerRef.current = null;
      if (seq !== seqRef.current) return;
      setActive(displayed);
      setSpin(null);
      closeRef.current = window.setTimeout(() => setActive(null), 3600);
    }, wait);

    return displayed;
  }, []);


  useEffect(() => () => clear(), []);

  const dismiss = () => { clear(); setActive(null); setSpin(null); };

  const dot = useMemo(() => (
    active ? (
      <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto j-page p-6 md:p-8 max-w-sm w-[90%] relative j-fade text-center cursor-pointer" onClick={dismiss}>
          <div className="j-spine" />
          <div className="pl-4">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">{active.title}</div>
            {active.lines.map((l, i) => (
              <div key={i} className={l.big ? "j-h text-4xl md:text-5xl my-2" : "text-lg my-1"} style={l.big ? { color: look.skin.text, textShadow: `0 0 14px ${look.skin.glow}` } : undefined}>
                {l.label && <span className="text-[var(--color-muted)] text-sm mr-2"><GlyphLabel text={l.label} /></span>}
                {l.pair ? (
                  <span className="inline-flex items-center gap-3 tabular-nums">
                    <span className={l.pair.mode === "adv" ? "text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.6)]" : "text-[var(--color-blood)] drop-shadow-[0_0_10px_rgba(190,40,40,0.6)]"}>
                      {l.pair.mode === "adv" ? "▲" : "▼"}{l.pair.picked}
                    </span>
                    <span className="line-through opacity-40 text-[var(--color-muted)] text-[0.7em]">{l.pair.dropped}</span>
                  </span>
                ) : (
                  <span className={l.crit === "hit" ? "j-glow-text drop-shadow-[0_0_10px_var(--color-flame)]" : l.crit === "miss" ? "text-[var(--color-blood)]" : "j-glow-text"}>
                    {l.value}
                  </span>
                )}
              </div>
            ))}
            {active.note && <div className="text-[11px] text-[var(--color-muted)] mt-2">{active.note}</div>}
            <div className="text-[10px] text-[var(--color-muted)] italic mt-3">tap to dismiss</div>
          </div>
        </div>
      </div>
    ) : spin !== null ? (
      <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none">
        <div className="j-page p-8 relative j-fade text-center">
          <div className="j-spine" />
          <div className="pl-4">
            <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">rolling…</div>
            {look.tumble
              ? <div className="my-4"><Die3D value={spin} skin={look.skin} rolling /></div>
              : <div className="j-h text-6xl my-2 tabular-nums" style={{ color: look.skin.text, textShadow: `0 0 12px ${look.skin.glow}` }}>{spin}</div>}
          </div>
        </div>
      </div>
    ) : null
  ), [active, spin, look]);

  const api = useMemo<Api>(() => ({ roll, mode, setMode, share, setShare, target, claimTarget }), [roll, mode, share, setShare, target, claimTarget]);

  return (
    <Ctx.Provider value={api}>
      {children}
      {dot}
    </Ctx.Provider>
  );
}

function fmt(n: number) { return n >= 0 ? `+${n}` : `${n}`; }
export function modeTitle(mode: RollMode) {
  return mode === "adv" ? "Rolling with Advantage" : mode === "dis" ? "Rolling with Disadvantage" : "";
}
export function modeTag(mode: RollMode) {
  return mode === "adv" ? "[ADV] " : mode === "dis" ? "[DIS] " : "";
}

function compute(req: RollRequest, mode: RollMode): Displayed {
  const id = Date.now();
  const suffix = mode === "normal" ? "" : ` — ${modeTitle(mode)}`;

  if (req.kind === "skill" || req.kind === "save") {
    const r = rollWithMode(20, req.modifier, mode);
    const pair = mode === "normal" ? undefined : { picked: r.picked, dropped: r.a === r.picked ? (r.b as number) : r.a, mode: mode as "adv" | "dis" };
    return {
      id,
      title: `${req.label} ${req.kind === "save" ? "Save" : "Check"}${suffix}`,
      lines: [
        ...(pair ? [{ label: "d20", value: "", pair }] : [{ label: "d20", value: `[${r.picked}] ${fmt(req.modifier)} = ${r.total}` }]),
        { label: "", value: String(r.total), big: true },
      ],
      summary: `${modeTag(mode)}${r.display}${fmt(req.modifier)} = ${r.total}`,
    };
  }

  if (req.kind === "die") {
    const modifier = req.modifier ?? 0;
    const r = rollWithMode(req.sides, modifier, mode);
    const pair = mode === "normal" ? undefined : { picked: r.picked, dropped: r.a === r.picked ? (r.b as number) : r.a, mode: mode as "adv" | "dis" };
    return {
      id,
      title: mode === "normal" ? `d${req.sides}` : `${modeTitle(mode)} — d${req.sides}`,
      lines: [
        ...(pair ? [{ label: `d${req.sides}`, value: "", pair }] : []),
        { label: "", value: String(r.total), big: true },
        ...(modifier !== 0 ? [{ label: "with mod", value: `${r.picked} ${fmt(modifier)} = ${r.total}` }] : []),
      ],
      summary: `${modeTag(mode)}d${req.sides} → ${mode === "normal" ? `[${r.picked}]` : `[${r.picked}, ${pair!.dropped}]`}${modifier !== 0 ? ` ${fmt(modifier)}` : ""} = ${r.total}`,
    };
  }

  if (req.kind === "formula") {
    const r = rollFormula(req.formula, mode);
    if (!r) return { id, title: "Invalid formula", lines: [{ label: "", value: req.formula }], summary: "invalid" };
    return {
      id,
      title: `${req.label || r.formula}${suffix}`,
      lines: [
        { label: r.formula, value: r.breakdown },
        { label: "", value: String(r.total), big: true },
      ],
      summary: `${r.breakdown} = ${r.total}`,
    };
  }

  // attack
  const atk = rollWithMode(20, req.attackBonus, mode);
  const crit = atk.picked === 20 ? "hit" : atk.picked === 1 ? "miss" : undefined;
  const pair = mode === "normal" ? undefined : { picked: atk.picked, dropped: atk.a === atk.picked ? (atk.b as number) : atk.a, mode: mode as "adv" | "dis" };
  const dmg = rollFormula(req.damageFormula);
  let dmgLine = "—";
  let dmgTotal = 0;
  if (dmg) {
    if (crit === "hit") {
      const extra = rollFormula(req.damageFormula);
      const extraDice = extra ? extra.rolls.reduce((a, r) => a + r.value, 0) : 0;
      dmgTotal = dmg.total + extraDice;
      dmgLine = `${dmg.breakdown} + ${extraDice} (crit) = ${dmgTotal}`;
    } else {
      dmgTotal = dmg.total;
      dmgLine = `${dmg.breakdown} = ${dmgTotal}`;
    }
  }
  return {
    id,
    title: `${req.label}${suffix}`,
    lines: [
      ...(pair ? [{ label: "attack", value: "", pair }] : []),
      { label: pair ? "total" : "attack", value: `[${atk.picked}]${fmt(req.attackBonus)} = ${atk.total}`, crit },
      ...(crit === "hit" ? [{ label: "", value: "CRITICAL HIT!", crit: "hit" as const }] : []),
      ...(crit === "miss" ? [{ label: "", value: "Critical miss!", crit: "miss" as const }] : []),
      ...(dmg ? [{ label: "damage", value: dmgLine, big: true }] : []),
    ],
    summary: `${modeTag(mode)}atk ${atk.display}${fmt(req.attackBonus)}=${atk.total}${dmg ? ` · dmg ${dmgTotal}` : ""}${crit === "hit" ? " CRIT" : ""}`,
  };
}
