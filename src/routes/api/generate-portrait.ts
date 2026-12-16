import { createFileRoute } from "@tanstack/react-router";
import { VERIFY_FIRST, accountIsVerified } from "@/lib/accountVerify";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { GatewayError, PaymentRequiredError, RateLimitError, generateImage } from "@lovable.dev/ai-gateway";
import {
  PORTRAIT_EXTRA_MAX, PORTRAIT_LIMIT, buildPortraitPrompt, cleanText, imageMimeFromBase64, isPortraitStyle,
} from "@/lib/portraitPrompt";

const MODEL = "google/gemini-3.1-flash-image";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "cache-control": "no-store" } }); }

function userClient(url: string, key: string, authorization: string) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: authorization },
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

/** Gives back a used portrait when the picture never arrived. Needs the server key; skipped without it. */
async function refund(url: string, userId: string) {
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!serviceKey) return;
  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    await (admin as SupabaseClient).rpc("refund_portrait_generation", { _user_id: userId });
  } catch { /* the count stays used; nothing else to do */ }
}

/** The picture as base64, whether the model sent the data itself or a link to it. */
async function pictureData(item: { b64_json?: string; url?: string } | undefined): Promise<string | null> {
  if (item?.b64_json) return item.b64_json.length <= (MAX_IMAGE_BYTES * 4) / 3 ? item.b64_json : null;
  if (!item?.url || !/^https:\/\//i.test(item.url)) return null;
  const res = await fetch(item.url, { redirect: "follow" });
  if (!res.ok) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
  return Buffer.from(buf).toString("base64");
}

export const Route = createFileRoute("/api/generate-portrait")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") ?? "";
        if (!authorization.toLowerCase().startsWith("bearer ")) return json({ error: "Sign in to make a portrait." }, 401);
        const url = process.env["SUPABASE_URL"];
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !key) return json({ error: "AI portraits are unavailable right now." }, 503);
        const client = userClient(url, key, authorization);
        const { data: auth, error: authError } = await client.auth.getUser();
        if (authError || !auth.user) return json({ error: "Your sign-in expired. Sign in and try again." }, 401);
        if (!(await accountIsVerified(client as any))) return json({ error: VERIFY_FIRST }, 403);
        const userId = auth.user.id;

        let body: Record<string, unknown>;
        try { body = (await request.json()) as Record<string, unknown>; } catch { return json({ error: "The request was not valid. Please try again." }, 400); }
        const characterId = typeof body?.character_id === "string" ? body.character_id : "";
        if (!UUID.test(characterId)) return json({ error: "Choose one of your characters first." }, 400);
        const style = isPortraitStyle(body.style) ? body.style : "painted";
        const extra = cleanText(body.extra, PORTRAIT_EXTRA_MAX);

        // Only the owner of the character may make its portrait (RLS also hides other people's).
        const { data: character } = await (client as any).from("characters")
          .select("id, user_id, race, class_level, class_level_2, subtitle, background, in_game_age")
          .eq("id", characterId).eq("user_id", userId).maybeSingle();
        if (!character) return json({ error: "You can only make portraits for your own characters." }, 403);

        if (!process.env["LOVABLE_API_KEY"]) return json({ error: "AI portraits are unavailable right now." }, 503);

        // Count it first: the database adds one and refuses past the limit, so
        // two requests at once can't both get through.
        const { data: used, error: countError } = await (client as any).rpc("consume_portrait_generation");
        if (countError) {
          const missing = /consume_portrait_generation|schema cache|does not exist/i.test(countError.message ?? "");
          return json({ error: missing ? "AI portraits aren't switched on yet. They need a database update, which is waiting for your OK." : "Could not check your portrait count. Try again." }, 503);
        }
        if (typeof used !== "number") {
          return json({ error: `You've made all ${PORTRAIT_LIMIT} of your AI portraits.`, limitReached: true, used: PORTRAIT_LIMIT, limit: PORTRAIT_LIMIT }, 402);
        }

        const prompt = buildPortraitPrompt(character, style, extra);
        let b64: string | null = null;
        try {
          const result = await generateImage({ model: MODEL, prompt, image_config: { aspect_ratio: "3:4" } } as any) as { data?: { b64_json?: string; url?: string }[] };
          b64 = await pictureData(result?.data?.[0]);
        } catch (err) {
          await refund(url, userId);
          const left = { used: Math.max(0, used - 1), limit: PORTRAIT_LIMIT };
          if (err instanceof RateLimitError) return json({ error: "The painter is busy. Try again in a minute.", ...left }, 429);
          if (err instanceof PaymentRequiredError) return json({ error: "The app's AI balance has run out, so portraits are paused.", ...left }, 402);
          if (err instanceof GatewayError) return json({ error: "The picture couldn't be made. Try different words.", ...left }, 502);
          return json({ error: "Could not reach the AI service. Try again.", ...left }, 502);
        }
        const mime = b64 ? imageMimeFromBase64(b64) : null;
        if (!b64 || !mime) {
          await refund(url, userId);
          return json({ error: "No picture came back. Try different words.", used: Math.max(0, used - 1), limit: PORTRAIT_LIMIT }, 502);
        }
        return json({ image: b64, mime, used, limit: PORTRAIT_LIMIT });
      },
    },
  },
});
