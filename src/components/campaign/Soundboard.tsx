import { useEffect, useState } from "react";
import { SOUNDS, SoundEngine, type SoundDef } from "@/lib/soundboard";

const GROUPS: SoundDef["group"][] = ["Ambience", "Battle", "Magic & events"];

/**
 * DM soundboard. Every sound is made live in the browser with the Web Audio API,
 * so there are no audio files to download and nothing to license.
 * Sound plays from the DM's own device (put it near a speaker).
 */

// One sound engine for the whole page, so background sounds keep playing
// while the DM moves to another tab (combat, notes…).
let sharedCtx: AudioContext | null = null;
let sharedEngine: SoundEngine | null = null;
let sharedMaster = 70;
const listeners = new Set<(ids: string[]) => void>();
const announce = () => { const ids = sharedEngine?.playing ?? []; listeners.forEach((l) => l(ids)); };

function getEngine(): SoundEngine | null {
  if (sharedEngine) return sharedEngine;
  const AC: typeof AudioContext | undefined = typeof window !== "undefined" ? (window.AudioContext ?? (window as any).webkitAudioContext) : undefined;
  if (!AC) return null;
  sharedCtx = new AC();
  sharedEngine = new SoundEngine(sharedCtx);
  sharedEngine.setMaster(sharedMaster);
  return sharedEngine;
}
export function stopAllSounds() { sharedEngine?.stopAll(); announce(); }

function usePlaying(): string[] {
  const [ids, setIds] = useState<string[]>(() => sharedEngine?.playing ?? []);
  useEffect(() => { listeners.add(setIds); return () => { listeners.delete(setIds); }; }, []);
  return ids;
}

/** Small bar that shows while background sounds play, on any DM tab. */
export function SoundsPlayingBar({ onOpen }: { onOpen?: () => void }) {
  const playing = usePlaying();
  if (!playing.length) return null;
  const names = playing.map((id) => SOUNDS.find((s) => s.id === id)?.label ?? id).join(", ");
  return <div className="fixed bottom-3 left-3 z-[70] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-[rgba(201,162,39,.4)] bg-[rgba(20,12,6,.92)] px-3 py-1.5 text-xs shadow-lg" role="status">
    <button className="truncate text-left" onClick={onOpen} title="Open the soundboard">🎵 {names}</button>
    <button className="j-btn !py-0.5 !px-2 text-xs" onClick={stopAllSounds} aria-label="Stop all sounds">⏹</button>
  </div>;
}

export function Soundboard() {
  const playing = usePlaying();
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const [master, setMaster] = useState(sharedMaster);
  const [flash, setFlash] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const engine = { get current() { return sharedEngine; } };

  const vol = (id: string, kind: "loop" | "once") => volumes[id] ?? (kind === "loop" ? 60 : 80);
  function press(s: SoundDef) {
    const e = getEngine();
    if (!e) { setUnsupported(true); return; }
    if (s.kind === "loop") { e.toggle(s.id, vol(s.id, "loop")); announce(); }
    else { e.play(s.id, vol(s.id, "once")); setFlash(s.id); window.setTimeout(() => setFlash((f) => f === s.id ? null : f), 400); }
  }
  function changeVolume(id: string, v: number) {
    setVolumes((x) => ({ ...x, [id]: v }));
    engine.current?.setVolume(id, v);
  }
  function stopAll() { stopAllSounds(); }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl">🎵 Soundboard</h3><p className="text-xs text-[var(--color-muted)]">One tap for rain, a tavern or a battle. Background sounds keep going until you tap them again. Sounds play from this device.</p></div>
      <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]">Volume<input type="range" min={0} max={100} value={master} aria-label="Main volume" onChange={(e) => { const v = Number(e.target.value); setMaster(v); sharedMaster = v; engine.current?.setMaster(v); }}/></label>
      <button className="j-btn" onClick={stopAll} disabled={!playing.length}>⏹ Stop all</button>
    </div>
    {unsupported && <div className="j-affliction text-sm" role="alert">This browser can't play sounds. Try Chrome, Edge, Firefox or Safari.</div>}
    {GROUPS.map((g) => <div key={g} className="space-y-2">
      <div className="text-[10px] uppercase text-[var(--color-muted)]">{g}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{SOUNDS.filter((s) => s.group === g).map((s) => {
        const on = playing.includes(s.id);
        return <div key={s.id} className={`j-card !p-2 flex flex-col gap-1 ${on ? "!border-[var(--color-ember)] shadow-[0_0_14px_rgba(255,106,0,.35)]" : ""} ${flash === s.id ? "scale-[.97]" : ""} transition-transform`}>
          <button className="flex items-center gap-2 text-left" onClick={() => press(s)} aria-pressed={s.kind === "loop" ? on : undefined}>
            <span className="text-2xl" aria-hidden>{s.emoji}</span>
            <span className="flex-1 min-w-0"><span className="block font-semibold truncate">{s.label}</span><span className="block text-[10px] text-[var(--color-muted)]">{s.kind === "loop" ? (on ? "Playing · tap to stop" : "Background · tap to play") : "Tap to play once"}</span></span>
          </button>
          <input type="range" min={0} max={100} value={vol(s.id, s.kind)} aria-label={`${s.label} volume`} onChange={(e) => changeVolume(s.id, Number(e.target.value))}/>
        </div>;
      })}</div>
    </div>)}
    <p className="text-[10px] text-[var(--color-muted)]">Where the sounds come from: Ember Chronicle makes every sound itself in your browser from noise and tones (Web Audio). No recordings are used, so there's nothing to credit or license.</p>
  </section>;
}
