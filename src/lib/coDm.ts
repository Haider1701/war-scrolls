import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";

const db = supabase as any;

/** Co-DM and spectator codes are 8 letters and numbers. People type them with spaces or dashes. */
export function normalizeCampaignCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

export function isCampaignCode(code: string): boolean {
  return /^[A-Z0-9]{8}$/.test(code);
}

export type CodeKind = "co_dm" | "spectate";
export type CampaignCodes = {
  co_dm_code: string | null;
  co_dm_code_until: string | null;
  spectate_code: string | null;
};
export type Helper = {
  user_id: string;
  display_name: string;
  role: "co_dm" | "spectator";
  added_at: string;
};
export type Watched = { campaign_id: string; name: string; dm_name: string };
export type JoinResult = {
  campaignId: string;
  campaignName: string;
  joinedAs: "co_dm" | "spectator";
};

export type SpectatorParty = {
  name: string;
  class_level: string | null;
  image_url: string | null;
  health: string;
};
export type SpectatorCombatant = { name: string; type: string; defeated: boolean; health: string };
export type SpectatorView = {
  campaign: { id: string; name: string };
  map_id: string | null;
  party: SpectatorParty[];
  combat: { name: string; round: number; turn_index: number; order: SpectatorCombatant[] } | null;
};

/** How long a co-DM code still works, in plain words, or null once it has run out. */
export function codeTimeLeft(until: string | null, now = Date.now()): string | null {
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (!(ms > 0)) return null;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 48) return `${Math.floor(hours / 24)} days`;
  if (hours >= 1) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const mins = Math.max(1, Math.floor(ms / 60_000));
  return `${mins} minute${mins === 1 ? "" : "s"}`;
}

function err(e: any, action: string): string {
  return isNotSetUp(e) ? NOT_SET_UP : friendlyError(e, action);
}

export async function loadCodes(
  campaignId: string,
): Promise<{ codes: CampaignCodes | null; error: string | null }> {
  const { data, error } = await db
    .from("campaign_access_codes")
    .select("co_dm_code,co_dm_code_until,spectate_code")
    .eq("campaign_id", campaignId)
    .maybeSingle();
  if (error) return { codes: null, error: err(error, "load the codes") };
  return {
    codes: (data as CampaignCodes | null) ?? {
      co_dm_code: null,
      co_dm_code_until: null,
      spectate_code: null,
    },
    error: null,
  };
}

/** Owner only: make a fresh code (on) or switch the code off. */
export async function setCode(
  campaignId: string,
  kind: CodeKind,
  on: boolean,
): Promise<string | null> {
  const { error } = await db.rpc("set_campaign_code", {
    _campaign_id: campaignId,
    _kind: kind,
    _on: on,
  });
  return error ? err(error, "change the code") : null;
}

export async function joinWithCode(
  raw: string,
): Promise<{ result: JoinResult | null; error: string | null }> {
  const code = normalizeCampaignCode(raw);
  if (!isCampaignCode(code))
    return { result: null, error: "That code doesn't look right. It has 8 letters and numbers." };
  const { data, error } = await db.rpc("use_campaign_code", { _code: code });
  if (error) return { result: null, error: err(error, "use that code") };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { result: null, error: "No campaign has that code. Check it with your DM." };
  return {
    result: {
      campaignId: row.campaign_id,
      campaignName: row.campaign_name,
      joinedAs: row.joined_as,
    },
    error: null,
  };
}

export async function loadHelpers(
  campaignId: string,
): Promise<{ helpers: Helper[]; error: string | null }> {
  const { data, error } = await db.rpc("campaign_helpers", { _campaign_id: campaignId });
  if (error) return { helpers: [], error: err(error, "load your helpers") };
  return { helpers: (data ?? []) as Helper[], error: null };
}

/** Remove a co-DM or spectator (owner), or yourself. */
export async function removeHelper(
  campaignId: string,
  h: Pick<Helper, "user_id" | "role">,
): Promise<string | null> {
  const table = h.role === "co_dm" ? "campaign_co_dms" : "campaign_spectators";
  const { error } = await db
    .from(table)
    .delete()
    .eq("campaign_id", campaignId)
    .eq("user_id", h.user_id);
  return error ? err(error, "remove them") : null;
}

/** Ids of campaigns this user helps run as co-DM. */
export async function loadCoDmCampaignIds(userId: string): Promise<string[]> {
  const { data, error } = await db
    .from("campaign_co_dms")
    .select("campaign_id")
    .eq("user_id", userId);
  if (error) return [];
  return ((data ?? []) as { campaign_id: string }[]).map((r) => r.campaign_id);
}

export async function loadWatched(): Promise<Watched[]> {
  const { data, error } = await db.rpc("my_spectated_campaigns");
  if (error) return [];
  return (data ?? []) as Watched[];
}

export async function loadSpectatorView(campaignId: string): Promise<SpectatorView | null> {
  const { data, error } = await db.rpc("spectator_view", { _campaign_id: campaignId });
  if (error || !data) return null;
  return data as SpectatorView;
}
