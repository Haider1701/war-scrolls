import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { OfflineBanner } from "./OfflineBanner";

type Toast = { id: number; msg: string };
const Ctx = createContext<(msg: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg }]);
    // Longer messages stay up longer, so there's time to read them.
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), Math.min(7000, 2500 + msg.length * 45));
  }, []);
  const backOnline = useCallback(() => push("Back online. Your changes will save again."), [push]);
  return (
    <Ctx.Provider value={push}>
      {children}
      <OfflineBanner onBackOnline={backOnline} />
      <div className="fixed bottom-6 right-6 z-[90] flex flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="j-card j-fade px-4 py-2 j-glow-text" style={{ fontFamily: "var(--font-uncial)" }}>
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
