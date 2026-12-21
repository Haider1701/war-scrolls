import { supabase } from "@/integrations/supabase/client";
import type { DiscordEvent } from "./discord";

export type DiscordResult = { ok: boolean; skipped?: boolean; error?: string; status: number };

/** Asks the app's server to post a game update to the campaign's Discord (DM only). */
export async function postToDiscord(
  campaignId: string,
  event: DiscordEvent,
  extra: { id?: string; text?: string } = {},
): Promise<DiscordResult> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, error: "Sign in again to post to Discord.", status: 401 };
    const res = await fetch("/api/discord", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ campaign_id: campaignId, event, ...extra }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      skipped?: boolean;
      error?: string;
    };
    return {
      ok: res.ok && !!(body.ok || body.skipped),
      skipped: !!body.skipped,
      error: body.error,
      status: res.status,
    };
  } catch {
    return { ok: false, error: "Could not reach the server.", status: 0 };
  }
}

/**
 * Fire-and-forget update after the DM does something (a poll, a recap, a handout).
 * Says nothing when Discord isn't linked or isn't switched on yet.
 */
export function notifyDiscord(
  campaignId: string,
  event: Exclude<DiscordEvent, "test" | "custom">,
  id: string,
  toast?: (msg: string) => void,
) {
  void postToDiscord(campaignId, event, { id }).then((r) => {
    if (r.ok || r.status === 503 || r.status === 0) return;
    if (r.error && toast) toast(`Discord: ${r.error}`);
  });
}
