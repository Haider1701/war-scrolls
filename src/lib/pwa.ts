/**
 * Register the service worker so the app can be installed on a phone or desktop.
 * Skipped in development, inside iframes (like the Lovable editor preview) and on plain http.
 */
export function shouldRegisterServiceWorker(env: {
  prod: boolean;
  protocol: string;
  hostname: string;
  inIframe: boolean;
  supported: boolean;
}): boolean {
  if (!env.prod || !env.supported || env.inIframe) return false;
  return env.protocol === "https:" || env.hostname === "localhost";
}

export function registerServiceWorker() {
  if (typeof window === "undefined") return;
  let inIframe = true;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  const ok = shouldRegisterServiceWorker({
    prod: import.meta.env.PROD,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    inIframe,
    supported: "serviceWorker" in navigator,
  });
  if (!ok) return;
  const go = () =>
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      /* installable is a nice-to-have */
    });
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}
