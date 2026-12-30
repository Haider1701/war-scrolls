import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { VERIFY_FIRST, accountIsVerified } from "@/lib/accountVerify";
import { giphyRequestUrl, toGifResults } from "@/lib/gifSearch";

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "cache-control": "no-store" } }); }

/**
 * GIF and sticker search for chat (?type=stickers for stickers). The GIPHY key (secret GIPHY_API_KEY) stays on this
 * server and never reaches anyone's browser. Signed-in, verified accounts only.
 * With no key set it answers { configured: false } so the chat can say GIFs
 * aren't set up yet instead of breaking.
 */
export const Route = createFileRoute("/api/gifs")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const apiKey = process.env["GIPHY_API_KEY"];
        if (!apiKey) return json({ configured: false, gifs: [] });
        const authorization = request.headers.get("authorization") ?? "";
        if (!authorization.toLowerCase().startsWith("bearer ")) return json({ error: "Sign in to search GIFs." }, 401);
        const url = process.env["SUPABASE_URL"];
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !key) return json({ error: "GIF search isn't available right now." }, 503);
        const client = createClient(url, key, {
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
        const { data: auth, error: authError } = await client.auth.getUser();
        if (authError || !auth.user) return json({ error: "Your sign-in expired. Sign in and try again." }, 401);
        if (!(await accountIsVerified(client as any))) return json({ error: VERIFY_FIRST }, 403);

        const params = new URL(request.url).searchParams;
        const q = params.get("q") ?? "";
        const offset = Number.parseInt(params.get("offset") ?? "0", 10) || 0;
        const kind = params.get("type") === "stickers" ? "stickers" : "gifs";
        try {
          const res = await fetch(giphyRequestUrl(apiKey, q, offset, 24, kind), { headers: { accept: "application/json" } });
          if (res.status === 401 || res.status === 403) return json({ configured: false, gifs: [], error: "The GIPHY key was not accepted." });
          if (res.status === 429) return json({ error: "Too many GIF searches right now. Try again in a minute." }, 429);
          if (!res.ok) return json({ error: "GIPHY didn't answer. Try again." }, 502);
          const payload = await res.json();
          return json({ configured: true, gifs: toGifResults(payload) });
        } catch {
          return json({ error: "Couldn't reach GIPHY. Try again." }, 502);
        }
      },
    },
  },
});
