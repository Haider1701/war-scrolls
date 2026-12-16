import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FIELD_HELP, type HelpEntry, type HelpKey } from "@/lib/fieldHelp";

/**
 * A small "?" next to a sheet field. Tap (or click) it to read what the field
 * means in plain words. It never rolls dice or changes anything underneath it.
 */
export function HelpTip({ k, entry, className = "" }: { k?: HelpKey; entry?: HelpEntry; className?: string }) {
  const help: HelpEntry | null = entry ?? (k ? FIELD_HELP[k] : null);
  if (!help) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`j-help-tip ${className}`}
          aria-label={`What is ${help.title}?`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          ?
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="j-help-pop z-[130] w-72 normal-case tracking-normal text-left"
        side="top"
        collisionPadding={12}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="j-h text-base mb-1">{help.title}</div>
        <p className="text-sm leading-snug">{help.text}</p>
        {help.example && <p className="text-xs italic mt-2 text-[var(--color-muted)]">{help.example}</p>}
      </PopoverContent>
    </Popover>
  );
}
