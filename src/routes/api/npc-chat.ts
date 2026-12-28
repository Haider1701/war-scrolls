import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { generateChatCompletion } from "@lovable.dev/ai-gateway";
import { VERIFY_FIRST, accountIsVerified } from "@/lib/accountVerify";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { buildNpcMessages, cleanLine, cleanReply, npcChatError, type NpcBrief } from "@/lib/livingNpcs";

// A small, quick model keeps every NPC line cheap; replies are kept short too.
const NPC_MODEL = "google/gemini-3.1-flash-lite";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNAVAILABLE = "NPC conversations aren't available right now. Try again in a moment.";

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

/**
 * One line of in-character chat with a Living NPC.
 * The player's sign-in is checked here; the database (npc_chat_begin) checks the rest:
 * campaign membership, whether the DM opened the NPC, and the daily limits.
 * The NPC's brief only ever reaches this server, never the player's browser, and it
 * never holds the DM's secrets.
 */
export const Route = createFileRoute("/api/npc-chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") ?? "";
        if (!authorization.toLowerCase().startsWith("bearer ")) return json({ error: "Sign in to talk with NPCs." }, 401);
        const url = process.env["SUPABASE_URL"];
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !key || !process.env["SUPABASE_SERVICE_ROLE_KEY"] || !process.env["LOVABLE_API_KEY"]) return json({ error: UNAVAILABLE }, 503);
        const client = userClient(url, key, authorization);
        const { data: auth, error: authError } = await client.auth.getUser();
        if (authError || !auth.user) return json({ error: "Your sign-in expired. Sign in and try again." }, 401);
        if (!(await accountIsVerified(client as any))) return json({ error: VERIFY_FIRST }, 403);

        let body: Record<string, unknown>;
        try { body = (await request.json()) as Record<string, unknown>; } catch { return json({ error: "The request was not valid. Please try again." }, 400); }
        const npcId = typeof body?.npc_id === "string" ? body.npc_id : "";
        const message = cleanLine(body?.message);
        if (!UUID.test(npcId)) return json({ error: "Choose an NPC first." }, 400);
        if (!message) return json({ error: "Write something to say first." }, 400);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const admin = supabaseAdmin as any;

        const begin = await admin.rpc("npc_chat_begin", { _npc_id: npcId, _user_id: auth.user.id, _message: message });
        if (begin.error) {
          if (isNotSetUp(begin.error)) return json({ error: NOT_SET_UP }, 503);
          const { status, error } = npcChatError(begin.error.message);
          return json({ error }, status);
        }
        const brief = begin.data as NpcBrief;
        const refund = async () => { try { await admin.rpc("npc_chat_refund", { _message_id: brief.message_id }); } catch { /* the turn stays counted */ } };

        let reply = "";
        try {
          const result = await generateChatCompletion({
            model: NPC_MODEL,
            messages: buildNpcMessages(brief),
            max_completion_tokens: 220,
          });
          reply = cleanReply(result.choices[0]?.message.content, brief.npc.name);
        } catch {
          await refund();
          return json({ error: `${brief.npc.name || "The NPC"} didn't answer. Your turn wasn't used; try again.` }, 502);
        }
        if (!reply) {
          await refund();
          return json({ error: `${brief.npc.name || "The NPC"} didn't answer. Your turn wasn't used; try again.` }, 502);
        }

        const finish = await admin.rpc("npc_chat_finish", { _message_id: brief.message_id, _reply: reply });
        if (finish.error) {
          await refund();
          return json({ error: "The reply couldn't be saved. Your turn wasn't used; try again." }, 503);
        }
        return json({ reply, message_id: brief.message_id, reply_id: finish.data, used: brief.used, limit: brief.limit });
      },
    },
  },
});
