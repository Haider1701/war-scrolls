import { useEffect, useState } from "react";

/** A bar across the top while the device is offline, so players know edits won't save yet. */
export function OfflineBanner({ onBackOnline }: { onBackOnline?: () => void }) {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => { setOnline(true); onBackOnline?.(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, [onBackOnline]);
  if (online) return null;
  return (
    <div role="status" aria-live="polite"
      className="fixed inset-x-0 top-0 z-[60] px-4 py-2 text-center text-sm font-semibold text-white"
      style={{ background: "var(--color-blood, #8b1a1a)" }}>
      You're offline. Changes you make now won't be saved until you reconnect.
    </div>
  );
}
