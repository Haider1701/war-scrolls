import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/lib/db";
import { isGuest } from "@/lib/guest";
import { EMOJI_GROUPS, parseGif, type ChatGif } from "@/lib/chatMedia";
import type { GifResult } from "@/lib/gifSearch";
import { ImageIcon, SearchIcon, SmileIcon } from "lucide-react";

/** A chat message's text, or its GIF when the message is a GIPHY GIF. */
export function ChatMessageBody({ body, className = "" }: { body: string; className?: string }) {
  const gif = parseGif(body);
  if (!gif) return <span className={className}>{body}</span>;
  return (
    <figure className="chat-gif">
      <img src={gif.url} alt={gif.title ? `GIF: ${gif.title}` : "GIF"} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      <figcaption>GIPHY</figcaption>
    </figure>
  );
}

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

type GifState = "idle" | "loading" | "ready" | "off" | "error" | "guest";

async function searchGifs(q: string): Promise<{ configured: boolean; gifs: GifResult[]; error?: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(`/api/gifs?q=${encodeURIComponent(q)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (body && body.configured === false) return { configured: false, gifs: [] };
  if (!res.ok || !body) throw new Error(body?.error ?? "GIF search isn't available right now.");
  return { configured: true, gifs: Array.isArray(body.gifs) ? body.gifs : [] };
}

/** Opens GIPHY search (trending first); picking a GIF sends it straight away. */
export function GifButton({ onPick, disabled }: { onPick: (gif: ChatGif) => void | Promise<void>; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<GifResult[]>([]);
  const [state, setState] = useState<GifState>("idle");
  const [error, setError] = useState("");
  const asked = useRef(0);

  useEffect(() => {
    if (!open) return;
    if (isGuest()) { setState("guest"); return; }
    const id = ++asked.current;
    const t = window.setTimeout(() => {
      setState("loading");
      searchGifs(q).then(
        (r) => { if (id !== asked.current) return; setGifs(r.gifs); setState(r.configured ? "ready" : "off"); },
        (e: Error) => { if (id !== asked.current) return; setError(e.message); setState("error"); },
      );
    }, q ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [open, q]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="chat-tool chat-tool-gif" aria-label="Send a GIF" title="GIF" disabled={disabled}>
          <ImageIcon aria-hidden="true" className="j-ico" /><span aria-hidden>GIF</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="chat-pop z-[130] w-[min(22rem,calc(100vw-1.5rem))] p-2" side="top" align="start" collisionPadding={12}>
        {state === "off" ? (
          <p className="chat-pop-note">GIFs aren't set up yet. Emojis still work.</p>
        ) : state === "guest" ? (
          <p className="chat-pop-note">Make a free account to send GIFs.</p>
        ) : (
          <>
            <label className="chat-gif-search">
              <SearchIcon aria-hidden="true" className="j-ico" />
              <span className="sr-only">Search GIFs</span>
              <input className="j-input" type="search" placeholder="Search GIPHY…" value={q} maxLength={50} autoFocus
                onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="chat-gif-grid" aria-live="polite" aria-busy={state === "loading"}>
              {state === "error" && <p className="chat-pop-note">{error}</p>}
              {state === "loading" && gifs.length === 0 && <p className="chat-pop-note">Searching…</p>}
              {state === "ready" && gifs.length === 0 && <p className="chat-pop-note">No GIFs found. Try other words.</p>}
              {gifs.map((g) => (
                <button key={g.id} type="button" aria-label={`Send GIF${g.title ? `: ${g.title}` : ""}`} title={g.title}
                  onClick={() => { setOpen(false); void onPick({ url: g.url, title: g.title }); }}>
                  <img src={g.preview} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                </button>
              ))}
            </div>
            <p className="chat-pop-credit">Powered by GIPHY</p>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
