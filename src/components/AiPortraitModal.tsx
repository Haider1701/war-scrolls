import { useEffect, useRef, useState } from "react";
import { isGuest, requireAccount } from "@/lib/guest";
import { supabase } from "@/lib/db";
import {
  PORTRAIT_EXTRA_MAX, PORTRAIT_LIMIT, PORTRAIT_STYLE_LABELS, type PortraitStyle,
} from "@/lib/portraitPrompt";
import { SparklesIcon, XIcon } from "lucide-react";

type Result = { image?: string; mime?: string; used?: number; limit?: number; error?: string; limitReached?: boolean };

/** Base64 picture data -> a File the gallery can upload like any other image. */
function toFile(b64: string, mime: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  return new File([bytes], `ai-portrait.${ext}`, { type: mime });
}

/**
 * Makes a portrait from the character's race, class and background plus the
 * player's own words. Each player gets a few; the count is kept by the server.
 */
/** Turns the server's reply into what the modal shows, even when it isn't JSON (a timeout page). */
export function readPortraitReply(status: number, ok: boolean, body: Result | null): { picture?: { b64: string; mime: string }; error?: string } {
  if (ok && body?.image && body.mime) return { picture: { b64: body.image, mime: body.mime } };
  if (body?.error) return { error: body.error };
  if (status === 504 || status === 524 || status === 408) return { error: "The painter took too long. Try again." };
  if (status === 401) return { error: "Your sign-in expired. Sign in and try again." };
  return { error: "The portrait couldn't be made. Try again." };
}

const TIMEOUT_MS = 120_000;

export function AiPortraitModal({ characterId, onClose, onKeep }: {
  characterId: string;
  onClose: () => void;
  /** Saves the picture; resolves true when it was saved. */
  onKeep: (file: File, asCover: boolean) => Promise<boolean>;
}) {
  const [style, setStyle] = useState<PortraitStyle>("painted");
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [used, setUsed] = useState<number | null>(null);
  const [picture, setPicture] = useState<{ b64: string; mime: string } | null>(null);
  const [asCover, setAsCover] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await (supabase as any).from("ai_portrait_usage").select("used").eq("user_id", u.user.id).maybeSingle();
      if (alive) setUsed((data as { used?: number } | null)?.used ?? 0);
    })();
    return () => { alive = false; abortRef.current?.abort(); };
  }, []);

  const left = used === null ? null : Math.max(0, PORTRAIT_LIMIT - used);

  async function generate() {
    setBusy(true); setError(""); setPicture(null);
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, TIMEOUT_MS);
    try {
      if (isGuest()) { requireAccount("ai"); throw new Error("Make a free account to use AI tools."); }
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const res = await fetch("/api/generate-portrait", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ character_id: characterId, style, extra }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => null)) as Result | null;
      if (typeof body?.used === "number") setUsed(body.used);
      const reply = readPortraitReply(res.status, res.ok, body);
      if (reply.picture) setPicture(reply.picture); else setError(reply.error ?? "");
    } catch (e) {
      if (timedOut) setError("The painter took too long. Try again.");
      else if ((e as Error)?.name !== "AbortError") setError("Could not reach the server. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  async function keep() {
    if (!picture) return;
    setSaving(true); setError("");
    try {
      const saved = await onKeep(toFile(picture.b64, picture.mime), asCover);
      if (saved) onClose();
      else setError("The picture couldn't be saved. Try again, or download it and add it yourself.");
    } catch {
      setError("The picture couldn't be saved. Try again, or download it and add it yourself.");
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 bg-[rgba(8,5,2,0.75)] backdrop-blur-sm"
      role="dialog" aria-modal="true" aria-label="Make an AI portrait">
      <div className="j-page w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 md:p-7 relative">
        <div className="flex items-start gap-3 mb-2">
          <h2 className="j-h text-2xl flex-1"><SparklesIcon aria-hidden="true" className="j-ico" /> AI Portrait</h2>
          <button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button>
        </div>
        <p className="text-xs text-[var(--color-muted)] mb-4">
          {left === null ? "Checking how many you have left…" : left === 0 ? `You've made all ${PORTRAIT_LIMIT} of your AI portraits.` : `You can make ${left} more of ${PORTRAIT_LIMIT}.`}
          {" "}Uses your race, class and background. Your character's name isn't sent.
        </p>

        {picture ? (
          <div className="space-y-4">
            <img src={`data:${picture.mime};base64,${picture.b64}`} alt="AI portrait" className="w-full rounded border border-[rgba(255,106,0,0.35)]" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={asCover} onChange={(e) => setAsCover(e.target.checked)} />
              Make it the cover picture
            </label>
            {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
            <div className="flex gap-2 justify-end flex-wrap">
              <button className="j-btn j-btn-ghost" onClick={() => setPicture(null)} disabled={saving}>Discard</button>
              <a className="j-btn j-btn-ghost" href={`data:${picture.mime};base64,${picture.b64}`}
                download={`ai-portrait.${picture.mime === "image/png" ? "png" : picture.mime === "image/webp" ? "webp" : "jpg"}`}>Download</a>
              <button className="j-btn" onClick={keep} disabled={saving}>{saving ? "Saving…" : "Add to gallery"}</button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="text-xs uppercase tracking-widest text-[var(--color-muted)] mb-2">Style</div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(PORTRAIT_STYLE_LABELS) as PortraitStyle[]).map((s) => (
                  <button key={s} type="button" aria-pressed={style === s} onClick={() => setStyle(s)}
                    className={`px-3 py-1.5 rounded-xl text-sm border transition ${style === s ? "border-[var(--color-ember)] bg-[rgba(255,106,0,0.16)] j-glow-text" : "border-[rgba(255,106,0,0.25)] text-[var(--color-muted)] hover:border-[var(--color-ember)]"}`}>
                    {PORTRAIT_STYLE_LABELS[s]}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="text-xs uppercase tracking-widest text-[var(--color-muted)]">Their look (optional)</span>
              <textarea className="j-input mt-1 min-h-[80px]" maxLength={PORTRAIT_EXTRA_MAX} value={extra} onChange={(e) => setExtra(e.target.value)}
                placeholder="e.g. silver hair in a braid, scar over one eye, green cloak" />
              <span className="text-[10px] text-[var(--color-muted)]">{extra.length}/{PORTRAIT_EXTRA_MAX}</span>
            </label>
            {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
            <div className="flex gap-2 justify-end">
              <button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button>
              <button className="j-btn" onClick={generate} disabled={busy || left === 0}>
                {busy ? <span className="inline-flex items-center gap-2"><span className="j-spinner" /> Painting…</span> : <><SparklesIcon aria-hidden="true" className="j-ico" /> Make portrait</>}
              </button>
            </div>
            {busy && <p className="text-[10px] italic text-[var(--color-muted)] text-right">This can take up to a minute.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
