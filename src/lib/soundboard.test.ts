import { describe, expect, it } from "vitest";
import { drumBar, randomTimes, rng, SOUNDS, SoundEngine, sliderToGain } from "./soundboard";

/** Just enough of the Web Audio API to run the engine. */
function fakeContext() {
  const started: any[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = (extra: object = {}) => ({ connect() {}, disconnect() {}, ...extra });
  const source = () => { const n: any = node({ start() { started.push(n); n.running = true; }, stop() { n.running = false; }, frequency: param(), buffer: null, loop: false, type: "sine" }); return n; };
  const ctx: any = {
    currentTime: 0, sampleRate: 8000, destination: node(),
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param(), type: "lowpass" }),
    createOscillator: source,
    createBufferSource: source,
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    resume: async () => {},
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
    expect(sliderToGain(0)).toBe(0); expect(sliderToGain(100)).toBe(1); expect(sliderToGain(50)).toBe(0.25); expect(sliderToGain(500)).toBe(1);
  });
  it("makes random times inside the window", () => {
    const t = randomTimes(10, 5, rng(42));
    expect(t.length).toBeGreaterThan(20); expect(t.length).toBeLessThan(90);
    expect(t.every((x, i) => x < 10 && (i === 0 || x >= t[i - 1]))).toBe(true);
    expect(randomTimes(10, 0, rng(1))).toEqual([]);
  });
  it("builds a drum bar", () => {
    expect(drumBar(60).map((h) => h.at)).toEqual([0, 1, 2, 2.5, 3]);
  });
  it("starts and stops every loop and plays every effect without errors", () => {
    const { ctx, started } = fakeContext();
    const engine = new SoundEngine(ctx);
    for (const s of SOUNDS) {
      if (s.kind === "loop") { expect(engine.toggle(s.id)).toBe(true); expect(engine.isPlaying(s.id)).toBe(true); }
      else engine.play(s.id);
    }
    expect(engine.playing.length).toBe(SOUNDS.filter((s) => s.kind === "loop").length);
    engine.setVolume("rain", 30); engine.setMaster(80);
    expect(engine.toggle("rain")).toBe(false);
    engine.stopAll();
    expect(engine.playing).toEqual([]);
    // Every source has been stopped (loops by stopAll, effects by their own end time).
    expect(started.filter((n) => n.running).length).toBe(0);
    expect(engine.toggle("nope")).toBe(false);
  });
});
