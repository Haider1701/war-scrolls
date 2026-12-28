import { createFileRoute } from "@tanstack/react-router";
import { VERIFY_FIRST, accountIsVerified } from "@/lib/accountVerify";
import { createClient } from "@supabase/supabase-js";

const FREE_LIMIT = 5;

const SYSTEM_PROMPT =
  "You are a master D&D storyteller. Write a cinematic, immersive character backstory for a tabletop RPG character. " +
  "The backstory should be 3-4 paragraphs, richly detailed, emotionally engaging, and feel unique to this character. " +
  "Do not use clichés. Match the tone and style specified. " +
  "End with an unresolved tension or mystery that could drive campaign story hooks.";

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/** A text field from the request, or the fallback when it's missing or not text. */
function field(body: Record<string, unknown>, key: string, fallback: string, max: number): string {
  const v = body[key];
  return (typeof v === "string" && v.trim() ? v.trim() : fallback).slice(0, max);
}

/** Gives a generation back when the AI never answered. Needs the server key; skipped without it. */
async function refund(url: string, userId: string) {
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!serviceKey) return;
  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    // Comes with migration 0059; until it's applied this fails quietly and the try stays used.
    await (admin as any).rpc("refund_backstory_generation", { _user_id: userId });
  } catch { /* the count stays used */ }
}

export const Route = createFileRoute("/api/generate-backstory")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        if (!auth.toLowerCase().startsWith("bearer ")) {
          return json({ error: "You must be signed in to generate a backstory." }, 401);
        }

        const url = process.env["SUPABASE_URL"];
        const anonKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !anonKey) return json({ error: "AI generation is temporarily unavailable." }, 503);
        const supabase = createClient(
          url,
          anonKey,
          {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: auth } },
          },
        );

        const { data: userData, error: userErr } = await supabase.auth.getUser();
        const user = userData?.user;
        if (userErr || !user) {
          return json({ error: "Your session expired. Sign in again to continue." }, 401);
        }
        if (!(await accountIsVerified(supabase as any))) return json({ error: VERIFY_FIRST }, 403);

        // The count lives in ai_backstory_usage, which players can read but
        // not change. This early check only saves an AI call; the real gate is
        // consume_backstory_generation() below.
        const { data: usage } = await (supabase as any)
          .from("ai_backstory_usage")
          .select("used")
          .eq("user_id", user.id)
          .maybeSingle();

        const used = (usage as { used?: number } | null)?.used ?? 0;
        if (used >= FREE_LIMIT) {
          return json(
            {
              error:
                "You've used all free generations. Upgrade to Adventurer plan for unlimited generations.",
              limitReached: true,
              used,
              limit: FREE_LIMIT,
            },
            402,
          );
        }

        let body: Record<string, unknown> = {};
        try {
          const parsed: unknown = await request.json();
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "Malformed request." }, 400);
          body = parsed as Record<string, unknown>;
        } catch {
          return json({ error: "Malformed request." }, 400);
        }

        const race = field(body, "race", "mysterious wanderer", 120);
        const klass = field(body, "class", "adventurer", 160);
        const alignment = field(body, "alignment", "unaligned", 60);
        const tone = field(body, "tone", "mysterious and complex", 60);
        const style = field(body, "style", "narrative prose", 60);
        const extra = field(body, "extra", "", 200);

        const userPrompt =
          `Write a ${tone} backstory in ${style} for a ${race} ${klass} with ${alignment} alignment.` +
          (extra ? ` Additional details: ${extra}` : "");

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return json({ error: "AI generation is temporarily unavailable." }, 503);
        }

        // Count it before calling the AI: the database adds one and refuses once
        // the limit is reached, so requests sent at the same time can't each get an
        // AI call. If the AI then fails, the generation is given back.
        const { data: nextUsed, error: countError } = await (supabase as any).rpc(
          "consume_backstory_generation",
        );
        if (countError) {
          return json({ error: "Could not record this generation. Try again." }, 503);
        }
        if (typeof nextUsed !== "number") {
          return json(
            {
              error:
                "You've used all free generations. Upgrade to Adventurer plan for unlimited generations.",
              limitReached: true,
              used: FREE_LIMIT,
              limit: FREE_LIMIT,
            },
            402,
          );
        }

        let upstream: Response;
        try {
          upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: "google/gemini-3.8-flash",
              stream: true,
              max_tokens: 600,
              messages: [
                { role: "system", content: SYSTEM_PROMPT },
                { role: "user", content: userPrompt },
              ],
            }),
          });
        } catch {
          await refund(url, user.id);
          return json({ error: "Could not reach the AI service. Try again." }, 502);
        }

        if (!upstream.ok || !upstream.body) {
          await refund(url, user.id);
          if (upstream.status === 429) {
            return json({ error: "The forge is busy — too many requests. Try again shortly." }, 429);
          }
          if (upstream.status === 402) {
            return json({ error: "AI credits are exhausted. Add credits to continue." }, 402);
          }
          if (upstream.status === 401 || upstream.status === 403) {
            return json({ error: "AI generation is temporarily unavailable." }, 503);
          }
          return json({ error: "The AI service returned an error. Please retry." }, 502);
        }


        const decoder = new TextDecoder();
        const encoder = new TextEncoder();
        let buffer = "";

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const reader = upstream.body!.getReader();
            try {
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";
                for (const raw of lines) {
                  const line = raw.trim();
                  if (!line.startsWith("data:")) continue;
                  const payload = line.slice(5).trim();
                  if (!payload || payload === "[DONE]") continue;
                  try {
                    const parsed = JSON.parse(payload);
                    const delta = parsed?.choices?.[0]?.delta?.content;
                    if (typeof delta === "string" && delta) {
                      controller.enqueue(encoder.encode(delta));
                    }
                  } catch {
                    /* ignore malformed keep-alive chunks */
                  }
                }
              }
            } catch {
              /* end stream on read failure */
            } finally {
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-cache",
            "x-generations-used": String(nextUsed),
            "x-generations-limit": String(FREE_LIMIT),
          },
        });
      },
    },
  },
});
