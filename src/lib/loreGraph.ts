/** Lore wiki links: [[Page]] or [[Page|how they're linked]], backlinks and a relationship map. */
export type LoreLink = { target: string; label: string | null };
export type LoreNode = { id: string; title: string; category: string; content: string };
export type LoreEdge = { from: string; to: string; label: string | null };

const LINK = /\[\[([^\]|]{1,140})(?:\|([^\]]{1,60}))?\]\]/g;

export function parseLoreLinks(content: string): LoreLink[] {
  const out: LoreLink[] = [];
  for (const m of content.matchAll(LINK)) {
    const target = m[1].trim();
    if (target) out.push({ target, label: m[2]?.trim() || null });
  }
  return out;
}

const key = (s: string) => s.trim().toLowerCase();

/** Edges between pages that exist. Repeats and links to itself are dropped. */
export function buildLoreGraph(pages: LoreNode[]): { nodes: LoreNode[]; edges: LoreEdge[] } {
  const byTitle = new Map(pages.map((p) => [key(p.title), p]));
  const seen = new Set<string>();
  const edges: LoreEdge[] = [];
  for (const page of pages) {
    for (const link of parseLoreLinks(page.content)) {
      const target = byTitle.get(key(link.target));
      if (!target || target.id === page.id) continue;
      const k = `${page.id}>${target.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({ from: page.id, to: target.id, label: link.label });
    }
  }
  return { nodes: pages, edges };
}

/** Pages that link to this one. */
export function backlinks(pages: LoreNode[], pageId: string): LoreNode[] {
  const { edges } = buildLoreGraph(pages);
  const from = new Set(edges.filter((e) => e.to === pageId).map((e) => e.from));
  return pages.filter((p) => from.has(p.id));
}

/** Place nodes on a circle, grouped by category, so related kinds sit together. */
export function layoutCircle(
  nodes: { id: string; category: string; title: string }[],
  width: number,
  height: number,
): Map<string, { x: number; y: number }> {
  const sorted = [...nodes].sort(
    (a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title),
  );
  const pos = new Map<string, { x: number; y: number }>();
  const cx = width / 2,
    cy = height / 2;
  if (sorted.length === 1) {
    pos.set(sorted[0].id, { x: cx, y: cy });
    return pos;
  }
  const r = Math.max(40, Math.min(width, height) / 2 - 70);
  sorted.forEach((n, i) => {
    const a = (i / sorted.length) * Math.PI * 2 - Math.PI / 2;
    pos.set(n.id, { x: Math.round(cx + r * Math.cos(a)), y: Math.round(cy + r * Math.sin(a)) });
  });
  return pos;
}
