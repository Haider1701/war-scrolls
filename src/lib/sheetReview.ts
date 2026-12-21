import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export type ReviewStatus = "approved" | "changes";

/** One DM review of one player's sheet, as the DM sees it in a campaign. */
export interface CampaignReview {
  character_id: string;
  status: ReviewStatus;
  note: string;
  reviewed_at: string;
  /** True when the sheet changed after the DM approved it. */
  changed: boolean;
  fix_count: number;
}

/** A review of the player's own sheet, one per campaign. */
export interface MyReview {
  campaign_id: string;
  campaign_name: string;
  status: ReviewStatus;
  note: string;
  reviewed_at: string;
  changed: boolean;
  fix_count: number;
}

/** Fields a DM may fix on a player's sheet. Anything else is ignored by the server. */
export interface SheetFix {
  class_level?: string;
  class_level_2?: string;
  race?: string;
  background?: string;
  hp_max?: number;
  armor_class?: number;
  speed?: number;
  strength?: number;
  dexterity?: number;
  constitution?: number;
  intelligence?: number;
  wisdom?: number;
  charisma?: number;
}

/** Null means reviews can't be read right now (for example the database change isn't live yet). */
export async function loadCampaignReviews(
  campaignId: string,
): Promise<Map<string, CampaignReview> | null> {
  try {
    const { data, error } = await db.rpc("campaign_sheet_reviews", { _campaign_id: campaignId });
    if (error) return null;
    return new Map(((data ?? []) as CampaignReview[]).map((r) => [r.character_id, r]));
  } catch {
    return null;
  }
}

export async function loadMyReviews(characterId: string): Promise<MyReview[] | null> {
  try {
    const { data, error } = await db.rpc("my_sheet_reviews", { _character_id: characterId });
    if (error) return null;
    return (data ?? []) as MyReview[];
  } catch {
    return null;
  }
}

/** Returns an error message, or null when it worked. */
export async function reviewSheet(
  campaignId: string,
  characterId: string,
  status: ReviewStatus,
  note: string,
): Promise<string | null> {
  const { error } = await db.rpc("dm_review_sheet", {
    _campaign_id: campaignId,
    _character_id: characterId,
    _status: status,
    _note: note.slice(0, 1000),
  });
  return error ? friendlyReviewError(error.message) : null;
}

export async function fixSheet(
  campaignId: string,
  characterId: string,
  patch: SheetFix,
): Promise<string | null> {
  const { error } = await db.rpc("dm_fix_sheet", {
    _campaign_id: campaignId,
    _character_id: characterId,
    _patch: patch,
  });
  return error ? friendlyReviewError(error.message) : null;
}

export function friendlyReviewError(message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  if (
    m.includes("could not find the function") ||
    m.includes("does not exist") ||
    m.includes("schema cache")
  ) {
    return "Sheet reviews aren't switched on yet.";
  }
  if (m.includes("not shared")) return "This player hasn't shared their sheet with you.";
  if (m.includes("only the dm") || m.includes("permission denied"))
    return "Only this campaign's DM can do that.";
  if (m.includes("sign in")) return "Please sign in again.";
  if (m.includes("whole number")) return "Numbers must be whole numbers.";
  return "That didn't save. Please try again.";
}

export type ReviewBadge = { label: string; tone: "good" | "warn" | "muted" };

/** The short label shown on a roster card or above the player's sheet. */
export function reviewBadge(
  r: { status: ReviewStatus; changed: boolean } | null | undefined,
): ReviewBadge {
  if (!r) return { label: "Not reviewed", tone: "muted" };
  if (r.status === "changes") return { label: "Changes asked", tone: "warn" };
  if (r.changed) return { label: "Changed since approved", tone: "warn" };
  return { label: "Approved", tone: "good" };
}

/**
 * Builds the patch from the DM's fix form: only fields that differ from the sheet,
 * numbers kept whole and inside the same limits the server uses.
 */
export function buildFixPatch(
  before: Record<string, string | number | null | undefined>,
  form: Record<string, string>,
): SheetFix {
  const text = ["class_level", "class_level_2", "race", "background"] as const;
  const nums: Record<string, [number, number]> = {
    hp_max: [0, 999],
    armor_class: [0, 999],
    speed: [0, 999],
    strength: [1, 30],
    dexterity: [1, 30],
    constitution: [1, 30],
    intelligence: [1, 30],
    wisdom: [1, 30],
    charisma: [1, 30],
  };
  const out: Record<string, string | number> = {};
  for (const k of text) {
    if (!(k in form)) continue;
    const v = form[k].trim().slice(0, 200);
    if (v !== String(before[k] ?? "").trim()) out[k] = v;
  }
  for (const [k, [lo, hi]] of Object.entries(nums)) {
    if (!(k in form) || form[k].trim() === "") continue;
    const n = Math.round(Number(form[k]));
    if (!Number.isFinite(n)) continue;
    const v = Math.min(hi, Math.max(lo, n));
    if (v !== Number(before[k])) out[k] = v;
  }
  return out as SheetFix;
}
