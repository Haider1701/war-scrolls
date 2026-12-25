import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, SCENES, SOUNDS, SoundEngine, matchesSearch, type Credit, type Scene, type SoundCategory, type SoundDef } from "@/lib/soundboard";
import { newAudioContext } from "@/lib/audioSession";
import { makePublisher, type Loops, type SoundPublisher } from "@/lib/soundSync";
import { sendTableSounds } from "@/lib/useTableSounds";
import { MusicIcon, SquareIcon, Volume1Icon, Volume2Icon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

/**
 * DM soundboard. Some sounds are made live in the browser (Web Audio); the rest are
 * small CC0 recordings in /sounds that load the first time they're tapped.
 * Sound plays from the DM's own device (put it near a speaker).
 */

// One sound engine for the whole page, so background sounds keep playing
// while the DM moves to another tab (combat, notes…).
let sharedCtx: AudioContext | null = null;
let sharedEngine: SoundEngine | null = null;
let sharedMaster = 70;
const sharedVolumes: Record<string, number> = {};
const listeners = new Set<() => void>();

// In the live table the board is also played on the players' devices (soundSync.ts).
let publisher: SoundPublisher | null = null;
let sharedCampaign: string | null = null;
let playersHear = true;

function currentLoops(): Loops {
  const out: Loops = {};
  if (!playersHear) return out;
  for (const id of sharedEngine?.playing ?? []) out[id] = sharedVolumes[id] ?? 60;
  return out;
}
function pushLoops() { publisher?.loops(currentLoops()); }

const announce = () => { pushLoops(); listeners.forEach((l) => l()); };

/**
 * Play this board on the players' devices of one campaign too (null: this device only).
 * The table gets the board as it is now, so sounds left on from an earlier session stop.
 */
export function shareSoundsWith(campaignId: string | null) {
  if (campaignId === sharedCampaign) return;
  if (publisher) { publisher.loops({}); void publisher.flush(); }
  sharedCampaign = campaignId;
  publisher = campaignId ? makePublisher(campaignId, sendTableSounds, { onError: (e) => console.warn("Table sounds didn't reach the players", e) }) : null;
  if (publisher) { publisher.loops(currentLoops()); void publisher.flush(); }
  listeners.forEach((l) => l());
}

function setPlayersHear(on: boolean) {
  playersHear = on;
  announce();
}

function getEngine(): SoundEngine | null {
  if (sharedEngine) return sharedEngine;
  const ctx = newAudioContext();
  if (!ctx) return null;
  sharedCtx = ctx;
  sharedEngine = new SoundEngine(sharedCtx, { onChange: announce });
  sharedEngine.setMaster(sharedMaster);
  return sharedEngine;
}
export function stopAllSounds() { sharedEngine?.stopAll(); announce(); }

type EngineState = { playing: string[]; loading: string[]; failed: string[]; sharing: boolean; playersHear: boolean };
const readState = (): EngineState => ({
  playing: sharedEngine?.playing ?? [],
  loading: sharedEngine?.loading ?? [],
  failed: sharedEngine ? [...sharedEngine.failed] : [],
  sharing: !!publisher,
  playersHear,
});

function useEngineState(): EngineState {
  const [state, setState] = useState<EngineState>(readState);
  useEffect(() => { const l = () => setState(readState()); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return state;
}

const BY_ID = new Map(SOUNDS.map((s) => [s.id, s]));

/** Small bar that shows while background sounds play, on any DM tab. */
export function SoundsPlayingBar({ onOpen }: { onOpen?: () => void }) {
  const { playing } = useEngineState();
  if (!playing.length) return null;
  const names = playing.map((id) => BY_ID.get(id)?.label ?? id).join(", ");
  return <div className="fixed bottom-3 left-3 z-[70] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-[rgba(201,162,39,.4)] bg-[rgba(20,12,6,.92)] px-3 py-1.5 text-xs shadow-lg" role="status">
    <button className="truncate text-left" onClick={onOpen} title="Open the soundboard"><MusicIcon aria-hidden="true" className="j-ico" /> {names}</button>
    <button className="j-btn !py-0.5 !px-2 text-xs j-icon-btn" onClick={stopAllSounds} aria-label="Stop all sounds"><SquareIcon aria-hidden="true" className="j-ico" /></button>
  </div>;
}

function hint(s: SoundDef, on: boolean, loading: boolean, failed: boolean): string {
  if (failed) return "Couldn't load, tap to try again";
  if (loading) return "Loading…";
  if (s.kind === "loop") return on ? "Playing · tap to stop" : s.stream ? "Music · tap to play" : "Background · tap to play";
  return "Tap to play once";
}

/** Every recording's source, once each, for the credits list. */
function allCredits(): Credit[] {
  const seen = new Map<string, Credit>();
  for (const s of SOUNDS) for (const c of s.credit ?? []) seen.set(c.url, c);
  return [...seen.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function Soundboard() {
  const { playing, loading, failed, sharing, playersHear: toPlayers } = useEngineState();
  const [volumes, setVolumes] = useState<Record<string, number>>(() => ({ ...sharedVolumes }));
  const [master, setMaster] = useState(sharedMaster);
  const [flash, setFlash] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<SoundCategory | "All">("All");
  const credits = useMemo(allCredits, []);

  const shown = SOUNDS.filter((s) => (cat === "All" || s.category === cat) && matchesSearch(s, query));
  const groups = (cat === "All" ? CATEGORIES : [cat]).map((c) => ({ c, list: shown.filter((s) => s.category === c) })).filter((g) => g.list.length);

  const vol = (id: string, kind: "loop" | "once") => volumes[id] ?? (kind === "loop" ? 60 : 80);
  function setVol(id: string, v: number) { sharedVolumes[id] = v; setVolumes((x) => ({ ...x, [id]: v })); }
  function press(s: SoundDef) {
    const e = getEngine();
    if (!e) { setUnsupported(true); return; }
    if (s.kind === "loop") e.toggle(s.id, vol(s.id, "loop"));
    else {
      e.play(s.id, vol(s.id, "once"));
      if (playersHear) publisher?.shot(s.id, vol(s.id, "once"));
      setFlash(s.id); window.setTimeout(() => setFlash((f) => f === s.id ? null : f), 400);
    }
    announce();
  }
  function changeVolume(id: string, v: number) { setVol(id, v); sharedEngine?.setVolume(id, v); if (sharedEngine?.isPlaying(id)) pushLoops(); }
  function scene(sc: Scene) {
    const e = getEngine();
    if (!e) { setUnsupported(true); return; }
    const vols = e.playScene(sc);
    Object.entries(vols).forEach(([id, v]) => setVol(id, v));
    announce();
  }
  const sceneOn = (sc: Scene) => playing.length === sc.sounds.length && sc.sounds.every((s) => playing.includes(s.id));

  // The board is laid out by its own width (container queries), not the screen's,
  // so it reads well both full width and inside the live table's narrow side panel.
  return <section className="@container space-y-4">
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="j-h text-xl flex-1 min-w-0"><MusicIcon aria-hidden="true" className="j-ico" /> Soundboard</h3>
        <button className="j-btn !py-1 !px-3 text-sm shrink-0" onClick={stopAllSounds} disabled={!playing.length}><SquareIcon aria-hidden="true" className="j-ico" /> Stop all</button>
      </div>
      <p className="text-xs text-[var(--color-muted)] max-w-prose">Tap a sound to play it. Background sounds and music keep going until you tap them again, and several can play at once. {sharing ? (toPlayers ? "Players hear them on their own devices once they turn table sound on." : "Sounds play from this device only.") : "Sounds play from this device."}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex flex-1 min-w-[11rem] items-center gap-2 text-xs text-[var(--color-muted)]"><span className="shrink-0"><Volume1Icon aria-hidden="true" className="j-ico" /> Volume</span><input type="range" className="accent-[var(--color-ember)] min-w-0 flex-1" min={0} max={100} value={master} aria-label="Main volume" onChange={(e) => { const v = Number(e.target.value); setMaster(v); sharedMaster = v; sharedEngine?.setMaster(v); }}/><span className="w-7 text-right tabular-nums">{master}</span></label>
        {sharing && <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" className="accent-[var(--color-ember)]" checked={toPlayers} onChange={(e) => setPlayersHear(e.target.checked)}/>
          <Volume2Icon aria-hidden="true" className="j-ico" /> Players hear these too
        </label>}
      </div>
    </div>
    {unsupported && <div className="j-affliction text-sm" role="alert">This browser can't play sounds. Try Chrome, Edge, Firefox or Safari.</div>}

    <div className="space-y-2">
      <div className="text-xs text-[var(--color-muted)]">Scenes: one tap sets the mood</div>
      <div className="flex gap-2 overflow-x-auto pb-1">{SCENES.map((sc) => {
        const on = sceneOn(sc);
        return <button key={sc.id} className={`j-btn shrink-0 !px-3 ${on ? "!border-[var(--color-ember)] shadow-[0_0_12px_rgba(255,106,0,.35)]" : ""}`} aria-pressed={on} onClick={() => on ? stopAllSounds() : scene(sc)}>
          <span aria-hidden><Glyph g={sc.emoji} /></span> <GlyphLabel text={sc.label} />
        </button>;
      })}</div>
    </div>

    <div className="space-y-2">
      <input type="search" className="j-input w-full" placeholder="Search: dragon, flute, rain…" aria-label="Search sounds" value={query} onChange={(e) => setQuery(e.target.value)}/>
      <div className="flex gap-1 overflow-x-auto pb-1" role="group" aria-label="Sound type">
        {(["All", ...CATEGORIES] as const).map((c) => <button key={c} className={`j-btn shrink-0 !py-1 !px-2 text-xs ${cat === c ? "!border-[var(--color-ember)] !text-[var(--color-ember)]" : ""}`} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
      </div>
    </div>

    {!groups.length && <p className="text-sm text-[var(--color-muted)]">No sounds match "{query}".</p>}
    {groups.map(({ c, list }) => <div key={c} className="space-y-2">
      <h4 className="text-sm font-semibold text-[var(--color-muted)]">{c} <span className="font-normal">({list.length})</span></h4>
      <div className="grid grid-cols-1 gap-2 @[18rem]:grid-cols-2 @xl:grid-cols-3 @4xl:grid-cols-4">{list.map((s) => {
        const on = playing.includes(s.id);
        const isLoading = loading.includes(s.id);
        const isFailed = failed.includes(s.id);
        return <div key={s.id} className={`j-card !p-2 flex flex-col gap-1 ${on ? "!border-[var(--color-ember)] shadow-[0_0_14px_rgba(255,106,0,.35)]" : ""} ${flash === s.id ? "scale-[.97]" : ""} transition-transform`}>
          <button className="flex items-center gap-2 text-left" onClick={() => press(s)} aria-pressed={s.kind === "loop" ? on : undefined} aria-busy={isLoading || undefined}>
            <span className={`text-2xl shrink-0 ${isLoading ? "animate-pulse" : ""}`} aria-hidden><Glyph g={s.emoji} /></span>
            <span className="flex-1 min-w-0"><span className="block font-semibold leading-tight line-clamp-2 break-words" title={s.label}><GlyphLabel text={s.label} /></span><span className={`block text-[10px] ${isFailed ? "text-[var(--color-blood,#c0392b)]" : "text-[var(--color-muted)]"}`}>{hint(s, on, isLoading, isFailed)}</span></span>
          </button>
          <input type="range" className="accent-[var(--color-ember)]" min={0} max={100} value={vol(s.id, s.kind)} aria-label={`${s.label} volume`} onChange={(e) => changeVolume(s.id, Number(e.target.value))}/>
        </div>;
      })}</div>
    </div>)}

    <details className="text-[11px] text-[var(--color-muted)]">
      <summary className="cursor-pointer">Where the sounds come from</summary>
      <p className="mt-2">Some sounds are made live in your browser. The recordings are all free to use (CC0, public domain) and load only when you tap them. Thanks to these creators:</p>
      <ul className="mt-1 list-disc pl-5 space-y-0.5">{credits.map((c) => <li key={c.url}><a className="underline" href={c.url} target="_blank" rel="noreferrer noopener">{c.title}</a> by {c.author} ({c.licence}, {c.source})</li>)}</ul>
    </details>
  </section>;
}

/** How many background sounds are playing now (for badges on other screens). */
export function useSoundsPlaying(): number {
  return useEngineState().playing.length;
}
