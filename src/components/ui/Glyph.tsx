import { glyphFor, splitLabel } from "@/lib/glyphs";

type Props = { g: string | null | undefined; className?: string; title?: string };

/**
 * Draws an icon for a stored emoji (an item's, a skill's, a faction's emblem).
 * A symbol we have no icon for is drawn as typed, so nothing a player chose
 * goes missing.
 */
export function Glyph({ g, className, title }: Props) {
  if (!g) return null;
  const Icon = glyphFor(g);
  if (Icon) return <Icon className={["j-ico", className].filter(Boolean).join(" ")} aria-hidden={title ? undefined : true} aria-label={title} />;
  return <span className={className} aria-hidden={title ? undefined : true}>{g}</span>;
}

/** A label like "🎲 Dice Tray" drawn as an icon plus the words. */
export function GlyphLabel({ text, className }: { text: string; className?: string }) {
  const { emoji, text: words } = splitLabel(text);
  if (!emoji) return <>{text}</>;
  const Icon = glyphFor(emoji);
  return (
    <>
      {Icon && <Icon className={["j-ico", className].filter(Boolean).join(" ")} aria-hidden="true" />}
      {Icon ? ` ${words}` : words}
    </>
  );
}
