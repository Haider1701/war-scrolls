import { describe, expect, it } from "vitest";
import { existsSync, statSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CATEGORIES,
  drumBar,
  matchesSearch,
  randomTimes,
  rng,
  SCENES,
  SOUNDS,
  SoundEngine,
  sliderToGain,
  SYNTH_SOUNDS,
  type SoundDef,
} from "./soundboard";

/** Just enough of the Web Audio API to run the engine. */
function fakeContext() {
  const started: any[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
  });
  const node = (extra: object = {}) => ({ connect() {}, disconnect() {}, ...extra });
  const source = () => {
    const n: any = node({
      start() {
        started.push(n);
        n.running = true;
      },
      stop() {
        n.running = false;
      },
      frequency: param(),
      buffer: null,
      loop: false,
      type: "sine",
    });
    return n;
  };
  const ctx: any = {
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param(), type: "lowpass" }),
    createOscillator: source,
    createBufferSource: source,
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    resume: async () => {},
    createMediaElementSource: () => node(),
  };
  return { ctx, started };
}

describe("soundboard", () => {
  it("has unique ids and both kinds", () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
    expect(SOUNDS.some((s) => s.kind === "loop")).toBe(true);
    expect(SOUNDS.some((s) => s.kind === "once")).toBe(true);
  });
  it("maps sliders to gain", () => {
    expect(sliderToGain(0)).toBe(0);
    expect(sliderToGain(100)).toBe(1);
    expect(sliderToGain(50)).toBe(0.25);
    expect(sliderToGain(500)).toBe(1);
  });
  it("makes random times inside the window", () => {
    const t = randomTimes(10, 5, rng(42));
    expect(t.length).toBeGreaterThan(20);
    expect(t.length).toBeLessThan(90);
    expect(t.every((x, i) => x < 10 && (i === 0 || x >= t[i - 1]))).toBe(true);
    expect(randomTimes(10, 0, rng(1))).toEqual([]);
  });
  it("builds a drum bar", () => {
    expect(drumBar(60).map((h) => h.at)).toEqual([0, 1, 2, 2.5, 3]);
  });
  it("starts and stops every loop and plays every effect without errors", () => {
    const { ctx, started } = fakeContext();
    const engine = new SoundEngine(ctx, { sounds: SYNTH_SOUNDS });
    for (const s of SYNTH_SOUNDS) {
      if (s.kind === "loop") {
        expect(engine.toggle(s.id)).toBe(true);
        expect(engine.isPlaying(s.id)).toBe(true);
      } else engine.play(s.id);
    }
    expect(engine.playing.length).toBe(SYNTH_SOUNDS.filter((s) => s.kind === "loop").length);
    engine.setVolume("rain", 30);
    engine.setMaster(80);
    expect(engine.toggle("rain")).toBe(false);
    engine.stopAll();
    expect(engine.playing).toEqual([]);
    // Every source has been stopped (loops by stopAll, effects by their own end time).
    expect(started.filter((n) => n.running).length).toBe(0);
    expect(engine.toggle("nope")).toBe(false);
  });

  const flush = () => new Promise((r) => setTimeout(r, 0));
  const loopDef: SoundDef = {
    id: "rec",
    label: "Rec",
    emoji: "🎧",
    kind: "loop",
    category: "Ambience",
    files: ["/sounds/a.mp3"],
  };
  const onceDef: SoundDef = {
    id: "hit",
    label: "Hit",
    emoji: "💥",
    kind: "once",
    category: "Battle",
    files: ["/sounds/b1.mp3", "/sounds/b2.mp3"],
  };
  const musicDef: SoundDef = {
    id: "song",
    label: "Song",
    emoji: "🎶",
    kind: "loop",
    category: "Music",
    files: ["/sounds/song.mp3"],
    stream: true,
  };

  it("loads a recorded loop on first tap, then plays it looping", async () => {
    const { ctx, started } = fakeContext();
    const loads: string[] = [];
    let changes = 0;
    const engine = new SoundEngine(ctx, {
      sounds: [loopDef],
      load: async (u) => {
        loads.push(u);
        return {} as AudioBuffer;
      },
      onChange: () => changes++,
    });
    expect(engine.toggle("rec")).toBe(true);
    expect(engine.loading).toEqual(["rec"]);
    await flush();
    expect(engine.loading).toEqual([]);
    expect(engine.isPlaying("rec")).toBe(true);
    expect(started.some((n) => n.loop && n.running)).toBe(true);
    expect(loads).toEqual(["/sounds/a.mp3"]);
    expect(changes).toBe(1);
    engine.toggle("rec");
    engine.toggle("rec");
    await flush();
    expect(loads.length).toBe(1); // cached
    engine.stopAll();
    expect(started.filter((n) => n.running).length).toBe(0);
  });

  it("doesn't start a loop that was stopped while loading", async () => {
    const { ctx, started } = fakeContext();
    let done!: (b: AudioBuffer) => void;
    const engine = new SoundEngine(ctx, {
      sounds: [loopDef],
      load: () =>
        new Promise((r) => {
          done = r;
        }),
    });
    engine.toggle("rec");
    engine.toggle("rec");
    done({} as AudioBuffer);
    await flush();
    expect(engine.playing).toEqual([]);
    expect(started.length).toBe(0);
  });

  it("marks a sound that fails to load and lets it be tried again", async () => {
    const { ctx } = fakeContext();
    let fail = true;
    const engine = new SoundEngine(ctx, {
      sounds: [loopDef, onceDef],
      load: async () => {
        if (fail) throw new Error("offline");
        return {} as AudioBuffer;
      },
    });
    engine.toggle("rec");
    engine.play("hit");
    await flush();
    expect(engine.playing).toEqual([]);
    expect([...engine.failed].sort()).toEqual(["hit", "rec"]);
    fail = false;
    engine.toggle("rec");
    await flush();
    expect(engine.isPlaying("rec")).toBe(true);
    expect(engine.failed.has("rec")).toBe(false);
  });

  it("plays one-shot recordings, picking a variant, and they can overlap", async () => {
    const { ctx, started } = fakeContext();
    const loads: string[] = [];
    const engine = new SoundEngine(ctx, {
      sounds: [onceDef],
      load: async (u) => {
        loads.push(u);
        return {} as AudioBuffer;
      },
    });
    for (let i = 0; i < 12; i++) engine.play("hit");
    await flush();
    expect(started.length).toBe(12);
    expect(new Set(loads).size).toBeLessThanOrEqual(2);
    expect(loads.every((u) => onceDef.files!.includes(u))).toBe(true);
  });

  it("drops the oldest recordings when the cache is full", async () => {
    const { ctx } = fakeContext();
    const many: SoundDef[] = Array.from({ length: 5 }, (_, i) => ({
      id: `s${i}`,
      label: `S${i}`,
      emoji: "x",
      kind: "once",
      category: "Battle",
      files: [`/sounds/${i}.mp3`],
    }));
    const loads: string[] = [];
    const engine = new SoundEngine(ctx, {
      sounds: many,
      cacheSize: 2,
      load: async (u) => {
        loads.push(u);
        return {} as AudioBuffer;
      },
    });
    for (const s of many) engine.play(s.id);
    await flush();
    engine.play("s4");
    engine.play("s0");
    await flush();
    expect(loads.filter((u) => u === "/sounds/4.mp3").length).toBe(1); // still cached
    expect(loads.filter((u) => u === "/sounds/0.mp3").length).toBe(2); // was dropped, loaded again
  });

  it("streams music and stops it cleanly", () => {
    const { ctx } = fakeContext();
    const audios: any[] = [];
    const engine = new SoundEngine(ctx, {
      sounds: [musicDef],
      makeAudio: (url) => {
        const a: any = {
          url,
          loop: false,
          paused: true,
          play() {
            a.paused = false;
            return Promise.resolve();
          },
          pause() {
            a.paused = true;
          },
          removeAttribute() {},
          load() {},
        };
        audios.push(a);
        return a;
      },
    });
    expect(engine.toggle("song")).toBe(true);
    expect(audios[0].url).toBe("/sounds/song.mp3");
    expect(audios[0].loop).toBe(true);
    expect(audios[0].paused).toBe(false);
    engine.toggle("song");
    expect(audios[0].paused).toBe(true);
    expect(engine.playing).toEqual([]);
  });

  it("plays a scene and swaps scenes", () => {
    const { ctx } = fakeContext();
    const engine = new SoundEngine(ctx, {
      load: () => new Promise(() => {}),
      makeAudio: () =>
        ({ play: () => Promise.resolve(), pause() {}, removeAttribute() {}, load() {} }) as any,
    });
    engine.toggle("thunder");
    engine.toggle("rain");
    const a = SCENES[0];
    const b = SCENES[1];
    engine.playScene(a);
    expect(engine.playing.sort()).toEqual(a.sounds.map((s) => s.id).sort());
    engine.playScene(b);
    expect(engine.playing.sort()).toEqual(b.sounds.map((s) => s.id).sort());
  });

  it("searches by name, category and tags", () => {
    const find = (q: string) => SOUNDS.filter((s) => matchesSearch(s, q)).map((s) => s.id);
    expect(find("")).toHaveLength(SOUNDS.length);
    expect(find("dragon")).toContain("dragon-roar");
    expect(find("FLUTE")).toEqual(expect.arrayContaining(["music-flute", "music-flutenist"]));
    expect(find("monsters undead")).toEqual(
      expect.arrayContaining(["zombie", "undead-moan", "bones"]),
    );
    expect(find("talking")).toContain("market");
    expect(find("zzzz")).toEqual([]);
  });

  it("has a catalogue that hangs together", () => {
    const ids = new Set(SOUNDS.map((s) => s.id));
    for (const c of CATEGORIES) expect(SOUNDS.some((s) => s.category === c)).toBe(true);
    for (const sc of SCENES)
      for (const s of sc.sounds) {
        expect(ids.has(s.id)).toBe(true);
        expect(SOUNDS.find((x) => x.id === s.id)!.kind).toBe("loop");
      }
    const labels = SOUNDS.map((s) => s.label.toLowerCase());
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("only uses recordings that exist, are small and are credited as free to use", () => {
    const root = resolve(__dirname, "../../public");
    const credits = readFileSync(resolve(root, "sounds/CREDITS.md"), "utf8");
    let total = 0;
    for (const s of SOUNDS.filter((x) => x.files?.length)) {
      expect(s.credit?.length, s.id).toBeGreaterThan(0);
      for (const c of s.credit!) {
        expect(["CC0", "Public domain"]).toContain(c.licence);
        expect(c.url).toMatch(/^https:\/\//);
        expect(credits).toContain(c.url);
      }
      for (const f of s.files!) {
        const p = resolve(root, "." + f);
        expect(existsSync(p), f).toBe(true);
        const size = statSync(p).size;
        total += size;
        expect(size, f).toBeLessThan(s.stream ? 1_100_000 : 350_000);
      }
    }
    expect(total).toBeLessThan(12_000_000);
  });
});
