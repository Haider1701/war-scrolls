/**
 * DM soundboard. Every sound is made live in the browser with the Web Audio API
 * (noise, filters and tones), so there are no audio files and nothing to license.
 * Sounds play on the DM's own device; share them through your speakers or voice chat.
 */
export type SoundKind = "loop" | "once";
export type SoundDef = { id: string; label: string; emoji: string; kind: SoundKind; group: "Ambience" | "Battle" | "Magic & events" };

export const SOUNDS: SoundDef[] = [
  { id: "rain", label: "Rain", emoji: "🌧️", kind: "loop", group: "Ambience" },
  { id: "storm", label: "Storm wind", emoji: "🌬️", kind: "loop", group: "Ambience" },
  { id: "fire", label: "Campfire", emoji: "🔥", kind: "loop", group: "Ambience" },
  { id: "tavern", label: "Tavern crowd", emoji: "🍺", kind: "loop", group: "Ambience" },
  { id: "dungeon", label: "Dungeon drips", emoji: "💧", kind: "loop", group: "Ambience" },
  { id: "waves", label: "Ocean waves", emoji: "🌊", kind: "loop", group: "Ambience" },
  { id: "drone", label: "Eerie drone", emoji: "👻", kind: "loop", group: "Ambience" },
  { id: "drums", label: "War drums", emoji: "🥁", kind: "loop", group: "Battle" },
  { id: "clash", label: "Sword clash", emoji: "⚔️", kind: "once", group: "Battle" },
  { id: "arrow", label: "Arrow", emoji: "🏹", kind: "once", group: "Battle" },
  { id: "roar", label: "Monster roar", emoji: "🐉", kind: "once", group: "Battle" },
  { id: "thunder", label: "Thunder", emoji: "⛈️", kind: "once", group: "Magic & events" },
  { id: "spell", label: "Spell cast", emoji: "✨", kind: "once", group: "Magic & events" },
  { id: "coins", label: "Coins", emoji: "🪙", kind: "once", group: "Magic & events" },
  { id: "bell", label: "Bell toll", emoji: "🔔", kind: "once", group: "Magic & events" },
  { id: "door", label: "Door knock", emoji: "🚪", kind: "once", group: "Magic & events" },
];

export const SOUND_IDS = new Set(SOUNDS.map((s) => s.id));

/** Slider 0–100 to gain; a curve so the low end isn't all silence. */
export function sliderToGain(v: number): number {
  const x = Math.min(100, Math.max(0, Number(v) || 0)) / 100;
  return Math.round(x * x * 1000) / 1000;
}

/** Simple seeded random numbers, so patterns can be tested. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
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
  return [{ at: 0, strong: true }, { at: beat, strong: false }, { at: beat * 2, strong: true }, { at: beat * 2.5, strong: false }, { at: beat * 3, strong: false }]
    .map((h) => ({ ...h, at: Math.round(h.at * 1000) / 1000 }));
}

// ---------------------------------------------------------------------------
// Engine (browser only). Uses a minimal slice of the Web Audio API so it can be
// tested with a fake context.

type Ctx = AudioContext;
type Stop = () => void;

export class SoundEngine {
  private ctx: Ctx;
  private master: GainNode;
  private noise: AudioBuffer | null = null;
  private loops = new Map<string, { gain: GainNode; stop: Stop }>();
  private rand = rng(Date.now());

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);
  }

  get playing(): string[] { return [...this.loops.keys()]; }

  setMaster(v: number) { this.master.gain.value = sliderToGain(v); }

  setVolume(id: string, v: number) {
    const loop = this.loops.get(id);
    if (loop) loop.gain.gain.value = sliderToGain(v);
  }

  isPlaying(id: string) { return this.loops.has(id); }

  /** Start a loop, or stop it if it's already on. Returns true when now playing. */
  toggle(id: string, volume = 70): boolean {
    if (this.loops.has(id)) { this.stop(id); return false; }
    const def = SOUNDS.find((s) => s.id === id);
    if (!def || def.kind !== "loop") return false;
    void this.ctx.resume?.();
    const gain = this.ctx.createGain();
    gain.gain.value = sliderToGain(volume);
    gain.connect(this.master);
    const stop = this.startLoop(id, gain);
    this.loops.set(id, { gain, stop });
    return true;
  }

  stop(id: string) {
    const loop = this.loops.get(id);
    if (!loop) return;
    this.loops.delete(id);
    try { loop.stop(); } catch { /* already stopped */ }
    try { loop.gain.disconnect(); } catch { /* fine */ }
  }

  stopAll() { for (const id of [...this.loops.keys()]) this.stop(id); }

  /** Play a one-shot sound effect. */
  play(id: string, volume = 80) {
    const def = SOUNDS.find((s) => s.id === id);
    if (!def || def.kind !== "once") return;
    void this.ctx.resume?.();
    const gain = this.ctx.createGain();
    gain.gain.value = sliderToGain(volume);
    gain.connect(this.master);
    const t = this.ctx.currentTime + 0.02;
    const fx: Record<string, () => void> = {
      clash: () => { this.metal(gain, t, [1180, 1730, 2650, 3420], 0.9); this.metal(gain, t + 0.09, [990, 1560, 2380], 0.5); this.burst(gain, t, 0.05, 6000, 0.5); },
      arrow: () => this.sweep(gain, t, 0.35, 2500, 600, 0.6),
      roar: () => { this.tone(gain, t, 1.6, "sawtooth", 95, 55, 0.5, 900); this.burst(gain, t, 1.5, 700, 0.6); },
      thunder: () => { this.burst(gain, t, 0.15, 4000, 0.8); this.burst(gain, t + 0.1, 3.2, 260, 1); },
      spell: () => [0, 4, 7, 12, 16].forEach((semi, i) => this.tone(gain, t + i * 0.07, 0.9, "sine", 523 * 2 ** (semi / 12), 523 * 2 ** (semi / 12) * 1.01, 0.18)),
      coins: () => { for (let i = 0; i < 7; i++) this.metal(gain, t + i * 0.045 + this.rand() * 0.03, [3200 + this.rand() * 1500, 5100 + this.rand() * 900], 0.25, 0.25); },
      bell: () => this.metal(gain, t, [220, 440, 541, 663, 880], 0.7, 4),
      door: () => [0, 0.22, 0.44].forEach((d) => { this.tone(gain, t + d, 0.12, "triangle", 140, 90, 0.8); this.burst(gain, t + d, 0.05, 1200, 0.4); }),
    };
    fx[id]?.();
    setTimeout(() => { try { gain.disconnect(); } catch { /* fine */ } }, 6000);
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
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }

  /** Short filtered noise hit with a fast fade. */
  private burst(out: AudioNode, t: number, dur: number, freq: number, level: number) {
    const src = this.noiseSource(true);
    const f = this.filter("lowpass", freq);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t); src.stop(t + dur + 0.05);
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
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t); src.stop(t + dur + 0.05);
  }

  private tone(out: AudioNode, t: number, dur: number, type: OscillatorType, from: number, to: number, level: number, lowpass?: number) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.05, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    if (lowpass) { const f = this.filter("lowpass", lowpass); osc.connect(f); f.connect(g); } else osc.connect(g);
    g.connect(out);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  /** Bell-like ring: several out-of-tune partials that fade. */
  private metal(out: AudioNode, t: number, partials: number[], level: number, dur = 0.8) {
    partials.forEach((freq, i) => this.tone(out, t, dur * (1 - i * 0.12), "sine", freq, freq * 0.998, level / (i + 1.5)));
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
      const g = this.ctx.createGain(); g.gain.value = level;
      src.connect(f); f.connect(g); g.connect(out); src.start();
      stops.push(() => src.stop());
      return { src, f, g };
    };
    const lfo = (target: AudioParam, rate: number, depth: number) => {
      const osc = this.ctx.createOscillator(); osc.frequency.value = rate;
      const g = this.ctx.createGain(); g.gain.value = depth;
      osc.connect(g); g.connect(target); osc.start();
      stops.push(() => osc.stop());
    };
    const scheduleRandom = (perSecond: number, hit: (at: number) => void) => {
      stops.push(this.every(1000, () => { const now = this.ctx.currentTime; randomTimes(1, perSecond, this.rand).forEach((dt) => hit(now + 0.05 + dt)); }));
    };

    switch (id) {
      case "rain": bed("highpass", 900, 0.35); bed("lowpass", 500, 0.25); scheduleRandom(18, (at) => this.burst(out, at, 0.03, 5000, 0.08)); break;
      case "storm": { const w = bed("bandpass", 400, 0.6, 1.2); lfo(w.f.frequency, 0.13, 250); lfo(w.g.gain, 0.07, 0.3); break; }
      case "fire": bed("lowpass", 300, 0.25); scheduleRandom(9, (at) => this.burst(out, at, 0.02 + this.rand() * 0.04, 2500 + this.rand() * 3000, 0.25 + this.rand() * 0.3)); break;
      case "tavern": {
        const a = bed("bandpass", 450, 0.35, 1.5); lfo(a.g.gain, 0.9, 0.15);
        const b = bed("bandpass", 900, 0.2, 2); lfo(b.g.gain, 1.7, 0.1);
        scheduleRandom(0.6, (at) => this.metal(out, at, [2400 + this.rand() * 800, 3900], 0.12, 0.35));
        break;
      }
      case "dungeon": bed("lowpass", 160, 0.25); scheduleRandom(0.8, (at) => { const f = 900 + this.rand() * 900; this.tone(out, at, 0.25, "sine", f, f * 1.6, 0.25); }); break;
      case "waves": { const w = bed("lowpass", 700, 0.5); lfo(w.g.gain, 0.11, 0.45); lfo(w.f.frequency, 0.11, 400); break; }
      case "drone": {
        [55, 82.4, 110.5].forEach((f, i) => {
          const osc = this.ctx.createOscillator(); osc.type = i === 0 ? "sawtooth" : "sine"; osc.frequency.value = f;
          const flt = this.filter("lowpass", 400); const g = this.ctx.createGain(); g.gain.value = 0.12;
          osc.connect(flt); flt.connect(g); g.connect(out); osc.start(); lfo(osc.frequency, 0.05 + i * 0.03, 1.5);
          stops.push(() => osc.stop());
        });
        break;
      }
      case "drums": {
        const barSec = 60 / 92 * 4;
        stops.push(this.every(barSec * 1000, () => {
          const now = this.ctx.currentTime + 0.05;
          drumBar(92).forEach((h) => { this.tone(out, now + h.at, 0.45, "sine", h.strong ? 110 : 150, 45, h.strong ? 0.9 : 0.5); this.burst(out, now + h.at, 0.06, 900, h.strong ? 0.35 : 0.2); });
        }));
        break;
      }
    }
    return () => stops.forEach((s) => { try { s(); } catch { /* fine */ } });
  }
}
