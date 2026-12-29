import { useEffect, useRef, useState } from "react";
import {
  ACCOUNT_FEATURES,
  GUEST_BLOCKED_EVENT,
  GUEST_LEAVE_EVENT,
  type AccountFeature,
} from "@/lib/guest";
import { XIcon } from "lucide-react";

/**
 * Shown while someone explores as a guest: a slim bar saying their work stays on this
 * device, and the "make a free account" prompt when they try something that needs one.
 */
export function GuestLayer({
  onSignUp,
  onSignIn,
  onLeave,
}: {
  onSignUp: () => void;
  onSignIn: () => void;
  onLeave: () => void;
}) {
  const [feature, setFeature] = useState<AccountFeature | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onBlocked = (e: Event) => {
      const f = (e as CustomEvent).detail?.feature as AccountFeature | undefined;
      setFeature(f && f in ACCOUNT_FEATURES ? f : "table");
    };
    const onLeaveAsk = () => setConfirmLeave(true);
    window.addEventListener(GUEST_BLOCKED_EVENT, onBlocked);
    window.addEventListener(GUEST_LEAVE_EVENT, onLeaveAsk);
    return () => {
      window.removeEventListener(GUEST_BLOCKED_EVENT, onBlocked);
      window.removeEventListener(GUEST_LEAVE_EVENT, onLeaveAsk);
    };
  }, []);

  useEffect(() => {
    if (feature) primaryRef.current?.focus();
  }, [feature]);

  return (
    <>
      <div
        className="relative z-[70] flex flex-wrap min-[360px]:flex-nowrap items-center justify-center gap-x-1.5 sm:gap-x-3 gap-y-1 px-2 sm:px-3 py-1.5 text-sm whitespace-nowrap border-b border-[rgba(255,106,0,0.3)] bg-[rgba(20,12,4,0.92)] backdrop-blur"
        role="region"
        aria-label="Guest mode"
        data-testid="guest-bar"
      >
        {/* One line on every screen: tablets get shorter words so the bar never wraps to two rows. */}
        <span className="min-w-0 truncate text-[var(--color-muted)]">
          <span className="hidden lg:inline">
            You're exploring as a guest. Your work stays on this device.
          </span>
          <span className="hidden sm:inline lg:hidden">Guest: your work stays on this device.</span>
          <span className="sm:hidden">Guest</span>
        </span>
        <button className="j-btn j-btn-primary shrink-0 !py-0.5 !px-2 sm:!px-3 text-sm" onClick={onSignUp}>
          <span className="hidden lg:inline">Save it: create free account</span>
          <span className="lg:hidden">Save: free account</span>
        </button>
        <button className="j-btn j-btn-ghost shrink-0 !py-0.5 !px-2 sm:!px-3 text-sm" onClick={onSignIn}>
          Sign in
        </button>
        <button
          className="j-btn j-btn-ghost shrink-0 !py-0.5 !px-2 sm:!px-3 text-sm"
          onClick={() => setConfirmLeave(true)}
          aria-label="Leave guest mode"
          title="Leave guest mode"
        >
          <span className="hidden lg:inline">Leave guest mode</span>
          <span className="lg:hidden" aria-hidden>
            <XIcon aria-hidden="true" className="j-ico" />
          </span>
        </button>
      </div>

      {feature && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 p-3"
          onClick={() => setFeature(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-need-title"
            className="j-page w-full max-w-md p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setFeature(null);
            }}
          >
            <h2 id="guest-need-title" className="j-h text-xl j-glow-text">
              This needs a free account
            </h2>
            <p className="mt-2">
              <strong>{ACCOUNT_FEATURES[feature]}</strong> needs a free account.
            </p>
            <p className="mt-2 text-sm text-[var(--color-muted)]">
              It takes a minute, and the characters you made here move into it.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 justify-end">
              <button className="j-btn j-btn-ghost !py-1 text-sm" onClick={() => setFeature(null)}>
                Keep exploring
              </button>
              <button
                className="j-btn j-btn-ghost !py-1 text-sm"
                onClick={() => {
                  setFeature(null);
                  onSignIn();
                }}
              >
                Sign in
              </button>
              <button
                ref={primaryRef}
                className="j-btn !py-1 text-sm"
                onClick={() => {
                  setFeature(null);
                  onSignUp();
                }}
              >
                Create free account
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmLeave && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 p-3"
          onClick={() => setConfirmLeave(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="guest-leave-title"
            className="j-page w-full max-w-md p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="guest-leave-title" className="j-h text-xl">
              Leave guest mode?
            </h2>
            <p className="mt-2">
              What you made as a guest is deleted from this device. Make a free account first if you
              want to keep it.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 justify-end">
              <button
                className="j-btn j-btn-ghost !py-1 text-sm"
                onClick={() => setConfirmLeave(false)}
              >
                Stay
              </button>
              <button
                className="j-btn j-btn-ghost !py-1 text-sm"
                onClick={() => {
                  setConfirmLeave(false);
                  onSignUp();
                }}
              >
                Create account
              </button>
              <button
                className="j-btn !py-1 text-sm"
                onClick={() => {
                  setConfirmLeave(false);
                  onLeave();
                }}
              >
                Delete and leave
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
