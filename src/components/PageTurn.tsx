import { useEffect, useRef, useState, type ReactNode } from "react";
import { currentTurnStyle, type TurnStyle } from "@/lib/pageTurn";

/**
 * Plays a book page-turn when `pageKey` changes. Only the new page is
 * rendered: a plain paper leaf (no content inside) turns over on top of it,
 * so the effect stays cheap on phones. Uses transform and opacity only.
 */
export function PageTurn({
  pageKey, direction = "next", children, className = "",
}: {
  pageKey: string;
  direction?: "next" | "prev";
  children: ReactNode;
  className?: string;
}) {
  const [style, setStyle] = useState<TurnStyle>("off");
  const [turn, setTurn] = useState<{ id: number; dir: "next" | "prev" } | null>(null);
  const first = useRef(true);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const update = () => setStyle(currentTurnStyle());
    update();
    window.addEventListener("ember:turn-style", update);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", update);
    return () => {
      window.removeEventListener("ember:turn-style", update);
      mq?.removeEventListener?.("change", update);
    };
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (style === "off") return;
    setTurn({ id: Date.now(), dir: direction });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTurn(null), style === "book" ? 700 : 360);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const playing = turn && style !== "off";
  return (
    <div className={`j-turn-stage ${className}`}>
      <div
        key={pageKey}
        className={playing ? `j-turn-page j-turn-${style}-${turn.dir}` : "j-turn-page"}
      >
        {children}
      </div>
      {playing && style === "book" && (
        <div key={turn.id} className={`j-turn-leaf j-turn-leaf-${turn.dir}`} aria-hidden="true">
          <div className="j-turn-leaf-shade" />
        </div>
      )}
    </div>
  );
}
