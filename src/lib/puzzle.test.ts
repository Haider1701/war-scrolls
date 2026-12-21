import { describe, expect, it } from "vitest";
import { cleanCode, parseAnswers, puzzleNorm, puzzleProblem, EMPTY_PUZZLE } from "./puzzle";

describe("puzzle handouts", () => {
  it("compares answers without case, punctuation or extra spaces", () => {
    expect(puzzleNorm("  A Shadow! ")).toBe("a shadow");
    expect(puzzleNorm("the   KEY.")).toBe("the key");
    expect(puzzleNorm("Ébène")).toBe("ébène");
  });
  it("reads one answer per line and drops repeats", () => {
    expect(parseAnswers("Shadow\nshadow!\n\n A shadow ")).toEqual(["Shadow", "A shadow"]);
    expect(parseAnswers(Array.from({ length: 20 }, (_, i) => `a${i}`).join("\n"))).toHaveLength(10);
  });
  it("keeps codes to digits", () => {
    expect(cleanCode("12-34 ab5")).toBe("12345");
  });
  it("says what's wrong before saving", () => {
    expect(puzzleProblem({ ...EMPTY_PUZZLE })).toBe("");
    expect(puzzleProblem({ ...EMPTY_PUZZLE, enabled: true })).toMatch(/at least one/);
    expect(puzzleProblem({ ...EMPTY_PUZZLE, enabled: true, kind: "code", answers: "12a" })).toMatch(
      /digits/,
    );
    expect(
      puzzleProblem({ ...EMPTY_PUZZLE, enabled: true, kind: "code", answers: "1\n2" }),
    ).toMatch(/one code/);
    expect(puzzleProblem({ ...EMPTY_PUZZLE, enabled: true, answers: "echo" })).toBe("");
  });
});
