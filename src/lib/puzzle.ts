/** Puzzle handouts: answers are checked on the server; this mirrors its tidy-up so the DM sees what counts. */
export type PuzzleKind = "answer" | "code";
export type PuzzleDraft = {
  enabled: boolean;
  kind: PuzzleKind;
  answers: string;
  hint: string;
  unlocks: string;
};
export const EMPTY_PUZZLE: PuzzleDraft = {
  enabled: false,
  kind: "answer",
  answers: "",
  hint: "",
  unlocks: "",
};

/** Same as the server's puzzle_norm: lower case, no punctuation, single spaces. */
export function puzzleNorm(text: string): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** One answer per line; blank and duplicate lines dropped, at most 10. */
export function parseAnswers(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of (text ?? "").split(/\r?\n/)) {
    const raw = line.trim().slice(0, 200);
    const key = puzzleNorm(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(raw);
    if (out.length >= 10) break;
  }
  return out;
}

/** A code lock takes digits only. */
export function cleanCode(text: string, max = 12): string {
  return (text ?? "").replace(/\D/g, "").slice(0, max);
}

export function puzzleProblem(d: PuzzleDraft): string {
  if (!d.enabled) return "";
  const answers = parseAnswers(d.answers);
  if (!answers.length) return "Add at least one answer.";
  if (d.kind === "code") {
    if (answers.length > 1) return "A code lock has one code.";
    if (!/^\d{1,12}$/.test(answers[0])) return "A code is 1 to 12 digits.";
  }
  if (d.hint.length > 500) return "Keep the hint under 500 letters.";
  return "";
}
