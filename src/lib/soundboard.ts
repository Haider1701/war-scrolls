/**
 * DM soundboard. Two kinds of sound:
 * - made live in the browser with the Web Audio API (noise, filters and tones), and
 * - short recordings in /sounds (all CC0 or public domain, credited in soundLibrary.ts
 *   and public/sounds/CREDITS.md). Recordings load only when tapped, then stay cached.
 * Sounds play on the DM's own device; share them through your speakers or voice chat.
 */
import { FILE_SOUNDS } from "./soundLibrary";

export type SoundKind = "loop" | "once";
export type SoundCategory =
  | "Ambience"
  | "Monsters"
  | "Battle"
  | "Magic"
  | "People & places"
  | "Music";
export const CATEGORIES: SoundCategory[] = [
  "Ambience",
  "Monsters",
  "Battle",
  "Magic",
  "People & places",
  "Music",
];
export type Credit = {
  title: string;
  author: string;
  source: string;
  url: string;
  licence: "CC0" | "Public domain";
};
export type SoundDef = {
  id: string;
  label: string;
  emoji: string;
  kind: SoundKind;
  category: SoundCategory;
  /** Extra words the search box matches. */
  tags?: string[];
  /** Recorded files (one is picked at random for one-shots). No files = made live in the browser. */
  files?: string[];
  /** Long music: streamed instead of loaded whole, so phones don't run out of memory. */
  stream?: boolean;
  credit?: Credit[];
};

export const SYNTH_SOUNDS: SoundDef[] = [
  {
    id: "rain",
    label: "Rain",
    emoji: "🌧️",
    kind: "loop",
    category: "Ambience",
    tags: ["weather", "storm", "wet"],
  },
  {
    id: "storm",
    label: "Storm wind",
    emoji: "🌬️",
    kind: "loop",
    category: "Ambience",
    tags: ["weather", "wind", "blizzard"],
  },
  {
    id: "fire",
    label: "Campfire",
    emoji: "🔥",
    kind: "loop",
    category: "Ambience",
    tags: ["camp", "fireplace", "crackle"],
  },
  {
    id: "tavern",
    label: "Tavern hum",
    emoji: "🍺",
    kind: "loop",
    category: "People & places",
    tags: ["inn", "crowd", "town"],
  },
  {
    id: "dungeon",
    label: "Dungeon drips",
    emoji: "💧",
    kind: "loop",
    category: "Ambience",
    tags: ["cave", "water", "underground"],
  },
  {
    id: "waves",
    label: "Soft waves",
    emoji: "🌊",
    kind: "loop",
    category: "Ambience",
    tags: ["sea", "beach", "ship", "coast"],
  },
  {
    id: "drone",
    label: "Eerie drone",
    emoji: "👻",
    kind: "loop",
    category: "Ambience",
    tags: ["horror", "creepy", "tension", "undead"],
  },
  {
    id: "drums",
    label: "Drum beat",
    emoji: "🥁",
    kind: "loop",
    category: "Battle",
    tags: ["march", "army", "orc", "music"],
  },
  {
    id: "clash",
    label: "Sword clash",
    emoji: "⚔️",
    kind: "once",
    category: "Battle",
    tags: ["melee", "metal", "blade"],
  },
  {
    id: "arrow",
    label: "Arrow",
    emoji: "🏹",
    kind: "once",
    category: "Battle",
    tags: ["bow", "ranged", "whoosh"],
  },
  {
    id: "roar",
    label: "Simple roar",
    emoji: "🐉",
    kind: "once",
    category: "Monsters",
    tags: ["beast", "growl"],
  },
  {
    id: "thunder",
    label: "Thunder",
    emoji: "⛈️",
    kind: "once",
    category: "Magic",
    tags: ["weather", "lightning", "storm"],
  },
  {
    id: "spell",
    label: "Spell cast",
    emoji: "✨",
    kind: "once",
    category: "Magic",
    tags: ["magic", "chime", "heal"],
  },
  {
    id: "coins",
    label: "Coins",
    emoji: "🪙",
    kind: "once",
    category: "People & places",
    tags: ["gold", "loot", "shop", "money"],
  },
  {
    id: "bell",
    label: "Bell toll",
    emoji: "🔔",
    kind: "once",
    category: "People & places",
    tags: ["church", "temple", "town", "alarm"],
  },
  {
    id: "door",
    label: "Door knock",
    emoji: "🚪",
    kind: "once",
    category: "People & places",
    tags: ["knock", "house"],
  },
];

export const SOUNDS: SoundDef[] = [...SYNTH_SOUNDS, ...FILE_SOUNDS];

/** Ready-made mixes: one tap starts several background sounds together. */
export type Scene = {
  id: string;
  label: string;
  emoji: string;
  sounds: { id: string; volume: number }[];
};
export const SCENES: Scene[] = [
  {
    id: "tavern-night",
    label: "Tavern night",
    emoji: "🍺",
    sounds: [
      { id: "tavern", volume: 55 },
      { id: "hearth", volume: 45 },
      { id: "music-inn", volume: 40 },
    ],
  },
  {
    id: "dungeon-crawl",
    label: "Dungeon crawl",
    emoji: "🕯️",
    sounds: [
      { id: "dungeon-air", volume: 60 },
      { id: "drips", volume: 40 },
    ],
  },
  {
    id: "battle",
    label: "Battle",
    emoji: "⚔️",
    sounds: [
      { id: "army-shout", volume: 55 },
      { id: "war-drums-rec", volume: 60 },
      { id: "music-battle", volume: 45 },
    ],
  },
  {
    id: "haunted-crypt",
    label: "Haunted crypt",
    emoji: "👻",
    sounds: [
      { id: "haunted", volume: 60 },
      { id: "dread", volume: 45 },
    ],
  },
  {
    id: "forest-camp",
    label: "Forest camp",
    emoji: "🏕️",
    sounds: [
      { id: "crickets", volume: 50 },
      { id: "fire", volume: 50 },
      { id: "music-flute", volume: 35 },
    ],
  },
  {
    id: "market-day",
    label: "Market day",
    emoji: "🛒",
    sounds: [
      { id: "market", volume: 60 },
      { id: "music-fair", volume: 35 },
    ],
  },
  {
    id: "storm-at-sea",
    label: "Storm at sea",
    emoji: "⛵",
    sounds: [
      { id: "sea-waves", volume: 65 },
      { id: "rain-rec", volume: 55 },
      { id: "wind-rec", volume: 45 },
    ],
  },
  {
    id: "swamp-trek",
    label: "Swamp trek",
    emoji: "🐸",
    sounds: [
      { id: "swamp", volume: 60 },
      { id: "birds", volume: 25 },
    ],
  },
];

/** Search by name, category or tag words. All words must match. */
export function matchesSearch(s: SoundDef, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [s.label, s.category, ...(s.tags ?? [])].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

export const SOUND_IDS = new Set(SOUNDS.map((s) => s.id));

/** Slider 0–100 to gain; a curve so the low end isn't all silence. */
export function sliderToGain(v: number): number {
  const x = Math.min(100, Math.max(0, Number(v) || 0)) / 100;
  return Math.round(x * x * 1000) / 1000;
}

/** Simple seeded random numbers, so patterns can be tested. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Times (seconds from now) for random events in the next window, at about `perSecond`. */
export function randomTimes(windowSec: number, perSecond: number, rand: () => number): number[] {
  const out: number[] = [];
  let t = 0;
  if (perSecond <= 0) return out;
  for (;;) {
    t += -Math.log(1 - Math.min(0.999999, rand())) / perSecond;
    if (t >= windowSec) break;
    out.push(Math.round(t * 1000) / 1000);
  }
  return out;
}

/** War drum hits in one bar (seconds), a steady "boom, boom, ba-boom" at the given tempo. */
export function drumBar(bpm: number): { at: number; strong: boolean }[] {
  const beat = 60 / Math.min(200, Math.max(40, bpm));
  return [
    { at: 0, strong: true },
    { at: beat, strong: false },
    { at: beat * 2, strong: true },
    { at: beat * 2.5, strong: false },
    { at: beat * 3, strong: false },
  ].map((h) => ({ ...h, at: Math.round(h.at * 1000) / 1000 }));
}

// ---------------------------------------------------------------------------
// Engine (browser only). Uses a minimal slice of the Web Audio API so it can be
// tested with a fake context.

type Ctx = AudioContext;
type Stop = () => void;

export type EngineOptions = {
  /** Every sound the engine may play (defaults to SOUNDS). */
  sounds?: SoundDef[];
  /** Fetch and decode a recording. Default: fetch + decodeAudioData. */
  load?: (url: string) => Promise<AudioBuffer>;
  /** Make an <audio> element for streamed music. Default: new Audio(url). */
  makeAudio?: (url: string) => HTMLAudioElement;
  /** Called when a recording finishes loading or fails, so the screen can update. */
  onChange?: () => void;
  /** How many decoded recordings to keep in memory (older ones are dropped). */
  cacheSize?: number;
};

type Loop = { gain: GainNode; stop: Stop; loading: boolean };

export class SoundEngine {
  private ctx: Ctx;
  private master: GainNode;
  private noise: AudioBuffer | null = null;
  private loops = new Map<string, Loop>();
  private rand = rng(Date.now());
  private defs: Map<string, SoundDef>;
  private loadFile: (url: string) => Promise<AudioBuffer>;
  private makeAudio: (url: string) => HTMLAudioElement;
  private onChange: () => void;
  private cacheSize: number;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private oneShots = new Set<string>();
  /** Sounds that failed to load last time they were tapped. */
  readonly failed = new Set<string>();

  constructor(ctx: Ctx, opts: EngineOptions = {}) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);
    this.defs = new Map((opts.sounds ?? SOUNDS).map((s) => [s.id, s]));
    this.loadFile =
      opts.load ??
      ((url) =>
        fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`Couldn't load ${url}`);
            return r.arrayBuffer();
          })
          .then(
            (data) =>
              new Promise<AudioBuffer>((res, rej) => {
                // Callback form, so older Safari works too.
                const p = this.ctx.decodeAudioData(data, res, rej) as unknown as
                  | Promise<AudioBuffer>
                  | undefined;
                p?.catch?.(rej);
              }),
          ));
    this.makeAudio =
      opts.makeAudio ??
      ((url) => {
        const a = new Audio(url);
        a.preload = "auto";
        return a;
      });
    this.onChange = opts.onChange ?? (() => {});
    this.cacheSize = opts.cacheSize ?? 24;
  }

  /** Background sounds that are on (including ones still loading). */
  get playing(): string[] {
    return [...this.loops.keys()];
  }
  /** Sounds still downloading. */
  get loading(): string[] {
    return [...this.loops.entries()]
      .filter(([, l]) => l.loading)
      .map(([id]) => id)
      .concat([...this.oneShots]);
  }

  setMaster(v: number) {
    this.master.gain.value = sliderToGain(v);
  }

  setVolume(id: string, v: number) {
    const loop = this.loops.get(id);
    if (loop) loop.gain.gain.value = sliderToGain(v);
  }

  isPlaying(id: string) {
    return this.loops.has(id);
  }

  /** Start a loop, or stop it if it's already on. Returns true when now playing. */
  toggle(id: string, volume = 70): boolean {
    if (this.loops.has(id)) {
      this.stop(id);
      return false;
    }
    return this.start(id, volume);
  }

  /** Start a loop if it isn't on yet. Returns true when playing. */
  start(id: string, volume = 70): boolean {
    if (this.loops.has(id)) {
      this.setVolume(id, volume);
      return true;
    }
    const def = this.defs.get(id);
    if (!def || def.kind !== "loop") return false;
    void this.ctx.resume?.();
    this.failed.delete(id);
    const gain = this.ctx.createGain();
    gain.gain.value = sliderToGain(volume);
    gain.connect(this.master);
    if (!def.files?.length) {
      this.loops.set(id, { gain, stop: this.startLoop(id, gain), loading: false });
    } else if (def.stream) {
      this.loops.set(id, { gain, stop: this.startStream(id, def.files[0], gain), loading: false });
    } else {
      const entry: Loop = { gain, stop: () => {}, loading: true };
      this.loops.set(id, entry);
      this.buffer(def.files[0]).then(
        (buf) => {
          if (this.loops.get(id) !== entry) return; // stopped while loading
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.connect(gain);
          src.start();
          entry.stop = () => src.stop();
          entry.loading = false;
          this.onChange();
        },
        () => {
          if (this.loops.get(id) !== entry) return;
          this.loops.delete(id);
          try {
            gain.disconnect();
          } catch {
            /* fine */
          }
          this.failed.add(id);
          this.onChange();
        },
      );
    }
    return true;
  }

  stop(id: string) {
    const loop = this.loops.get(id);
    if (!loop) return;
    this.loops.delete(id);
    try {
      loop.stop();
    } catch {
      /* already stopped */
    }
    try {
      loop.gain.disconnect();
    } catch {
      /* fine */
    }
  }

  stopAll() {
    for (const id of [...this.loops.keys()]) this.stop(id);
  }

  /** Swap to a scene: stops other background sounds and starts the scene's. Returns the volumes used. */
  playScene(scene: Scene): Record<string, number> {
    const keep = new Set(scene.sounds.map((s) => s.id));
    for (const id of [...this.loops.keys()]) if (!keep.has(id)) this.stop(id);
    const vols: Record<string, number> = {};
    for (const s of scene.sounds) if (this.start(s.id, s.volume)) vols[s.id] = s.volume;
    return vols;
  }

  /** Play a one-shot sound effect. Sounds can overlap. */
  play(id: string, volume = 80) {
    const def = this.defs.get(id);
    if (!def || def.kind !== "once") return;
    void this.ctx.resume?.();
    this.failed.delete(id);
    const gain = this.ctx.createGain();
    gain.gain.value = sliderToGain(volume);
    gain.connect(this.master);
    if (def.files?.length) {
      const file = def.files[Math.floor(this.rand() * def.files.length) % def.files.length];
      const known = this.buffers.has(file);
      if (!known) {
        this.oneShots.add(id);
      }
      this.buffer(file).then(
        (buf) => {
          if (!known) {
            this.oneShots.delete(id);
            this.onChange();
          }
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          // A touch of pitch change so repeated hits don't sound identical.
          if (src.playbackRate) src.playbackRate.value = 0.94 + this.rand() * 0.12;
          src.connect(gain);
          src.start();
          src.onended = () => {
            try {
              gain.disconnect();
            } catch {
              /* fine */
            }
          };
        },
        () => {
          this.oneShots.delete(id);
          this.failed.add(id);
          try {
            gain.disconnect();
          } catch {
            /* fine */
          }
          this.onChange();
        },
      );
      return;
    }
    const t = this.ctx.currentTime + 0.02;
    const fx: Record<string, () => void> = {
      clash: () => {
        this.metal(gain, t, [1180, 1730, 2650, 3420], 0.9);
        this.metal(gain, t + 0.09, [990, 1560, 2380], 0.5);
        this.burst(gain, t, 0.05, 6000, 0.5);
      },
      arrow: () => this.sweep(gain, t, 0.35, 2500, 600, 0.6),
      roar: () => {
        this.tone(gain, t, 1.6, "sawtooth", 95, 55, 0.5, 900);
        this.burst(gain, t, 1.5, 700, 0.6);
      },
      thunder: () => {
        this.burst(gain, t, 0.15, 4000, 0.8);
        this.burst(gain, t + 0.1, 3.2, 260, 1);
      },
      spell: () =>
        [0, 4, 7, 12, 16].forEach((semi, i) =>
          this.tone(
            gain,
            t + i * 0.07,
            0.9,
            "sine",
            523 * 2 ** (semi / 12),
            523 * 2 ** (semi / 12) * 1.01,
            0.18,
          ),
        ),
      coins: () => {
        for (let i = 0; i < 7; i++)
          this.metal(
            gain,
            t + i * 0.045 + this.rand() * 0.03,
            [3200 + this.rand() * 1500, 5100 + this.rand() * 900],
            0.25,
            0.25,
          );
      },
      bell: () => this.metal(gain, t, [220, 440, 541, 663, 880], 0.7, 4),
      door: () =>
        [0, 0.22, 0.44].forEach((d) => {
          this.tone(gain, t + d, 0.12, "triangle", 140, 90, 0.8);
          this.burst(gain, t + d, 0.05, 1200, 0.4);
        }),
    };
    fx[id]?.();
    setTimeout(() => {
      try {
        gain.disconnect();
      } catch {
        /* fine */
      }
    }, 6000);
  }

  /** Load (once) and keep a decoded recording; drops the oldest when the cache is full. */
  private buffer(url: string): Promise<AudioBuffer> {
    const hit = this.buffers.get(url);
    if (hit) {
      this.buffers.delete(url);
      this.buffers.set(url, hit);
      return hit;
    }
    const p = this.loadFile(url);
    this.buffers.set(url, p);
    p.catch(() => {
      if (this.buffers.get(url) === p) this.buffers.delete(url);
    });
    while (this.buffers.size > this.cacheSize)
      this.buffers.delete(this.buffers.keys().next().value as string);
    return p;
  }

  /** Long music plays from an <audio> element routed through the volume controls. */
  private startStream(id: string, url: string, out: GainNode): Stop {
    const audio = this.makeAudio(url);
    audio.loop = true;
    let node: MediaElementAudioSourceNode | null = null;
    try {
      node = this.ctx.createMediaElementSource(audio);
      node.connect(out);
    } catch {
      node = null;
    }
    const p = audio.play();
    p?.catch?.(() => {
      if (this.loops.has(id)) {
        this.stop(id);
        this.failed.add(id);
        this.onChange();
      }
    });
    return () => {
      audio.pause();
      try {
        node?.disconnect();
      } catch {
        /* fine */
      }
      audio.removeAttribute("src");
      audio.load?.();
    };
  }

  // ---- building blocks ----
  private noiseBuffer(): AudioBuffer {
    if (this.noise) return this.noise;
    const len = Math.floor(this.ctx.sampleRate * 2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = this.rand() * 2 - 1;
    this.noise = buf;
    return buf;
  }

  private noiseSource(loop: boolean): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = loop;
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** Short filtered noise hit with a fast fade. */
  private burst(out: AudioNode, t: number, dur: number, freq: number, level: number) {
    const src = this.noiseSource(true);
    const f = this.filter("lowpass", freq);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private sweep(out: AudioNode, t: number, dur: number, from: number, to: number, level: number) {
    const src = this.noiseSource(true);
    const f = this.filter("bandpass", from, 4);
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private tone(
    out: AudioNode,
    t: number,
    dur: number,
    type: OscillatorType,
    from: number,
    to: number,
    level: number,
    lowpass?: number,
  ) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.05, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    if (lowpass) {
      const f = this.filter("lowpass", lowpass);
      osc.connect(f);
      f.connect(g);
    } else osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Bell-like ring: several out-of-tune partials that fade. */
  private metal(out: AudioNode, t: number, partials: number[], level: number, dur = 0.8) {
    partials.forEach((freq, i) =>
      this.tone(out, t, dur * (1 - i * 0.12), "sine", freq, freq * 0.998, level / (i + 1.5)),
    );
  }

  /** Runs `tick` every `everyMs` until stopped; returns the stopper. */
  private every(everyMs: number, tick: () => void): Stop {
    tick();
    const id = setInterval(tick, everyMs);
    return () => clearInterval(id);
  }

  private startLoop(id: string, out: GainNode): Stop {
    const stops: Stop[] = [];
    const bed = (type: BiquadFilterType, freq: number, level: number, q = 0.7) => {
      const src = this.noiseSource(true);
      const f = this.filter(type, freq, q);
      const g = this.ctx.createGain();
      g.gain.value = level;
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start();
      stops.push(() => src.stop());
      return { src, f, g };
    };
    const lfo = (target: AudioParam, rate: number, depth: number) => {
      const osc = this.ctx.createOscillator();
      osc.frequency.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = depth;
      osc.connect(g);
      g.connect(target);
      osc.start();
      stops.push(() => osc.stop());
    };
    const scheduleRandom = (perSecond: number, hit: (at: number) => void) => {
      stops.push(
        this.every(1000, () => {
          const now = this.ctx.currentTime;
          randomTimes(1, perSecond, this.rand).forEach((dt) => hit(now + 0.05 + dt));
        }),
      );
    };

    switch (id) {
      case "rain":
        bed("highpass", 900, 0.35);
        bed("lowpass", 500, 0.25);
        scheduleRandom(18, (at) => this.burst(out, at, 0.03, 5000, 0.08));
        break;
      case "storm": {
        const w = bed("bandpass", 400, 0.6, 1.2);
        lfo(w.f.frequency, 0.13, 250);
        lfo(w.g.gain, 0.07, 0.3);
        break;
      }
      case "fire":
        bed("lowpass", 300, 0.25);
        scheduleRandom(9, (at) =>
          this.burst(
            out,
            at,
            0.02 + this.rand() * 0.04,
            2500 + this.rand() * 3000,
            0.25 + this.rand() * 0.3,
          ),
        );
        break;
      case "tavern": {
        const a = bed("bandpass", 450, 0.35, 1.5);
        lfo(a.g.gain, 0.9, 0.15);
        const b = bed("bandpass", 900, 0.2, 2);
        lfo(b.g.gain, 1.7, 0.1);
        scheduleRandom(0.6, (at) =>
          this.metal(out, at, [2400 + this.rand() * 800, 3900], 0.12, 0.35),
        );
        break;
      }
      case "dungeon":
        bed("lowpass", 160, 0.25);
        scheduleRandom(0.8, (at) => {
          const f = 900 + this.rand() * 900;
          this.tone(out, at, 0.25, "sine", f, f * 1.6, 0.25);
        });
        break;
      case "waves": {
        const w = bed("lowpass", 700, 0.5);
        lfo(w.g.gain, 0.11, 0.45);
        lfo(w.f.frequency, 0.11, 400);
        break;
      }
      case "drone": {
        [55, 82.4, 110.5].forEach((f, i) => {
          const osc = this.ctx.createOscillator();
          osc.type = i === 0 ? "sawtooth" : "sine";
          osc.frequency.value = f;
          const flt = this.filter("lowpass", 400);
          const g = this.ctx.createGain();
          g.gain.value = 0.12;
          osc.connect(flt);
          flt.connect(g);
          g.connect(out);
          osc.start();
          lfo(osc.frequency, 0.05 + i * 0.03, 1.5);
          stops.push(() => osc.stop());
        });
        break;
      }
      case "drums": {
        const barSec = (60 / 92) * 4;
        stops.push(
          this.every(barSec * 1000, () => {
            const now = this.ctx.currentTime + 0.05;
            drumBar(92).forEach((h) => {
              this.tone(
                out,
                now + h.at,
                0.45,
                "sine",
                h.strong ? 110 : 150,
                45,
                h.strong ? 0.9 : 0.5,
              );
              this.burst(out, now + h.at, 0.06, 900, h.strong ? 0.35 : 0.2);
            });
          }),
        );
        break;
      }
    }
    return () =>
      stops.forEach((s) => {
        try {
          s();
        } catch {
          /* fine */
        }
      });
  }
}
