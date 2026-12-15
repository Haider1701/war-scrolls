import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Embers } from "./Embers";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A password-reset link opens the app at `/?reset=1`. The flag is kept for the
// browser tab, so the "choose a new password" screen shows once the link signs in.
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

export function AuthScreen() {
  const [mode, setMode] = useState<"in" | "up" | "forgot">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [loading, setLoading] = useState(false);

  function validate() {
    let ok = true;
    if (!EMAIL_RE.test(email.trim())) {
      setEmailErr("Enter a valid email address."); ok = false;
    } else setEmailErr("");
    if (password.length < 6) {
      setPwErr("Password must be at least 6 characters."); ok = false;
    } else setPwErr("");
    return ok;
  }

  async function sendReset() {
    if (!EMAIL_RE.test(email.trim())) { setEmailErr("Enter a valid email address."); return; }
    setEmailErr(""); setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/?reset=1` });
    setLoading(false);
    if (error && (error.status === 429 || /rate/i.test(error.message))) { setErr("Too many attempts, please wait a moment."); return; }
    // Same message whether or not the account exists, so nobody can test which emails have accounts.
    setInfo("If an account uses that email, a reset link is on its way. Open it on this device.");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setInfo("");
    if (mode === "forgot") { await sendReset(); return; }
    if (!validate()) return;
    setLoading(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          // Email confirmation required — try direct sign in (in case auto-confirm just hasn't propagated)
          const { error: sErr } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
          if (sErr) {
            setInfo("Account created. Check your email to confirm your account, then sign in.");
            setMode("in");
          }
        }
      }
    } catch (e: any) {
      const msg = e?.message ?? "Something went wrong";
      if (e?.status === 429 || /rate/i.test(msg)) {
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

  return (
    <div className="min-h-screen flex items-center justify-center p-6 relative">
      <Embers />
      <form onSubmit={submit} noValidate className="j-page p-10 w-full max-w-md relative">
        <div className="j-spine" />
        <div className="pl-6">
          <h1 className="j-h text-4xl text-center mb-1">Ember Codex</h1>
          <p className="text-center text-[var(--color-muted)] italic mb-6">
            A journal forged in divine flame
          </p>
          <div className="j-divider-ornate">✦ ✦ ✦</div>

          <label className="block mb-3">
            <span className="text-sm text-[var(--color-muted)] block mb-1">Email</span>
            <input className="j-input" type="email" required value={email}
              onChange={(e) => { setEmail(e.target.value); if (emailErr) setEmailErr(""); }}
              maxLength={255} />
            {emailErr && <div className="text-[var(--color-blood)] text-xs mt-1">{emailErr}</div>}
          </label>
          {mode !== "forgot" && <label className="block mb-2">
            <span className="text-sm text-[var(--color-muted)] block mb-1">Password</span>
            <input className="j-input" type="password" required minLength={6} maxLength={72} value={password}
              onChange={(e) => { setPassword(e.target.value); if (pwErr) setPwErr(""); }} />
            <div className="text-[10px] text-[var(--color-muted)] mt-1 italic">At least 6 characters.</div>
            {pwErr && <div className="text-[var(--color-blood)] text-xs mt-1">{pwErr}</div>}
          </label>}
          {mode === "in" && (
            <button type="button" className="text-xs underline text-[var(--color-muted)] hover:text-[var(--color-flame)] py-2"
              onClick={() => { setMode("forgot"); setErr(""); setInfo(""); setPwErr(""); }}>
              Forgot your password?
            </button>
          )}
          {mode === "forgot" && <p className="text-sm text-[var(--color-muted)] mb-2">Enter your email and we'll send you a link to choose a new password.</p>}

          {err && <div className="j-affliction my-4 text-sm">{err}</div>}
          {info && <div className="j-card my-4 text-sm italic text-[var(--color-flame)]">{info}</div>}

          <button className="j-btn w-full mb-3 mt-4" disabled={loading} type="submit">
            {loading ? "Working…" : mode === "in" ? "Sign In" : mode === "up" ? "Create Account" : "Send Reset Link"}
          </button>
          <button type="button" className="j-btn-ghost j-btn w-full"
            onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); setInfo(""); }}>
            {mode === "in" ? "No account yet? Create one" : "Back to sign in"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Shown after a password-reset link signs the user in. */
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
    if (error) { setErr(/same|different/i.test(error.message) ? "Choose a password you haven't used here before." : "Couldn't save the new password. Open the reset link again and retry."); return; }
    clearResetFlag();
    onDone();
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 relative">
      <Embers />
      <form onSubmit={submit} noValidate className="j-page p-10 w-full max-w-md relative">
        <div className="j-spine" />
        <div className="pl-6">
          <h1 className="j-h text-3xl text-center mb-1">Choose a new password</h1>
          <p className="text-center text-[var(--color-muted)] italic mb-6">You're signed in from your reset link.</p>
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
