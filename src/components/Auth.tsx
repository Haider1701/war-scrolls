import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { Embers } from "./Embers";
import {
  CODE_MAX, CODE_MIN, RESEND_COOLDOWN, codeErrorMessage, isCompleteCode, isEmailNotConfirmed,
  isRateLimited, normalizeCode, waitSecondsFrom,
} from "@/lib/authCodes";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A password-reset link opens the app at `/?reset=1`, and a reset code sets the same
// flag before it is checked. The flag is kept for the browser tab, so the
// "choose a new password" screen shows once the link or code signs in.
const RESET_KEY = "ember-codex.password-reset";

export function captureResetFlag(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("reset") !== "1") return;
  window.sessionStorage.setItem(RESET_KEY, "1");
  url.searchParams.delete("reset");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}
export function hasResetFlag(): boolean {
  return typeof window !== "undefined" && window.sessionStorage.getItem(RESET_KEY) === "1";
}
export function clearResetFlag(): void {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(RESET_KEY);
}

type Mode = "in" | "up" | "forgot" | "verify-signup" | "reset-code";
/** Who sent the current code: our own code email, or the built-in email (which may only have a link). */
type Source = "own" | "builtin";
type ApiAnswer = { status: number; data: { error?: string; retryAfter?: number; fallback?: boolean } };

/** Calls our code server. A 503 with fallback (or a missing route) means "use the built-in emails". */
async function codeApi(body: Record<string, unknown>): Promise<ApiAnswer | "fallback"> {
  try {
    const res = await fetch("/api/auth-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    let data: ApiAnswer["data"] = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    if ((res.status === 503 && data.fallback) || res.status === 404) return "fallback";
    return { status: res.status, data };
  } catch (e) {
    return { status: 0, data: { error: codeErrorMessage(e, "send") } };
  }
}

export function AuthScreen({ initialMode = "in", onBack, fromGuest = false }: {
  /** Open on sign-in or on making an account. */
  initialMode?: "in" | "up";
  /** Back to the welcome page or to guest mode. */
  onBack?: () => void;
  /** A guest is signing up: say their characters come with them. */
  fromGuest?: boolean;
} = {}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [source, setSource] = useState<Source>("own");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");

  // Count down the wait before another code can be sent.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const isCodeStep = mode === "verify-signup" || mode === "reset-code";

  function go(next: Mode) {
    setMode(next); setErr(""); setInfo(""); setPwErr(""); setCode(""); setNewPw(""); setNewPw2("");
  }

  function validEmail(): boolean {
    if (!EMAIL_RE.test(email.trim())) { setEmailErr("Enter a valid email address."); return false; }
    setEmailErr(""); return true;
  }

  function validate() {
    let ok = validEmail();
    if (password.length < 6) {
      setPwErr("Password must be at least 6 characters."); ok = false;
    } else setPwErr("");
    return ok;
  }

  /** Sends (or re-sends) the email for the current code step: our own code email first, the built-in one if ours isn't set up. */
  async function sendCode(kind: "signup" | "recovery"): Promise<boolean> {
    const addr = email.trim();
    const own = await codeApi({ action: "send", email: addr, purpose: kind });
    if (own !== "fallback") {
      setSource("own");
      if (own.status === 200) { setCooldown(own.data.retryAfter ?? RESEND_COOLDOWN); return true; }
      if (own.status === 429) setCooldown(own.data.retryAfter ?? RESEND_COOLDOWN);
      setErr(own.data.error ?? "Couldn't send the email. Try again in a moment.");
      return false;
    }
    setSource("builtin");
    const { error } = kind === "signup"
      ? await supabase.auth.resend({ type: "signup", email: addr, options: { emailRedirectTo: window.location.origin } })
      : await supabase.auth.resetPasswordForEmail(addr, { redirectTo: `${window.location.origin}/?reset=1` });
    if (error) {
      if (isRateLimited(error)) setCooldown(waitSecondsFrom(error) ?? RESEND_COOLDOWN);
      // For a reset, say nothing about whether the account exists.
      if (kind === "recovery" && !isRateLimited(error)) { setCooldown(RESEND_COOLDOWN); return true; }
      setErr(codeErrorMessage(error, "send"));
      return false;
    }
    setCooldown(RESEND_COOLDOWN);
    return true;
  }

  async function resend() {
    if (cooldown > 0 || loading) return;
    setErr(""); setInfo(""); setLoading(true);
    const ok = await sendCode(mode === "verify-signup" ? "signup" : "recovery");
    setLoading(false);
    if (ok) setInfo("A new code is on its way. Use the newest email.");
  }

  async function verify() {
    if (!isCompleteCode(code)) { setErr(`Enter the ${CODE_MIN}-digit code from the email.`); return; }
    const reset = mode === "reset-code";
    if (source === "own") { await verifyOwn(reset); return; }
    setLoading(true);
    // The reset screen needs this flag once the code signs the player in.
    if (reset) window.sessionStorage.setItem(RESET_KEY, "1");
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: reset ? "recovery" : "signup" });
    setLoading(false);
    if (error) {
      if (reset) clearResetFlag();
      setErr(codeErrorMessage(error, "verify"));
      return;
    }
    // Signed in: the page switches to the app (or to "choose a new password").
  }

  /** Checks a code from our own email, then signs the player in. */
  async function verifyOwn(reset: boolean) {
    if (reset) {
      if (newPw.length < 6) { setErr("Password must be at least 6 characters."); return; }
      if (newPw !== newPw2) { setErr("The two passwords don't match."); return; }
    }
    setLoading(true);
    const addr = email.trim();
    const res = await codeApi({ action: "verify", email: addr, purpose: reset ? "recovery" : "signup", code, ...(reset ? { password: newPw } : password ? { password } : {}) });
    if (res === "fallback" || res.status !== 200) {
      setLoading(false);
      setErr(res === "fallback" ? "Couldn't check that code. Try again in a moment." : (res.data.error ?? "Couldn't check that code. Try again in a moment."));
      return;
    }
    const pw = reset ? newPw : password;
    const { error } = pw ? await supabase.auth.signInWithPassword({ email: addr, password: pw }) : { error: new Error("no password") };
    setLoading(false);
    if (error) {
      go("in");
      setInfo(reset ? "Password changed. Sign in with your new password." : "Email verified. Sign in to continue.");
    }
    // Otherwise signed in: the page switches to the app.
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setInfo("");
    if (isCodeStep) { await verify(); return; }
    if (mode === "forgot") {
      if (!validEmail()) return;
      setLoading(true);
      const ok = await sendCode("recovery");
      setLoading(false);
      if (ok) {
        go("reset-code");
        // Same message whether or not the account exists, so nobody can test which emails have accounts.
        setInfo("If an account uses that email, we've sent it a code.");
      }
      return;
    }
    if (!validate()) return;
    setLoading(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          if (isEmailNotConfirmed(error)) {
            go("verify-signup");
            if (await sendCode("signup")) setInfo("Verify your email first. We've sent you a code.");
            return;
          }
          throw error;
        }
      } else {
        const own = await codeApi({ action: "signup", email: email.trim(), password });
        if (own !== "fallback") {
          if (own.status === 200 || own.status === 429) {
            setSource("own");
            go("verify-signup");
            setCooldown(own.data.retryAfter ?? RESEND_COOLDOWN);
            if (own.status === 200) setInfo("Account created. We've sent a code to your email.");
            else setErr(own.data.error ?? "Wait a minute before asking for another code.");
          } else {
            setErr(own.data.error ?? "Something went wrong. Try again in a moment.");
          }
          return;
        }
        setSource("builtin");
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          // An existing, confirmed email comes back with no identities and no email is sent.
          if (data.user && (data.user.identities?.length ?? 0) === 0) {
            setErr("An account with that email already exists. Try signing in.");
            return;
          }
          go("verify-signup");
          setCooldown(RESEND_COOLDOWN);
          setInfo("Account created. We've sent a code to your email.");
        }
      }
    } catch (e: any) {
      const msg = e?.message ?? "Something went wrong";
      if (isRateLimited(e)) {
        setErr("Too many attempts, please wait a moment.");
      } else if (/invalid login credentials/i.test(msg)) {
        setErr("Email or password is incorrect.");
      } else if (/already registered|already.*exist/i.test(msg)) {
        setErr("An account with that email already exists. Try signing in.");
      } else {
        setErr(msg);
      }
    } finally { setLoading(false); }
  }

  const title = mode === "verify-signup" ? "Verify your email" : mode === "reset-code" ? "Enter your code" : "Ember Chronicle";
  const subtitle = mode === "verify-signup" ? "One step before your journal opens"
    : mode === "reset-code" ? "To choose a new password"
    : "A journal forged in divine flame";
  const submitLabel = loading ? "Working…"
    : mode === "in" ? "Sign In"
    : mode === "up" ? "Create Account"
    : mode === "forgot" ? "Send Code"
    : mode === "verify-signup" ? "Verify Email"
    : source === "own" ? "Save New Password" : "Check Code";

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative">
      <Embers />
      <form onSubmit={submit} noValidate className="j-page p-6 pl-8 sm:p-10 w-full max-w-md relative">
        <div className="j-spine" />
        <div className="sm:pl-6">
          <h1 className={`j-h ${isCodeStep ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"} text-center mb-1`}>{title}</h1>
          <p className="text-center text-[var(--color-muted)] italic mb-6">{subtitle}</p>
          <div className="j-divider-ornate">✦ ✦ ✦</div>
          {fromGuest && !isCodeStep && (
            <p className="text-sm text-[var(--color-muted)] mb-3" data-testid="guest-carry-note">
              The characters you made as a guest move into your account once you're in.
            </p>
          )}

          {isCodeStep ? (
            <>
              <p className="text-sm text-[var(--color-muted)] mb-3">
                {mode === "verify-signup" ? "We sent a code to " : "If an account uses "}
                <span className="text-[var(--color-flame)] break-all">{email.trim()}</span>
                {mode === "verify-signup" ? ". Enter it below." : ", a code is on its way. Enter it below."}
              </p>
              <label className="block mb-2">
                <span className="text-sm text-[var(--color-muted)] block mb-1">Code from the email</span>
                <input className="j-input text-center text-2xl tracking-[0.4em]" type="text" inputMode="numeric"
                  autoComplete="one-time-code" autoFocus placeholder="••••••" maxLength={CODE_MAX + 4}
                  value={code} aria-describedby="code-help"
                  onChange={(e) => { setCode(normalizeCode(e.target.value)); if (err) setErr(""); }} />
              </label>
              <div id="code-help" className="text-[10px] text-[var(--color-muted)] italic">
                {source === "own"
                  ? "It works for 10 minutes. Check your spam folder too."
                  : "Check your spam folder too. If the email has a link instead of a code, opening the link works as well."}
              </div>
              {mode === "reset-code" && source === "own" && (
                <>
                  <label className="block mt-4 mb-3">
                    <span className="text-sm text-[var(--color-muted)] block mb-1">New password</span>
                    <input className="j-input" type="password" autoComplete="new-password" minLength={6} maxLength={72}
                      value={newPw} onChange={(e) => { setNewPw(e.target.value); if (err) setErr(""); }} />
                    <div className="text-[10px] text-[var(--color-muted)] mt-1 italic">At least 6 characters.</div>
                  </label>
                  <label className="block mb-2">
                    <span className="text-sm text-[var(--color-muted)] block mb-1">Type it again</span>
                    <input className="j-input" type="password" autoComplete="new-password" minLength={6} maxLength={72}
                      value={newPw2} onChange={(e) => { setNewPw2(e.target.value); if (err) setErr(""); }} />
                  </label>
                </>
              )}
            </>
          ) : (
            <>
              <label className="block mb-3">
                <span className="text-sm text-[var(--color-muted)] block mb-1">Email</span>
                <input className="j-input" type="email" required value={email} autoComplete="email"
                  onChange={(e) => { setEmail(e.target.value); if (emailErr) setEmailErr(""); }}
                  maxLength={255} />
                {emailErr && <div className="text-[var(--color-blood)] text-xs mt-1">{emailErr}</div>}
              </label>
              {mode !== "forgot" && <label className="block mb-2">
                <span className="text-sm text-[var(--color-muted)] block mb-1">Password</span>
                <input className="j-input" type="password" required minLength={6} maxLength={72} value={password}
                  autoComplete={mode === "up" ? "new-password" : "current-password"}
                  onChange={(e) => { setPassword(e.target.value); if (pwErr) setPwErr(""); }} />
                <div className="text-[10px] text-[var(--color-muted)] mt-1 italic">At least 6 characters.</div>
                {pwErr && <div className="text-[var(--color-blood)] text-xs mt-1">{pwErr}</div>}
              </label>}
              {mode === "in" && (
                <button type="button" className="text-xs underline text-[var(--color-muted)] hover:text-[var(--color-flame)] py-2"
                  onClick={() => go("forgot")}>
                  Forgot your password?
                </button>
              )}
              {mode === "forgot" && <p className="text-sm text-[var(--color-muted)] mb-2">Enter your email and we'll send you a code to choose a new password.</p>}
            </>
          )}

          {err && <div className="j-affliction my-4 text-sm" role="alert">{err}</div>}
          {info && <div className="j-card my-4 text-sm italic text-[var(--color-flame)]" role="status">{info}</div>}

          <button className="j-btn w-full mb-3 mt-4" disabled={loading} type="submit">{submitLabel}</button>

          {isCodeStep ? (
            <>
              <button type="button" className="j-btn-ghost j-btn w-full mb-3" disabled={loading || cooldown > 0} onClick={resend}>
                {cooldown > 0 ? `Send a new code in ${cooldown}s` : "Send a new code"}
              </button>
              <button type="button" className="text-xs underline text-[var(--color-muted)] hover:text-[var(--color-flame)] py-2 w-full"
                onClick={() => go(mode === "verify-signup" ? "up" : "forgot")}>
                Wrong email? Change it
              </button>
              <button type="button" className="text-xs underline text-[var(--color-muted)] hover:text-[var(--color-flame)] py-1 w-full"
                onClick={() => go("in")}>
                Back to sign in
              </button>
            </>
          ) : (
            <button type="button" className="j-btn-ghost j-btn w-full"
              onClick={() => go(mode === "in" ? "up" : "in")}>
              {mode === "in" ? "No account yet? Create one" : "Back to sign in"}
            </button>
          )}
          {onBack && !isCodeStep && (
            <button type="button" className="text-xs underline text-[var(--color-muted)] hover:text-[var(--color-flame)] py-2 w-full mt-1"
              onClick={onBack} data-testid="auth-back">
              {fromGuest ? "Back to exploring as a guest" : "Back to the welcome page"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** Shown after a password-reset link or code signs the user in. */
export function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (password.length < 6) { setErr("Password must be at least 6 characters."); return; }
    if (password !== confirm) { setErr("The two passwords don't match."); return; }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) { setErr(/same|different/i.test(error.message) ? "Choose a password you haven't used here before." : "Couldn't save the new password. Sign out, ask for a new reset code and try again."); return; }
    clearResetFlag();
    onDone();
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative">
      <Embers />
      <form onSubmit={submit} noValidate className="j-page p-6 pl-8 sm:p-10 w-full max-w-md relative">
        <div className="j-spine" />
        <div className="sm:pl-6">
          <h1 className="j-h text-2xl sm:text-3xl text-center mb-1">Choose a new password</h1>
          <p className="text-center text-[var(--color-muted)] italic mb-6">Your email is confirmed. Pick a new password.</p>
          <label className="block mb-3">
            <span className="text-sm text-[var(--color-muted)] block mb-1">New password</span>
            <input className="j-input" type="password" autoComplete="new-password" minLength={6} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="block mb-3">
            <span className="text-sm text-[var(--color-muted)] block mb-1">Type it again</span>
            <input className="j-input" type="password" autoComplete="new-password" minLength={6} maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {err && <div className="j-affliction my-4 text-sm" role="alert">{err}</div>}
          <button className="j-btn w-full mt-2" disabled={loading} type="submit">{loading ? "Saving…" : "Save New Password"}</button>
          <button type="button" className="j-btn j-btn-ghost w-full mt-3" onClick={() => { clearResetFlag(); onDone(); }}>Skip for now</button>
        </div>
      </form>
    </div>
  );
}
