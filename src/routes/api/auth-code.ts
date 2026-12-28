import { createFileRoute } from "@tanstack/react-router";
import { createAuthCodeService, MAX_ATTEMPTS, type AuthCodeDeps, type CodeRow, type Purpose } from "@/lib/authCodeService";
import { buildCodeEmail, mailConfigFromEnv, sendWithBrevo } from "@/lib/authCodeEmail";
import { decodeJwtPayload, sessionProvesEmail } from "@/lib/accountVerify";

// Sign-up verification and password-reset codes sent by our own email.
// POST { action: "signup", email, password }
//      { action: "send", email, purpose: "signup" | "recovery" }
//      { action: "verify", email, purpose, code, password? }
//      { action: "link" } + Authorization: Bearer <token>
//        -> marks the signed-in account verified when its session came from a
//           sign-in link or code sent to its email (works without our email service).
// Answers 503 { fallback: true } when the email service or the codes table isn't set up yet,
// so the app keeps using the built-in email links until then.

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

function randomInt(maxExclusive: number): number {
  // Rejection sampling keeps every value equally likely.
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % maxExclusive;
  }
}

function missingTable(err: { code?: string; message?: string } | null | undefined): boolean {
  return !!err && (err.code === "42P01" || err.code === "PGRST205" || err.code === "42883" || err.code === "PGRST202" || /does not exist|could not find/i.test(err.message ?? ""));
}

/** The signed-in player opened a sign-in link from their inbox: that proves the email. */
async function linkVerify(request: Request, secret: string | undefined): Promise<Response> {
  if (!secret || !process.env["SUPABASE_URL"]) return json({ error: "Verification isn't available right now." }, 503);
  const header = request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return json({ error: "Sign in first." }, 401);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // getUser checks the token with the auth server; only then are its claims trusted.
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return json({ error: "Your sign-in expired. Sign in again." }, 401);
  if (!sessionProvesEmail(decodeJwtPayload(token))) return json({ verified: false });
  const { error: markError } = await (supabaseAdmin as any).rpc("mark_account_verified", { _user_id: data.user.id, _how: "link" });
  if (markError) {
    console.error("[auth-code] mark", markError.message);
    return json({ error: "Couldn't save that. Try again in a moment." }, 500);
  }
  return json({ verified: true });
}

export const Route = createFileRoute("/api/auth-code")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Only the app's own JSON requests (a plain form post from another site can't send this type).
        if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) {
          return json({ error: "Unknown request." }, 415);
        }
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return json({ error: "Unknown request." }, 400);
        }

        const mail = mailConfigFromEnv(process.env);
        // Codes are hashed with their own secret when one is set (AUTH_CODE_SECRET), so the
        // database key isn't reused for it. Without it, the old key keeps working.
        const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
        const secret = process.env["AUTH_CODE_SECRET"] || serviceKey;
        if (body["action"] === "link") return linkVerify(request, serviceKey);
        if (!mail || !serviceKey || !secret || !process.env["SUPABASE_URL"]) return json({ fallback: true }, 503);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const codes = () => db.from("auth_email_codes");

        const probe = await codes().select("id").limit(1);
        if (probe.error) {
          if (missingTable(probe.error)) return json({ fallback: true }, 503);
          return json({ error: "Couldn't reach the server. Try again in a moment." }, 503);
        }

        const check = <T>(r: { data: T; error: { message?: string; code?: string } | null }): T => {
          if (r.error) throw Object.assign(new Error(r.error.message ?? "database error"), { code: r.error.code });
          return r.data;
        };

        const deps: AuthCodeDeps = {
          async findUser(email) {
            const rows = check(await db.rpc("auth_user_for_email", { p_email: email })) as { user_id: string; confirmed: boolean }[] | null;
            const row = rows?.[0];
            return row ? { id: row.user_id, confirmed: row.confirmed } : null;
          },
          async createUser(email, password) {
            const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: false });
            if (error || !data.user) throw error ?? new Error("could not create user");
            return { id: data.user.id };
          },
          async updateUser(id, attrs) {
            const { error } = await supabaseAdmin.auth.admin.updateUserById(id, {
              ...(attrs.password ? { password: attrs.password } : {}),
              ...(attrs.confirm ? { email_confirm: true } : {}),
            });
            // Setting the password it already has is fine: just confirm the email.
            if (error && attrs.password && /same|different/i.test(error.message ?? "")) {
              if (!attrs.confirm) return;
              const again = await supabaseAdmin.auth.admin.updateUserById(id, { email_confirm: true });
              if (again.error) throw again.error;
              return;
            }
            if (error) throw error;
          },
          async markVerified(id) {
            const r = await db.rpc("mark_account_verified", { _user_id: id, _how: "code" });
            // Before the database update (0022) there is no list to add to; the email is still confirmed.
            if (r.error && !missingTable(r.error)) check(r);
          },
          async insertCode(row) {
            check(await codes().insert(row));
            // Old codes are no use to anyone; keep the table small.
            await codes().delete().lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
          },
          async latestCode(email, purpose) {
            const rows = check(await codes().select("*").eq("email", email).eq("purpose", purpose)
              .order("created_at", { ascending: false }).limit(1)) as CodeRow[] | null;
            return rows?.[0] ?? null;
          },
          async claimAttempt(id) {
            // Compare-and-set: the update only lands if nobody else changed the count
            // since we read it (Postgres re-checks the WHERE under the row lock), so
            // parallel guesses each use up their own try.
            for (let i = 0; i < 20; i++) {
              const rows = check(await codes().select("attempts, consumed_at").eq("id", id).limit(1)) as { attempts: number; consumed_at: string | null }[] | null;
              const cur = rows?.[0];
              if (!cur || cur.consumed_at || cur.attempts >= MAX_ATTEMPTS) return null;
              const done = check(await codes().update({ attempts: cur.attempts + 1 })
                .eq("id", id).eq("attempts", cur.attempts).is("consumed_at", null).select("id")) as { id: string }[] | null;
              if (done && done.length > 0) return cur.attempts + 1;
            }
            return null; // too much contention on one code: treat it as used up
          },
          async consumeCodes(email, purpose) {
            check(await codes().update({ consumed_at: new Date().toISOString() }).eq("email", email).eq("purpose", purpose).is("consumed_at", null));
          },
          async countSince(field, value, sinceIso) {
            const r = await codes().select("id", { count: "exact", head: true }).eq(field, value).gte("created_at", sinceIso);
            check(r);
            return r.count ?? 0;
          },
          async countAllSince(sinceIso) {
            const r = await codes().select("id", { count: "exact", head: true }).gte("created_at", sinceIso);
            check(r);
            return r.count ?? 0;
          },
          dailyCap: Number(process.env["AUTH_EMAIL_DAILY_CAP"]) > 0 ? Number(process.env["AUTH_EMAIL_DAILY_CAP"]) : undefined,
          async lastSentAt(email, purpose) {
            const rows = check(await codes().select("created_at").eq("email", email).eq("purpose", purpose)
              .order("created_at", { ascending: false }).limit(1)) as { created_at: string }[] | null;
            return rows?.[0]?.created_at ?? null;
          },
          async sendEmail(to, code, purpose: Purpose) {
            await sendWithBrevo(mail, to, buildCodeEmail(code, purpose));
          },
          secret,
          now: () => Date.now(),
          randomInt,
        };

        const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
        const svc = createAuthCodeService(deps);
        try {
          const action = body["action"];
          const result =
            action === "signup" ? await svc.signup(body["email"], body["password"], ip)
            : action === "send" ? await svc.send(body["email"], body["purpose"], ip)
            : action === "verify" ? await svc.verify(body["email"], body["purpose"], body["code"], body["password"])
            : { status: 400, body: { error: "Unknown request." } };
          return json(result.body, result.status);
        } catch (e) {
          console.error("[auth-code]", e instanceof Error ? e.message : e);
          if (missingTable(e as { code?: string; message?: string })) return json({ fallback: true }, 503);
          const brevo = e instanceof Error && e.message.startsWith("Brevo");
          return json({ error: brevo ? "Couldn't send the email. Try again in a moment." : "Something went wrong. Try again in a moment." }, brevo ? 502 : 500);
        }
      },
    },
  },
});
