import { useEffect, useRef, useState } from "react";
import { currentEntryScript, findEntryScript, isNewBuild, UPDATE_CHECK_MS } from "@/lib/appUpdate";

/**
 * When a new version is published while the app is open, offer a one-tap refresh.
 * Without this, a tab or installed app left open keeps running the old version.
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const booted = useRef<string | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    booted.current = currentEntryScript(document);
    if (!booted.current) return;
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible" || !navigator.onLine) return;
      busy = true;
      try {
        const res = await fetch("/", { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) return;
        if (isNewBuild(booted.current, findEntryScript(await res.text()))) setReady(true);
      } catch { /* offline or blocked: try again later */ } finally { busy = false; }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const timer = window.setInterval(check, UPDATE_CHECK_MS);
    const first = window.setTimeout(check, 15_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, []);

  if (!ready) return null;

  async function refresh() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch { /* reload anyway */ }
    window.location.reload();
  }

  return (
    <div role="status" aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-[70] flex items-center justify-center gap-3 px-4 py-3 text-sm"
      style={{ background: "var(--color-coal, #140d05)", borderTop: "1px solid rgba(255,106,0,0.45)", paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
      <span>A new version of Ember Chronicle is ready.</span>
      <button className="j-btn !py-1 !px-3" onClick={refresh}>Refresh</button>
      <button className="j-btn j-btn-ghost !py-1 !px-3" onClick={() => setReady(false)} aria-label="Not now">Later</button>
    </div>
  );
}
