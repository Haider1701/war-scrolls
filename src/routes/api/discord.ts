import { createFileRoute } from "@tanstack/react-router";
import { VERIFY_FIRST, accountIsVerified } from "@/lib/accountVerify";
import { createClient } from "@supabase/supabase-js";
import {
  CUSTOM_MAX, cleanWebhookUrl, customMessage, handoutMessage, isDiscordEvent, pickedMessage, pollMessage, recapMessage, testMessage,
} from "@/lib/discord";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "cache-control": "no-store" } }); }

/**
 * Posts a game update to the campaign's Discord channel. Only the campaign's
 * DM can call it; the webhook link is read on the server and never returned.
 */
export const Route = createFileRoute("/api/discord")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") ?? "";
        if (!authorization.toLowerCase().startsWith("bearer ")) return json({ error: "Sign in to post to Discord." }, 401);
        const url = process.env["SUPABASE_URL"];
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !key) return json({ error: "Discord posts are unavailable right now." }, 503);
        const client: any = createClient(url, key, {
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
        if (authError || !auth?.user) return json({ error: "Your sign-in expired. Sign in and try again." }, 401);
        if (!(await accountIsVerified(client))) return json({ error: VERIFY_FIRST }, 403);

        let body: Record<string, unknown>;
        try { body = (await request.json()) as Record<string, unknown>; } catch { return json({ error: "The request was not valid." }, 400); }
        const campaignId = typeof body?.campaign_id === "string" ? body.campaign_id : "";
        const event = body?.event;
        const itemId = typeof body?.id === "string" ? body.id : "";
        if (!UUID.test(campaignId) || !isDiscordEvent(event)) return json({ error: "The request was not valid." }, 400);

        const { data: campaign } = await client.from("campaigns").select("id, name").eq("id", campaignId).eq("dm_user_id", auth.user.id).maybeSingle();
        if (!campaign) return json({ error: "Only this campaign's DM can post to its Discord." }, 403);
        const name = String(campaign.name || "Your campaign");

        // Build the message from the saved row, never from text the browser sends
        // (except the DM's own message for "custom").
        let content = "";
        if (event === "test") content = testMessage(name);
        else if (event === "custom") {
          const text = typeof body.text === "string" ? body.text.trim() : "";
          if (!text) return json({ error: "Write a message first." }, 400);
          if (text.length > CUSTOM_MAX) return json({ error: `Keep it under ${CUSTOM_MAX} characters.` }, 400);
          content = customMessage(name, text);
        } else {
          if (!UUID.test(itemId)) return json({ error: "The request was not valid." }, 400);
          if (event === "poll" || event === "picked") {
            const { data: poll } = await client.from("campaign_session_polls").select("title, note, options, chosen_at, campaign_id").eq("id", itemId).eq("campaign_id", campaignId).maybeSingle();
            if (!poll) return json({ error: "That poll wasn't found." }, 404);
            if (event === "picked") {
              if (!poll.chosen_at) return json({ skipped: true });
              content = pickedMessage(name, poll);
            } else content = pollMessage(name, { title: poll.title, note: poll.note, options: Array.isArray(poll.options) ? poll.options : [] });
          } else if (event === "recap") {
            const { data: entry } = await client.from("campaign_journal_entries").select("content, status, entry_type").eq("id", itemId).eq("campaign_id", campaignId).maybeSingle();
            if (!entry) return json({ error: "That recap wasn't found." }, 404);
            if (entry.status !== "approved" || entry.entry_type !== "session_recap") return json({ skipped: true });
            content = recapMessage(name, { content: entry.content });
          } else {
            const { data: handout } = await client.from("handouts").select("title, is_revealed, recipient_ids").eq("id", itemId).eq("campaign_id", campaignId).maybeSingle();
            if (!handout) return json({ error: "That handout wasn't found." }, 404);
            // Private handouts stay private: only ones shown to everyone are announced.
            if (!handout.is_revealed || (Array.isArray(handout.recipient_ids) && handout.recipient_ids.length > 0)) return json({ skipped: true });
            content = handoutMessage(name, handout);
          }
        }

        const { data: target, error: targetError } = await client.rpc("campaign_discord_target", { _campaign_id: campaignId, _event: event });
        if (targetError) {
          if (/too many/i.test(targetError.message ?? "")) return json({ error: "Too many Discord posts in a few minutes. Try again shortly." }, 429);
          if (/campaign_discord_target|schema cache|does not exist/i.test(targetError.message ?? "")) return json({ error: "Discord updates aren't switched on yet. They need a database update, which is waiting for your OK." }, 503);
          return json({ error: "Could not read the Discord settings." }, 502);
        }
        const webhook = typeof target === "string" ? cleanWebhookUrl(target) : null;
        if (!webhook) return json({ skipped: true });

        let res: Response;
        try {
          res = await fetch(`${webhook}?wait=false`, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(8000),
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ content, username: "Ember Chronicle", allowed_mentions: { parse: [] } }),
          });
        } catch {
          return json({ error: "Could not reach Discord. Try again." }, 502);
        }
        if (res.status === 401 || res.status === 404) return json({ error: "Discord says this link no longer works. Paste a new webhook link in Settings." }, 410);
        if (res.status === 429) return json({ error: "Discord is busy. Try again in a minute." }, 429);
        if (!res.ok) return json({ error: "Discord didn't accept the post. Try again." }, 502);
        return json({ ok: true });
      },
    },
  },
});
