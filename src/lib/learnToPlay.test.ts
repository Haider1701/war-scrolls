import { describe, expect, it } from "vitest";
import {
  damageTotal,
  halfDamage,
  LESSONS,
  markDone,
  pickWithMode,
  QUIZ,
  quizScore,
  readDone,
  resolveAttack,
  resolveCheck,
} from "./learnToPlay";

describe("learn to play rules", () => {
  it("checks meet or beat the DC", () => {
    expect(resolveCheck(10, 2, 12)).toEqual({ total: 12, success: true });
    expect(resolveCheck(9, 2, 12).success).toBe(false);
  });
  it("attacks: natural 20 always crits, natural 1 always misses", () => {
    expect(resolveAttack(20, -10, 30)).toMatchObject({ hit: true, crit: true });
    expect(resolveAttack(1, 30, 5)).toMatchObject({ hit: false, autoMiss: true });
    expect(resolveAttack(10, 5, 15)).toMatchObject({ hit: true, crit: false, total: 15 });
    expect(resolveAttack(9, 5, 15).hit).toBe(false);
  });
  it("adds damage, halves it, and picks dice", () => {
    expect(damageTotal([4, 6], 3)).toBe(13);
    expect(damageTotal([1], -3)).toBe(0);
    expect(halfDamage(7)).toBe(3);
    expect(pickWithMode(4, 17, "adv")).toBe(17);
    expect(pickWithMode(4, 17, "dis")).toBe(4);
  });
  it("scores the quiz", () => {
    expect(quizScore(QUIZ.map((q) => q.answer))).toBe(QUIZ.length);
    expect(quizScore(QUIZ.map(() => null))).toBe(0);
    QUIZ.forEach((q) => expect(q.answer).toBeLessThan(q.options.length));
  });
  it("remembers finished lessons and ignores junk", () => {
    const mem: Record<string, string> = {};
    const store = {
      getItem: (k: string) => mem[k] ?? null,
      setItem: (k: string, v: string) => {
        mem[k] = v;
      },
    };
    expect(readDone(store)).toEqual([]);
    markDone("d20", store);
    expect(markDone("d20", store)).toEqual(["d20"]);
    mem["ember:learn:done"] = '["attack","nope"]';
    expect(readDone(store)).toEqual(["attack"]);
    mem["ember:learn:done"] = "{bad";
    expect(readDone(store)).toEqual([]);
    expect(LESSONS.length).toBe(6);
  });
});
