/**
 * The Supabase client the app uses. Signed in, it is the real client. In guest mode
 * (see guest.ts) data calls go to the guest's database in this browser instead, and
 * sign-in calls still go to the real one so a guest can make an account.
 *
 * Import `supabase` from here, not from "@/integrations/supabase/client".
 */
import { supabase as real } from "@/integrations/supabase/client";
import { isGuest, noteRealSession } from "./guest";
import { createGuestClient, guestDb } from "./guestDb";

if (typeof window !== "undefined") {
  try {
    real.auth.onAuthStateChange((_event, session) => noteRealSession(!!session));
  } catch {
    /* no auth in this build */
  }
}

let guestClient: ReturnType<typeof createGuestClient> | null = null;
function guest() {
  if (!guestClient) guestClient = createGuestClient(guestDb());
  return guestClient;
}

const realAuth = real.auth as any;
const authProxy = new Proxy(realAuth, {
  get(target, prop) {
    if (isGuest() && typeof prop === "string" && prop in guest().auth)
      return (guest().auth as any)[prop];
    const v = Reflect.get(target, prop, target);
    return typeof v === "function" ? v.bind(target) : v;
  },
});

export const supabase = new Proxy(real, {
  get(target, prop) {
    if (prop === "auth") return authProxy;
    if (isGuest() && typeof prop === "string" && prop in guest() && prop !== "db")
      return (guest() as any)[prop];
    const v = Reflect.get(target, prop, target);
    return typeof v === "function" ? v.bind(target) : v;
  },
}) as typeof real;

/** The real client, for code that must reach the account even while a guest copy exists (the import on sign-up). */
export const realSupabase = real;
