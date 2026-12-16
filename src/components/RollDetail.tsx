import type { AbilityRoll } from "@/lib/abilityScores";

/** Six 4d6 rolls, each with its four dice and the dropped one struck through. */
export function RollDetail({ rolls }: { rolls: AbilityRoll[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Your six rolls">
      {rolls.map((r, i) => (
        <li key={i} className="j-chip text-sm"
          aria-label={`Roll ${i + 1}: ${r.total}, from ${r.dice.filter((_, j) => j !== r.dropped).join(", ")}, dropped ${r.dice[r.dropped]}`}>
          <span className="j-glow-text text-base">{r.total}</span>
          <span className="text-[var(--color-muted)] ml-1" aria-hidden>
            ({r.dice.map((d, j) => (
              <span key={j} className={j === r.dropped ? "line-through opacity-60" : ""}>{d}{j < r.dice.length - 1 ? " " : ""}</span>
            ))})
          </span>
        </li>
      ))}
    </ul>
  );
}
