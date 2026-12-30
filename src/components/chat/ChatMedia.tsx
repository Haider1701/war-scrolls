import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/lib/db";
import { isGuest } from "@/lib/guest";
import {
  CHAT_BUCKET, EMBER_STICKERS, EMOJI_GROUPS, MAX_UPLOAD_BYTES, MAX_VOICE_SECONDS,
  audioContentType, audioExt, chatMediaPath, clockSeconds, emberStickerMessage, gifMessage, giphyStickerMessage,
  imageExt, imageMessage, mediaFilePath, parseChatMedia, voiceMessage,
} from "@/lib/chatMedia";
import type { GifResult, GiphyKind } from "@/lib/gifSearch";
import {
  ArrowLeftIcon, ImageIcon, LoaderIcon, MicIcon, PlusIcon, SearchIcon, SendIcon, SmileIcon, SquareIcon, StickerIcon, Trash2Icon,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Showing messages

const signed = new Map<string, { url: string; until: number }>();

/** A short-lived link to a chat file (the bucket is private). */
function useSignedUrl(path: string | null) {
  const [url, setUrl] = useState<string | null>(() => {
    const hit = path ? signed.get(path) : undefined;
    return hit && hit.until > Date.now() ? hit.url : null;
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!path) return;
    const hit = signed.get(path);
    if (hit && hit.until > Date.now()) { setUrl(hit.url); return; }
    let alive = true;
    void supabase.storage.from(CHAT_BUCKET).createSignedUrl(path, 3600).then(({ data, error }) => {
      if (!alive) return;
      if (error || !data?.signedUrl) { setFailed(true); return; }
      signed.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60_000 });
      setUrl(data.signedUrl);
    });
    return () => { alive = false; };
  }, [path]);
  return { url, failed };
}

function ChatPhoto({ path }: { path: string }) {
  const { url, failed } = useSignedUrl(path);
  if (failed) return <span className="chat-media-missing">Photo isn't available</span>;
  if (!url) return <span className="chat-media-loading">Loading photo…</span>;
  return (
    <a className="chat-photo" href={url} target="_blank" rel="noopener noreferrer" aria-label="Open the photo full size">
      <img src={url} alt="Photo shared in chat" loading="lazy" decoding="async" />
    </a>
  );
}

function ChatVoice({ path, seconds }: { path: string; seconds: number }) {
  const { url, failed } = useSignedUrl(path);
  if (failed) return <span className="chat-media-missing">Voice message isn't available</span>;
  return (
    <span className="chat-voice">
      <MicIcon aria-hidden="true" className="j-ico" />
      {url ? <audio controls preload="metadata" src={url} aria-label={`Voice message${seconds ? `, ${clockSeconds(seconds)}` : ""}`} /> : <span className="chat-media-loading">Loading…</span>}
      {seconds > 0 && <span className="chat-voice-len">{clockSeconds(seconds)}</span>}
    </span>
  );
}

/** A chat message: its text, or its GIF, photo, voice message or sticker. */
export function ChatMessageBody({ body, className = "" }: { body: string; className?: string }) {
  const media = parseChatMedia(body);
  if (!media) return <span className={className}>{body}</span>;
  if (media.kind === "gif") {
    return (
      <figure className="chat-gif">
        <img src={media.url} alt={media.title ? `GIF: ${media.title}` : "GIF"} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        <figcaption>GIPHY</figcaption>
      </figure>
    );
  }
  if (media.kind === "image") return <ChatPhoto path={media.path} />;
  if (media.kind === "voice") return <ChatVoice path={media.path} seconds={media.seconds} />;
  if ("sticker" in media) {
    return (
      <span className="chat-sticker" role="img" aria-label={`Sticker: ${media.sticker.text}`}>
        <span className="chat-sticker-icon" aria-hidden>{media.sticker.icon}</span>
        <span className="chat-sticker-text" aria-hidden>{media.sticker.text}</span>
      </span>
    );
  }
  return <img className="chat-sticker-img" src={media.url} alt={media.title ? `Sticker: ${media.title}` : "Sticker"} loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
}

/** Removes the stored file of a deleted photo or voice message (best effort). */
export async function removeChatFile(body: string) {
  const path = mediaFilePath(body);
  if (path) await supabase.storage.from(CHAT_BUCKET).remove([path]).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// The composer's buttons

/** Opens a grid of emojis; picking one hands it back and leaves the picker open. */
export function EmojiButton({ onPick, disabled }: { onPick: (emoji: string) => void; disabled?: boolean }) {
  const [group, setGroup] = useState(EMOJI_GROUPS[0].id);
  const current = EMOJI_GROUPS.find((g) => g.id === group) ?? EMOJI_GROUPS[0];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="chat-tool" aria-label="Add an emoji" title="Emoji" disabled={disabled}>
          <SmileIcon aria-hidden="true" className="j-ico" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="chat-pop z-[130] w-[min(20rem,calc(100vw-1.5rem))] p-2" side="top" align="start" collisionPadding={12}
        onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="chat-pop-tabs" role="tablist" aria-label="Emoji groups">
          {EMOJI_GROUPS.map((g) => (
            <button key={g.id} type="button" role="tab" aria-selected={g.id === group} aria-label={g.label} title={g.label}
              onClick={() => setGroup(g.id)}>{g.icon}</button>
          ))}
        </div>
        <div className="chat-emoji-grid" role="group" aria-label={`${current.label} emojis`}>
          {current.emojis.map((e) => (
            <button key={e} type="button" aria-label={e} onClick={() => onPick(e)}>{e}</button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type SearchState = "idle" | "loading" | "ready" | "off" | "rejected" | "error" | "guest";

async function searchGiphy(q: string, kind: GiphyKind): Promise<{ configured: boolean; rejected?: boolean; gifs: GifResult[] }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(`/api/gifs?type=${kind}&q=${encodeURIComponent(q)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (body && body.configured === false) return { configured: false, rejected: body.rejected === true, gifs: [] };
  if (!res.ok || !body) throw new Error(body?.error ?? "GIF search isn't available right now.");
  return { configured: true, gifs: Array.isArray(body.gifs) ? body.gifs : [] };
}

/** GIPHY search (trending first) for GIFs or stickers. */
function GiphyPanel({ kind, onPick }: { kind: GiphyKind; onPick: (g: GifResult) => void }) {
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<GifResult[]>([]);
  const [state, setState] = useState<SearchState>("idle");
  const [error, setError] = useState("");
  const asked = useRef(0);
  const what = kind === "stickers" ? "stickers" : "GIFs";

  useEffect(() => {
    if (isGuest()) { setState("guest"); return; }
    const id = ++asked.current;
    const t = window.setTimeout(() => {
      setState("loading");
      searchGiphy(q, kind).then(
        (r) => { if (id !== asked.current) return; setGifs(r.gifs); setState(r.configured ? "ready" : r.rejected ? "rejected" : "off"); },
        (e: Error) => { if (id !== asked.current) return; setError(e.message); setState("error"); },
      );
    }, q ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [q, kind]);

  if (state === "off") return <p className="chat-pop-note">GIPHY {what} aren't set up yet.{kind === "stickers" ? " The Ember stickers still work." : " Emojis still work."}</p>;
  if (state === "rejected") return <p className="chat-pop-note">GIPHY didn't accept the key. Check GIPHY_API_KEY in the project's secrets.</p>;
  if (state === "guest") return <p className="chat-pop-note">Make a free account to send {what}.</p>;
  return (
    <>
      <label className="chat-gif-search">
        <SearchIcon aria-hidden="true" className="j-ico" />
        <span className="sr-only">Search {what}</span>
        <input className="j-input" type="search" placeholder={`Search GIPHY ${what}…`} value={q} maxLength={50} autoFocus
          onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className={`chat-gif-grid${kind === "stickers" ? " is-stickers" : ""}`} aria-live="polite" aria-busy={state === "loading"}>
        {state === "error" && <p className="chat-pop-note">{error}</p>}
        {state === "loading" && gifs.length === 0 && <p className="chat-pop-note">Searching…</p>}
        {state === "ready" && gifs.length === 0 && <p className="chat-pop-note">Nothing found. Try other words.</p>}
        {gifs.map((g) => (
          <button key={g.id} type="button" aria-label={`Send ${kind === "stickers" ? "sticker" : "GIF"}${g.title ? `: ${g.title}` : ""}`} title={g.title}
            onClick={() => onPick(g)}>
            <img src={g.preview} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          </button>
        ))}
      </div>
      <p className="chat-pop-credit">Powered by GIPHY</p>
    </>
  );
}

/** The GIF button next to the message box; picking a GIF sends it straight away. */
export function GifButton({ onSend, disabled }: { onSend: (body: string) => Promise<boolean> | void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="chat-tool chat-tool-gif" aria-label="Send a GIF" title="GIF" disabled={disabled}>
          <span aria-hidden>GIF</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="chat-pop z-[130] w-[min(22rem,calc(100vw-1.5rem))] p-2" side="top" align="start" collisionPadding={12}>
        {open && <GiphyPanel kind="gifs" onPick={(g) => { const body = gifMessage({ url: g.url, title: g.title }); setOpen(false); if (body) void onSend(body); }} />}
      </PopoverContent>
    </Popover>
  );
}

function StickerPanel({ onSend }: { onSend: (body: string) => void }) {
  const [tab, setTab] = useState<"ember" | "giphy">("ember");
  return (
    <>
      <div className="chat-pop-tabs" role="tablist" aria-label="Sticker packs">
        <button type="button" role="tab" aria-selected={tab === "ember"} onClick={() => setTab("ember")}>Ember</button>
        <button type="button" role="tab" aria-selected={tab === "giphy"} onClick={() => setTab("giphy")}>GIPHY</button>
      </div>
      {tab === "ember" ? (
        <div className="chat-sticker-grid" role="group" aria-label="Ember stickers">
          {EMBER_STICKERS.map((s) => (
            <button key={s.id} type="button" aria-label={`Send sticker: ${s.text}`} onClick={() => { const b = emberStickerMessage(s.id); if (b) onSend(b); }}>
              <span className="chat-sticker-icon" aria-hidden>{s.icon}</span>
              <span className="chat-sticker-text" aria-hidden>{s.text}</span>
            </button>
          ))}
        </div>
      ) : (
        <GiphyPanel kind="stickers" onPick={(g) => { const b = giphyStickerMessage({ url: g.url, title: g.title }); if (b) onSend(b); }} />
      )}
    </>
  );
}

function uploadError(err: { message?: string; statusCode?: string | number } | null | undefined): string {
  const msg = (err?.message ?? "").toLowerCase();
  if (msg.includes("bucket not found")) return "Photos and voice messages need a small database update first.";
  if (msg.includes("exceeded") || msg.includes("too large") || String(err?.statusCode) === "413") return "That file is too big. The limit is 8 MB.";
  if (msg.includes("mime") || msg.includes("not supported")) return "That kind of file can't be sent.";
  if (msg.includes("row-level security") || msg.includes("unauthorized") || msg.includes("403")) return "You can't send files in this chat. Check that your account is verified.";
  return "Couldn't upload that. Check your connection and try again.";
}

/** Big phone photos are shrunk before upload, so they send fast on mobile data. */
async function preparePhoto(file: File): Promise<{ blob: Blob; ext: string; type: string } | null> {
  const ext = imageExt(file.type);
  if (!ext) return null;
  if (ext === "gif" || typeof document === "undefined") return { blob: file, ext, type: file.type };
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1600;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1_500_000) { bitmap.close?.(); return { blob: file, ext, type: file.type }; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    return blob ? { blob, ext: "jpg", type: "image/jpeg" } : { blob: file, ext, type: file.type };
  } catch {
    return { blob: file, ext, type: file.type };
  }
}

const RECORD_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

/** Record, listen back, then send or throw away. Stops by itself at the time limit. */
function VoiceRecorder({ onDone, upload }: { onDone: () => void; upload: (blob: Blob, ext: string, type: string, seconds: number) => Promise<boolean> }) {
  const [phase, setPhase] = useState<"idle" | "recording" | "ready" | "sending">("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const clip = useRef<{ blob: Blob; type: string } | null>(null);
  const started = useRef(0);
  const timer = useRef<number | null>(null);

  function stopTracks() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (timer.current) { window.clearInterval(timer.current); timer.current = null; }
  }
  // Closing the picker mid-recording stops the microphone and throws the clip away.
  useEffect(() => () => {
    const r = rec.current;
    if (r) { r.onstop = null; if (r.state === "recording") { try { r.stop(); } catch { /* already stopped */ } } }
    stopTracks();
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function start() {
    setError("");
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) { setError("This browser can't record voice messages."); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Allow the microphone to record a voice message.");
      return;
    }
    const mimeType = RECORD_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
    const r = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined);
    chunks.current = [];
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      stopTracks();
      const type = r.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunks.current, { type });
      clip.current = { blob, type };
      setSeconds(Math.min(MAX_VOICE_SECONDS, (Date.now() - started.current) / 1000));
      setPreview(URL.createObjectURL(blob));
      setPhase("ready");
    };
    rec.current = r;
    started.current = Date.now();
    setSeconds(0);
    r.start(250);
    setPhase("recording");
    timer.current = window.setInterval(() => {
      const s = (Date.now() - started.current) / 1000;
      setSeconds(s);
      if (s >= MAX_VOICE_SECONDS) stop();
    }, 250);
  }

  function stop() { if (rec.current?.state === "recording") rec.current.stop(); }

  function discard() {
    clip.current = null;
    setPreview(null);
    setSeconds(0);
    setPhase("idle");
  }

  async function send() {
    if (!clip.current || seconds < 0.5) { setError("That was too short. Try again."); discard(); return; }
    setPhase("sending");
    const ext = audioExt(clip.current.type);
    const ok = await upload(clip.current.blob, ext, audioContentType(ext), seconds);
    if (ok) { discard(); onDone(); } else setPhase("ready");
  }

  return (
    <div className="chat-voice-rec" aria-live="polite">
      {phase === "idle" && (
        <button type="button" className="j-btn w-full" onClick={() => void start()}><MicIcon aria-hidden="true" className="j-ico" /> Start recording</button>
      )}
      {phase === "recording" && (
        <>
          <p className="chat-rec-live"><span className="chat-rec-dot" aria-hidden /> Recording {clockSeconds(seconds)} / {clockSeconds(MAX_VOICE_SECONDS)}</p>
          <button type="button" className="j-btn w-full" onClick={stop}><SquareIcon aria-hidden="true" className="j-ico" /> Stop</button>
        </>
      )}
      {(phase === "ready" || phase === "sending") && preview && (
        <>
          <audio controls src={preview} className="w-full" aria-label="Listen before sending" />
          <div className="flex gap-2 mt-2">
            <button type="button" className="j-btn-ghost flex-1" onClick={discard} disabled={phase === "sending"}><Trash2Icon aria-hidden="true" className="j-ico" /> Discard</button>
            <button type="button" className="j-btn flex-1" onClick={() => void send()} disabled={phase === "sending"}>
              {phase === "sending" ? <><LoaderIcon aria-hidden="true" className="j-ico animate-spin" /> Sending…</> : <><SendIcon aria-hidden="true" className="j-ico" /> Send {clockSeconds(seconds)}</>}
            </button>
          </div>
        </>
      )}
      {error && <p className="chat-pop-note" role="alert">{error}</p>}
    </div>
  );
}

type AttachView = "menu" | "voice" | "sticker" | "gif";

/**
 * The "+" next to the message box, like Discord's: send a photo, a voice
 * message, a sticker or a GIF. Photos and voice messages go to the private
 * chat-media bucket first; a secret message's file goes in the recipient's folder.
 */
export function AttachButton({
  campaignId, userId, recipientId, onSend, onError, disabled,
}: {
  campaignId: string;
  userId: string;
  /** Set for a secret message, so only the two people in it can open the file. */
  recipientId?: string | null;
  onSend: (body: string) => Promise<boolean>;
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AttachView>("menu");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const guest = isGuest();

  function close() { setOpen(false); setView("menu"); }

  async function uploadAndSend(blob: Blob, ext: string, type: string, makeBody: (path: string) => string | null): Promise<boolean> {
    if (blob.size > MAX_UPLOAD_BYTES) { onError("That file is too big. The limit is 8 MB."); return false; }
    const path = chatMediaPath(campaignId, userId, ext, recipientId);
    const body = makeBody(path);
    if (!body) { onError("That file can't be sent."); return false; }
    const { error } = await supabase.storage.from(CHAT_BUCKET).upload(path, blob, { contentType: type, upsert: false, cacheControl: "3600" });
    if (error) { onError(uploadError(error as any)); return false; }
    const ok = await onSend(body);
    if (!ok) await supabase.storage.from(CHAT_BUCKET).remove([path]).catch(() => undefined);
    return ok;
  }

  async function pickPhoto(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    setBusy(true);
    const photo = await preparePhoto(file);
    if (!photo) { setBusy(false); onError("Send a PNG, JPG, WebP or GIF picture."); return; }
    await uploadAndSend(photo.blob, photo.ext, photo.type, imageMessage);
    setBusy(false);
  }

  const item = (icon: React.ReactNode, label: string, hint: string, onClick: () => void) => (
    <button type="button" role="menuitem" className="chat-attach-item" onClick={onClick}>
      <span className="chat-attach-icon" aria-hidden>{icon}</span>
      <span><b>{label}</b><small>{hint}</small></span>
    </button>
  );

  return (
    <>
      <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => void pickPhoto(e.target.files?.[0])} />
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setView("menu"); }}>
        <PopoverTrigger asChild>
          <button type="button" className="chat-tool chat-tool-plus" aria-label="Send a photo, voice message, sticker or GIF" title="Add" disabled={disabled || busy}>
            {busy ? <LoaderIcon aria-hidden="true" className="j-ico animate-spin" /> : <PlusIcon aria-hidden="true" className="j-ico" />}
          </button>
        </PopoverTrigger>
        <PopoverContent className="chat-pop z-[130] w-[min(22rem,calc(100vw-1.5rem))] p-2" side="top" align="start" collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}>
          {view !== "menu" && (
            <button type="button" className="chat-attach-back" onClick={() => setView("menu")}>
              <ArrowLeftIcon aria-hidden="true" className="j-ico" /> {view === "voice" ? "Voice message" : view === "sticker" ? "Stickers" : "GIFs"}
            </button>
          )}
          {view === "menu" && (
            guest ? <p className="chat-pop-note">Make a free account to send photos, voice messages, stickers and GIFs.</p> : (
              <div className="chat-attach-menu" role="menu" aria-label="Add to your message">
                {item(<ImageIcon className="j-ico" />, "Photo", "From your phone or computer", () => { close(); fileInput.current?.click(); })}
                {item(<MicIcon className="j-ico" />, "Voice message", `Up to ${MAX_VOICE_SECONDS / 60} minutes`, () => setView("voice"))}
                {item(<StickerIcon className="j-ico" />, "Sticker", "Ember pack and GIPHY", () => setView("sticker"))}
                {item(<span className="chat-attach-gif">GIF</span>, "GIF", "Search GIPHY", () => setView("gif"))}
              </div>
            )
          )}
          {view === "voice" && (
            <VoiceRecorder onDone={close} upload={(blob, ext, type, secs) => uploadAndSend(blob, ext, type, (p) => voiceMessage(p, secs))} />
          )}
          {view === "sticker" && <StickerPanel onSend={(b) => { close(); void onSend(b); }} />}
          {view === "gif" && (
            <GiphyPanel kind="gifs" onPick={(g) => { const b = gifMessage({ url: g.url, title: g.title }); close(); if (b) void onSend(b); }} />
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}
