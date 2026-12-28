import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";

const db = supabase as any;

/** Fired on window when the user's DM status may have changed (GM mode toggled, campaign made). */
export const DM_CHANGED_EVENT = "ember:dm-changed";

const JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A random number in [0, 1) from the browser's secure random source. */
function secureRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x1_0000_0000;
}

/** 6-character join code without look-alike letters (no 0/O/1/I). */
export function makeJoinCode(random: () => number = secureRandom): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += JOIN_ALPHABET[Math.floor(random() * JOIN_ALPHABET.length)];
  return out;
}

/** Plain-language reason for a failed campaign save. */
export function campaignErrorMessage(error: { message?: string } | null | undefined): string {
  const msg = String(error?.message ?? "");
  if (/network|fetch|Failed to fetch/i.test(msg)) return "You seem to be offline. Check your connection and try again.";
  if (/row-level security|permission|not allowed/i.test(msg)) return "You're signed out or don't have access. Sign in again and retry.";
  return "The campaign couldn't be saved. Please try again.";
}

export function notifyDmChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DM_CHANGED_EVENT));
}

/** Turn on GM mode so the DM Dashboard shows up everywhere. */
export async function markAsGm(userId: string) {
  await db.from("user_preferences").upsert({ user_id: userId, is_gm: true }, { onConflict: "user_id" });
  notifyDmChanged();
}

/**
 * Create a campaign with a fresh join code, retrying on a code clash.
 * Returns the new campaign id, or a plain-language error.
 */
export async function createCampaign(
  userId: string,
  name: string,
  description?: string | null,
): Promise<{ id: string | null; error: string | null }> {
  const clean = name.trim();
  if (!clean) return { id: null, error: "Give the campaign a name first." };
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await db
      .from("campaigns")
      .insert({ dm_user_id: userId, name: clean, description: description?.trim() || null, join_code: makeJoinCode() })
      .select("id")
      .single();
    if (!error) {
      await markAsGm(userId);
      return { id: data?.id ?? null, error: null };
    }
    if (!String(error.message ?? "").includes("join_code")) return { id: null, error: campaignErrorMessage(error) };
  }
  return { id: null, error: "The campaign couldn't be saved. Please try again." };
}

/**
 * True when the user should see the DM Dashboard: GM mode is on, or they
 * already run at least one campaign. Updates when DM_CHANGED_EVENT fires.
 */
export function useIsDm(userId: string | null): boolean {
  const [isDm, setIsDm] = useState(false);
  useEffect(() => {
    if (!userId) { setIsDm(false); return; }
    let alive = true;
    async function check() {
      const [{ data: prefs }, { data: camps }, { data: helps }] = await Promise.all([
        db.from("user_preferences").select("is_gm").eq("user_id", userId).maybeSingle(),
        db.from("campaigns").select("id").eq("dm_user_id", userId).limit(1),
        // Co-DMs get the DM side too. Before the co-DM update this table is missing; that's fine.
        db.from("campaign_co_dms").select("campaign_id").eq("user_id", userId).limit(1),
      ]);
      if (alive) setIsDm(!!prefs?.is_gm || (camps ?? []).length > 0 || (helps ?? []).length > 0);
    }
    check();
    window.addEventListener(DM_CHANGED_EVENT, check);
    return () => { alive = false; window.removeEventListener(DM_CHANGED_EVENT, check); };
  }, [userId]);
  return isDm;
}
