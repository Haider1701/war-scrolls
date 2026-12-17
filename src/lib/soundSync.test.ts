import { afterEach, describe, expect, it } from "vitest";
import { cleanLoops, makePublisher, planLoops, sameLoops } from "./soundSync";
import { SOUNDS } from "./soundboard";
import {
  newAudioContext,
  preferPlaybackSession,
  resetAudioSessionForTests,
  voiceCallActive,
} from "./audioSession";

const loopId = SOUNDS.find((s) => s.kind === "loop")!.id;
const loopId2 = SOUNDS.filter((s) => s.kind === "loop")[1].id;

describe("cleanLoops", () => {
  it("keeps known sounds and clamps volumes", () => {
    expect(cleanLoops({ [loopId]: 150, [loopId2]: -3, "not-a-sound": 50 })).toEqual({
      [loopId]: 100,
      [loopId2]: 0,
    });
  });
  it("ignores bad shapes", () => {
    expect(cleanLoops(null)).toEqual({});
    expect(cleanLoops([1, 2])).toEqual({});
    expect(cleanLoops("rain")).toEqual({});
  });
  it("stops at 16 sounds", () => {
    const many = Object.fromEntries(SOUNDS.slice(0, 30).map((s) => [s.id, 50]));
    expect(Object.keys(cleanLoops(many))).toHaveLength(16);
  });
});

describe("planLoops", () => {
  it("starts new, stops gone and changes volumes", () => {
    const plan = planLoops(["rain", "fire"], { rain: 50, fire: 40 }, { rain: 70, tavern: 30 });
    expect(plan.stop).toEqual(["fire"]);
    expect(plan.start).toEqual([["tavern", 30]]);
    expect(plan.volume).toEqual([["rain", 70]]);
  });
  it("does nothing when it already matches", () => {
    expect(planLoops(["rain"], { rain: 50 }, { rain: 50 })).toEqual({
      start: [],
      stop: [],
      volume: [],
    });
  });
  it("compares boards", () => {
    expect(sameLoops({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameLoops({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameLoops({ a: 1 }, { a: 1, b: 1 })).toBe(false);
  });
});

describe("makePublisher", () => {
  it("sends background sounds once after a short pause, not for every slider step", async () => {
    const sent: any[] = [];
    const p = makePublisher(
      "c1",
      async (x) => {
        sent.push(x);
      },
      { delayMs: 20 },
    );
    p.loops({ rain: 10 });
    p.loops({ rain: 20 });
    p.loops({ rain: 30 });
    expect(sent).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 80));
    expect(sent).toEqual([{ campaign_id: "c1", loops: { rain: 30 } }]);
  });

  it("doesn't send the same board twice", async () => {
    const sent: any[] = [];
    const p = makePublisher("c1", async (x) => {
      sent.push(x);
    });
    p.loops({ rain: 30 });
    await p.flush();
    p.loops({ rain: 30 });
    await p.flush();
    p.loops({});
    await p.flush();
    expect(sent.map((s) => s.loops)).toEqual([{ rain: 30 }, {}]);
  });

  it("sends each one-shot right away with its own key", async () => {
    const sent: any[] = [];
    const p = makePublisher("c1", async (x) => {
      sent.push(x);
    });
    p.shot("clash", 80);
    p.shot("clash", 400);
    await Promise.resolve();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ campaign_id: "c1", shot_id: "clash", shot_volume: 80 });
    expect(sent[1].shot_volume).toBe(100);
    expect(sent[0].shot_key).toBeTruthy();
    expect(sent[0].shot_key).not.toBe(sent[1].shot_key);
    expect(sent[0]).not.toHaveProperty("loops");
  });

  it("reports a refused write", async () => {
    const errs: unknown[] = [];
    const p = makePublisher("c1", async () => ({ error: "denied" }), {
      onError: (e) => errs.push(e),
    });
    p.loops({ rain: 1 });
    await p.flush();
    expect(errs).toEqual(["denied"]);
  });
});

describe("audio session (iPhone silent switch)", () => {
  const nav = globalThis as any;
  afterEach(() => {
    resetAudioSessionForTests();
    delete nav.navigator;
    delete nav.window;
  });

  function withSession() {
    const s = { type: "auto" };
    Object.defineProperty(globalThis, "navigator", {
      value: { audioSession: s },
      configurable: true,
      writable: true,
    });
    return s;
  }

  it("asks for playback so sounds aren't muted by the silent switch", () => {
    const s = withSession();
    preferPlaybackSession();
    expect(s.type).toBe("playback");
  });

  it("gives the microphone its session during a voice call, and back after", () => {
    const s = withSession();
    preferPlaybackSession();
    voiceCallActive(true);
    expect(s.type).toBe("auto");
    preferPlaybackSession();
    expect(s.type).toBe("auto");
    voiceCallActive(false);
    expect(s.type).toBe("playback");
  });

  it("leaves the session alone when sounds never played", () => {
    const s = withSession();
    voiceCallActive(true);
    voiceCallActive(false);
    expect(s.type).toBe("auto");
  });

  it("returns null without Web Audio", () => {
    nav.window = {};
    expect(newAudioContext()).toBeNull();
  });
});
