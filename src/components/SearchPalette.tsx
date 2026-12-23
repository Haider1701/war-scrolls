import { useEffect, useMemo, useRef, useState } from "react";
import { KIND_LABELS, searchRecords, type SearchHit, type SearchRecord } from "@/lib/search";
import { SearchIcon } from "lucide-react";

/**
 * A search box over the journal. Arrow keys move through results, Enter
 * opens one, Escape closes. Records are loaded each time it opens, so
 * results are never stale.
 */
export function SearchPalette({
  open, onClose, load, onPick, label = "Search", placeholder = "Search…", emptyHint,
}: {
  open: boolean;
  onClose: () => void;
  load: () => Promise<SearchRecord[]>;
  onPick: (hit: SearchHit) => void;
  label?: string;
  placeholder?: string;
  emptyHint?: string;
}) {
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<SearchRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery("");
    setActive(0);
    setRecords(null);
    setFailed(false);
    let alive = true;
    load()
      .then((r) => { if (alive) setRecords(r); })
      .catch(() => { if (alive) { setRecords([]); setFailed(true); } });
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      alive = false;
      window.clearTimeout(t);
      returnFocus.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const hits = useMemo(() => (records ? searchRecords(query, records) : []), [query, records]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  function pick(hit: SearchHit | undefined) {
    if (!hit) return;
    onClose();
    onPick(hit);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(hits[active]); }
    else if (e.key === "Tab") { e.preventDefault(); inputRef.current?.focus(); }
  }

  const listId = "search-results";
  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 p-3 pt-[10vh]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label={label} className="j-page w-full max-w-xl p-0 overflow-hidden shadow-2xl" onKeyDown={onKeyDown}>
        <div className="flex items-center gap-2 border-b border-[rgba(255,106,0,0.25)] px-4 py-3">
          <span aria-hidden="true"><SearchIcon aria-hidden="true" className="j-ico" /></span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label={label}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={hits[active] ? `search-hit-${active}` : undefined}
            className="flex-1 bg-transparent outline-none text-base text-[var(--color-ink)] placeholder:text-[var(--color-muted)]"
          />
          <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" onClick={onClose} aria-label="Close search">Esc</button>
        </div>
        <ul ref={listRef} id={listId} role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-2">
          {hits.map((h, i) => (
            <li
              key={`${h.kind}-${h.id}`}
              id={`search-hit-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(h)}
              className={`cursor-pointer rounded-lg px-3 py-2 ${i === active ? "bg-[rgba(255,106,0,0.15)]" : ""}`}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-widest text-[var(--color-muted)] w-16 shrink-0">{KIND_LABELS[h.kind]}</span>
                <span className="j-glow-text truncate">{h.title || "Untitled"}</span>
              </div>
              {h.snippet && <div className="text-xs text-[var(--color-muted)] mt-0.5 pl-[4.5rem] line-clamp-2">{h.snippet}</div>}
            </li>
          ))}
        </ul>
        <div className="px-4 pb-3 text-xs text-[var(--color-muted)]" role="status" aria-live="polite">
          {records === null
            ? "Gathering your pages…"
            : failed
              ? "Couldn't load everything to search. Check your connection and try again."
              : !query.trim()
                ? (emptyHint ?? "Type a name or a word.")
                : hits.length === 0
                  ? `Nothing found for "${query.trim()}".`
                  : `${hits.length} result${hits.length === 1 ? "" : "s"}. Use ↑ ↓ and Enter.`}
        </div>
      </div>
    </div>
  );
}
