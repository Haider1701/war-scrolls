/**
 * Asks the AI gateway for a portrait, trying a second model when the first
 * one fails or sends no usable picture. Kept free of server imports so it can
 * be tested with a fake gateway.
 */

export const PORTRAIT_MODELS = [
  "google/gemini-3.1-flash-image",
  "google/gemini-2.5-flash-image",
] as const;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

type ImageItem = { b64_json?: string; url?: string };
export type GenerateFn = (payload: {
  model: string;
  prompt: string;
  image_config: { aspect_ratio: "3:4" };
}) => Promise<unknown>;
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** The kinds of failure the route turns into a message. */
export type PortraitFailure = "busy" | "no_balance" | "unavailable" | "no_picture" | "network";

export type PortraitOutcome =
  | { ok: true; b64: string; model: string }
  | { ok: false; reason: PortraitFailure; detail: string };

/** Reads a gateway error by its name/code, so the check works with any version of the SDK. */
export function classifyGatewayError(err: unknown): PortraitFailure {
  const e = err as { name?: string; code?: string; httpStatus?: number } | null;
  const tag = `${e?.name ?? ""} ${e?.code ?? ""}`.toLowerCase();
  if (tag.includes("ratelimit") || tag.includes("rate_limit") || e?.httpStatus === 429)
    return "busy";
  if (tag.includes("paymentrequired") || tag.includes("payment_required") || e?.httpStatus === 402)
    return "no_balance";
  if (
    tag.includes("configuration") ||
    tag.includes("authentication") ||
    tag.includes("permission") ||
    e?.httpStatus === 401 ||
    e?.httpStatus === 403
  )
    return "unavailable";
  if (tag.includes("network") || tag.includes("timeout")) return "network";
  return "no_picture";
}

/** The picture as base64, whether the model sent the data itself or a link to it. */
export async function pictureData(
  item: ImageItem | undefined,
  fetchFn: FetchFn,
): Promise<string | null> {
  if (item?.b64_json) {
    const clean = item.b64_json.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
    return clean.length > 0 && clean.length <= Math.ceil((MAX_IMAGE_BYTES * 4) / 3) ? clean : null;
  }
  if (!item?.url) return null;
  const dataUrl = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(item.url);
  if (dataUrl) return pictureData({ b64_json: dataUrl[1] }, fetchFn);
  if (!/^https:\/\//i.test(item.url)) return null;
  try {
    const res = await fetchFn(item.url, { redirect: "follow" });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000)
      bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  } catch {
    return null;
  }
}

/** First item of `data`, which is where the gateway puts the picture. */
function firstItem(result: unknown): ImageItem | undefined {
  const data = (result as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? (data[0] as ImageItem | undefined) : undefined;
}

/**
 * Tries each model in turn. Stops early when trying again can't help: the
 * gateway is busy, the AI balance is used up, or the key isn't set.
 */
export async function makePortrait(
  generate: GenerateFn,
  prompt: string,
  fetchFn: FetchFn,
  isPicture: (b64: string) => boolean,
  models: readonly string[] = PORTRAIT_MODELS,
): Promise<PortraitOutcome> {
  let last: PortraitOutcome = { ok: false, reason: "no_picture", detail: "not tried" };
  for (const model of models) {
    try {
      const result = await generate({ model, prompt, image_config: { aspect_ratio: "3:4" } });
      const b64 = await pictureData(firstItem(result), fetchFn);
      if (b64 && isPicture(b64)) return { ok: true, b64, model };
      last = { ok: false, reason: "no_picture", detail: `${model}: no usable picture` };
    } catch (err) {
      const reason = classifyGatewayError(err);
      last = {
        ok: false,
        reason,
        detail:
          `${model}: ${(err as Error)?.name ?? "Error"} ${(err as Error)?.message ?? ""}`.trim(),
      };
      if (reason === "busy" || reason === "no_balance" || reason === "unavailable") return last;
    }
  }
  return last;
}
