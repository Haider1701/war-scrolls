// Turns GIPHY's answer into the few fields the chat needs, and keeps only
// GIPHY's own image addresses. Kept apart from the server route for tests.
import { isGiphyImageUrl } from "./chatMedia";

export type GifResult = { id: string; title: string; preview: string; url: string; width: number; height: number };

type GiphyImage = { url?: unknown; width?: unknown; height?: unknown };

export type GiphyKind = "gifs" | "stickers";

export function giphyRequestUrl(apiKey: string, query: string, offset: number, limit = 24, kind: GiphyKind = "gifs"): string {
  const q = query.trim().slice(0, 50);
  const params = new URLSearchParams({ api_key: apiKey, limit: String(limit), offset: String(Math.max(0, Math.min(offset, 4900))), rating: "pg-13" });
  if (q) params.set("q", q);
  return `https://api.giphy.com/v1/${kind}/${q ? "search" : "trending"}?${params.toString()}`;
}

export function toGifResults(payload: unknown): GifResult[] {
  const data = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: GifResult[] = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const g = item as { id?: unknown; title?: unknown; images?: Record<string, GiphyImage> };
    const images = g.images ?? {};
    const send = images.fixed_height ?? images.downsized ?? images.original;
    const small = images.fixed_width_downsampled ?? images.fixed_width ?? send;
    const url = typeof send?.url === "string" ? send.url : "";
    const preview = typeof small?.url === "string" ? small.url : url;
    if (typeof g.id !== "string" || !isGiphyImageUrl(url) || !isGiphyImageUrl(preview)) continue;
    out.push({
      id: g.id,
      title: typeof g.title === "string" ? g.title.slice(0, 120) : "",
      preview,
      url,
      width: Number(send?.width) || 200,
      height: Number(send?.height) || 200,
    });
  }
  return out;
}
