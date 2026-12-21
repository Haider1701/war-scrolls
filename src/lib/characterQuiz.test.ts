import { describe, expect, test } from "vitest";
import { QUIZ, rankClasses, suggestClasses } from "./characterQuiz";
import { CLASS_TEMPLATES, RACE_TEMPLATES, BACKGROUND_TEMPLATES } from "./characterRules";

describe("character quiz", () => {
  test("no picks until every question is answered", () => {
    expect(suggestClasses({ fight: "front" })).toEqual([]);
  });
  test("magic from books points to the wizard", () => {
    const r = suggestClasses({
      fight: "back",
      power: "books",
      outside: "puzzle",
      choices: "lots",
      mood: "calm",
    });
    expect(r[0].template.name).toBe("Wizard");
    expect(r).toHaveLength(3);
  });
  test("front line plus faith points to the paladin", () => {
    const r = suggestClasses({
      fight: "front",
      power: "faith",
      outside: "protect",
      choices: "some",
      mood: "noble",
    });
    expect(r[0].template.name).toBe("Paladin");
  });
  test("sneaking points to the rogue", () => {
    expect(
      suggestClasses({
        fight: "sneak",
        power: "training",
        outside: "locks",
        choices: "some",
        mood: "dark",
      })[0].template.name,
    ).toBe("Rogue");
  });
  test("every answer gives points only to real classes", () => {
    for (const q of QUIZ)
      for (const o of q.options)
        for (const c of Object.keys(o.points)) expect(CLASS_TEMPLATES[c]).toBeDefined();
  });
  test("every class can come out on top", () => {
    const winners = new Set<string>();
    const ids = QUIZ.map((q) => q.options.map((o) => o.id));
    const walk = (i: number, acc: Record<string, string>) => {
      if (i === QUIZ.length) {
        winners.add(rankClasses(acc)[0].template.name);
        return;
      }
      for (const id of ids[i]) walk(i + 1, { ...acc, [QUIZ[i].id]: id });
    };
    walk(0, {});
    expect(winners.size).toBe(Object.keys(CLASS_TEMPLATES).length);
  });
  test("each class suggests a race and background we have rules for", () => {
    for (const t of Object.values(CLASS_TEMPLATES)) {
      expect(RACE_TEMPLATES[t.race]).toBeDefined();
      expect(BACKGROUND_TEMPLATES[t.background]).toBeDefined();
    }
  });
});
