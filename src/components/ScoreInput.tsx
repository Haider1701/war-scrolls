import { useEffect, useState } from "react";
import { clampInt, scoreKeystroke } from "@/lib/abilityScores";

/**
 * A number box for an ability score that can never hold a value outside [min, max].
 * Typing past the top snaps to the top at once (so "3" then "0" can't make 30).
 * A value below the bottom is allowed while typing ("1" on the way to "14")
 * and fixed when the box loses focus or on Enter.
 */
export function ScoreInput({ value, min, max, onCommit, className = "j-num", ariaLabel, disabled }: {
  value: number;
  min: number;
  max: number;
  onCommit: (v: number) => void;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);

  function commit(raw: string) {
    const v = clampInt(raw, min, max, value);
    setDraft(String(v));
    if (v !== value) onCommit(v);
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={2}
      className={className}
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft}
      onChange={(e) => {
        const { draft: next, commit: v } = scoreKeystroke(e.target.value, min, max);
        setDraft(next);
        if (v !== null && v !== value) onCommit(v);
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    />
  );
}
