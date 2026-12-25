import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { Embers } from "./Embers";
import { CODE_MAX, CODE_MIN, RESEND_COOLDOWN, codeErrorMessage, isCompleteCode, isRateLimited, normalizeCode, waitSecondsFrom } from "@/lib/authCodes";

type Answer = { status: number; data: { error?: string; retryAfter?: number; fallback?: boolean; verified?: boolean } };

async function post(body: Record<string, unknown>, token?: string): Promise<Answer> {
  try {
    const res = await fetch("/api/auth-code", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    let data: Answer["data"] = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, data };
  } catch (e) {
    return { status: 0, data: { error: codeErrorMessage(e, "send") } };
  }
}

/** Asks the server whether this session came from a link in the inbox; if so it marks the account verified. */
export async function checkLinkVerified(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return false;
  const res = await post({ action: "link" }, token);
  return res.status === 200 && res.data.verified === true;
}

/**
 * Shown to a signed-in account that hasn't proved its email yet. The app stays
 * closed (and the database refuses its reads and writes) until it does.
 * With our email service: a 6-digit code. Without it: a sign-in link from the
 * built-in email, which proves the inbox when it is opened.
 */
export function VerifyAccountScreen({ email, onVerified, onSignOut }: {
  email: string;
  onVerified: () => void;
  onSignOut: () => void;
}) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [mode, setMode] = useState<"code" | "link">("code");
  const started = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  /** Our code email first; the built-in sign-in link when our email service isn't set up. */
  async function send(): Promise<void> {
    setErr(""); setInfo("");
    const own = await post({ action: "send", email, purpose: "signup" });
    if (!((own.status === 503 && own.data.fallback) || own.status === 404)) {
      setMode("code");
      if (own.status === 200) { setCooldown(own.data.retryAfter ?? RESEND_COOLDOWN); setInfo("We've sent a 6-digit code to your email."); return; }
      if (own.status === 429) { setCooldown(own.data.retryAfter ?? RESEND_COOLDOWN); setInfo("A code was sent a moment ago. Use the newest email."); return; }
      setErr(own.data.error ?? "Couldn't send the email. Try again in a moment.");
      return;
    }
    setMode("link");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    if (error) {
      if (isRateLimited(error)) setCooldown(waitSecondsFrom(error) ?? RESEND_COOLDOWN);
      setErr(codeErrorMessage(error, "send"));
      return;
    }
    setCooldown(RESEND_COOLDOWN);
    setInfo("We've emailed you a sign-in link. Open it on this device to finish.");
  }

  // First visit: maybe they just came back from the link; otherwise send a code.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      setLoading(true);
      const ok = await checkLinkVerified();
      setLoading(false);
      if (ok) { onVerified(); return; }
      await send();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setInfo("");
    if (mode === "link") {
      setLoading(true);
      const ok = await checkLinkVerified();
      setLoading(false);
      if (ok) onVerified();
      else setErr("Not verified yet. Open the newest link in your email on this device.");
      return;
    }
    if (!isCompleteCode(code)) { setErr(`Enter the ${CODE_MIN}-digit code from the email.`); return; }
    setLoading(true);
    const res = await post({ action: "verify", email, purpose: "signup", code });
    setLoading(false);
    if (res.status === 200) { onVerified(); return; }
    setErr(res.data.error ?? "Couldn't check that code. Try again in a moment.");
  }

  async function resend() {
    if (cooldown > 0 || loading) return;
    setLoading(true);
    await send();
    setLoading(false);
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative">
      <Embers />
      <form onSubmit={verify} noValidate className="j-page p-6 pl-8 sm:p-10 w-full max-w-md relative">
        <div className="j-spine" />
        <div className="sm:pl-6">
          <h1 className="j-h text-2xl sm:text-3xl text-center mb-1">Verify your email</h1>
          <p className="text-center text-[var(--color-muted)] italic mb-6">One step before your journal opens</p>
          <div className="j-divider-ornate">✦ ✦ ✦</div>
          <p className="text-sm text-[var(--color-muted)] mb-3">
            New accounts need to confirm their email first. We sent {mode === "code" ? "a code" : "a link"} to{" "}
            <span className="text-[var(--color-flame)] break-all">{email}</span>.
          </p>
          {mode === "code" ? (
            <>
              <label className="block mb-2">
                <span className="text-sm text-[var(--color-muted)] block mb-1">Code from the email</span>
                <input className="j-input text-center text-2xl tracking-[0.4em]" type="text" inputMode="numeric"
                  autoComplete="one-time-code" autoFocus placeholder="••••••" maxLength={CODE_MAX + 4}
                  value={code} aria-label="Code from the email"
                  onChange={(e) => { setCode(normalizeCode(e.target.value)); if (err) setErr(""); }} />
              </label>
              <div className="text-[10px] text-[var(--color-muted)] italic">It works for 10 minutes. Check your spam folder too.</div>
            </>
          ) : (
            <div className="text-[11px] text-[var(--color-muted)] italic">Open the link in the email on this device, then come back here. Check your spam folder too.</div>
          )}

          {err && <div className="j-affliction my-4 text-sm" role="alert">{err}</div>}
          {info && <div className="j-card my-4 text-sm italic text-[var(--color-flame)]" role="status">{info}</div>}

          <button className="j-btn w-full mb-3 mt-4" disabled={loading} type="submit">
            {loading ? "Working…" : mode === "code" ? "Verify Email" : "I opened the link"}
          </button>
          <button type="button" className="j-btn-ghost j-btn w-full mb-3" disabled={loading || cooldown > 0} onClick={resend}>
            {cooldown > 0 ? `Send again in ${cooldown}s` : mode === "code" ? "Send a new code" : "Send a new link"}
          </button>
          <button type="button" className="text-xs underline text-[var(--color-muted)] hover:text-[var(--color-flame)] py-2 w-full" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </form>
    </div>
  );
}
