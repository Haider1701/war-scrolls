import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { useToast } from "@/components/Toast";
import { CUSTOM_MAX, cleanWebhookUrl } from "@/lib/discord";
import { postToDiscord } from "@/lib/discordClient";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { CheckIcon, MessageSquareIcon } from "lucide-react";
import { GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;
type Status = { connected: boolean; link_end: string | null; notify_schedule: boolean; notify_recap: boolean; notify_handouts: boolean };
const TOGGLES: { key: "notify_schedule" | "notify_recap" | "notify_handouts"; label: string; help: string }[] = [
  { key: "notify_schedule", label: "Session dates", help: "New date polls and the time you pick" },
  { key: "notify_recap", label: "Session recaps", help: "Recaps you save from the DM writing tools" },
  { key: "notify_handouts", label: "Handouts", help: "Title only, and only handouts shown to everyone" },
];

/**
 * DM-only: link a Discord channel with a webhook. The link is stored on the
 * server; this page only ever shows its last 4 characters, and players can't read it.
 */
export function DiscordSettings({ campaignId }: { campaignId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [notReady, setNotReady] = useState(false);
  const [link, setLink] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    const { data, error: e } = await db.rpc("campaign_discord_status", { _campaign_id: campaignId });
    if (e) { if (isNotSetUp(e)) setNotReady(true); else setError(e.message); return; }
    setNotReady(false); setError("");
    const row = (Array.isArray(data) ? data[0] : data) as Status | undefined;
    setStatus(row ?? { connected: false, link_end: null, notify_schedule: true, notify_recap: true, notify_handouts: true });
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);

  async function save(url: string | null, next: Pick<Status, "notify_schedule" | "notify_recap" | "notify_handouts">) {
    setBusy(true);
    const { error: e } = await db.rpc("set_campaign_discord", {
      _campaign_id: campaignId, _url: url, _schedule: next.notify_schedule, _recap: next.notify_recap, _handouts: next.notify_handouts,
    });
    setBusy(false);
    if (e) { toast(e.message); return false; }
    await load();
    return true;
  }

  async function connect() {
    const url = cleanWebhookUrl(link);
    if (!url) { setError("That doesn't look like a Discord webhook link. It starts with https://discord.com/api/webhooks/"); return; }
    setError("");
    if (await save(url, status ?? { notify_schedule: true, notify_recap: true, notify_handouts: true })) {
      setLink("");
      const r = await postToDiscord(campaignId, "test");
      toast(r.ok ? "Linked. A test post went to your Discord channel." : `Linked, but the test post failed: ${r.error ?? "unknown error"}`);
    }
  }

  async function disconnect() {
    if (!window.confirm("Unlink Discord? Game updates will stop posting there.")) return;
    setBusy(true);
    const { error: e } = await db.rpc("clear_campaign_discord", { _campaign_id: campaignId });
    setBusy(false);
    if (e) toast(e.message); else { toast("Discord unlinked."); void load(); }
  }

  async function send(event: "test" | "custom") {
    setBusy(true);
    const r = await postToDiscord(campaignId, event, event === "custom" ? { text: message } : {});
    setBusy(false);
    if (r.ok && !r.skipped) { toast("Posted to Discord."); if (event === "custom") setMessage(""); }
    else toast(r.error ?? "Nothing was posted. Check that Discord is linked.");
  }

  return (
    <section className="j-card space-y-3">
      <div>
        <h3 className="j-h text-lg"><MessageSquareIcon aria-hidden="true" className="j-ico" /> Discord game updates</h3>
        <p className="text-sm text-[var(--color-muted)]">Post session dates, recaps and new handouts to your group's Discord channel. Only you can see or change this.</p>
      </div>
      {notReady ? <p className="text-sm text-[var(--color-muted)]">{NOT_SET_UP}</p> : !status ? <p className="text-sm italic text-[var(--color-muted)]">Loading…</p> : (
        <>
          {status.connected ? (
            <div className="flex items-center gap-2 flex-wrap text-sm">
              <span className="j-glow-text"><CheckIcon aria-hidden="true" className="j-ico" /> Linked</span>
              <span className="text-[var(--color-muted)]">webhook ending in …{status.link_end}</span>
              <button type="button" className="j-btn j-btn-ghost !py-1 text-xs" disabled={busy} onClick={() => void send("test")}>Send a test</button>
              <button type="button" className="j-btn j-btn-ghost !py-1 text-xs" disabled={busy} onClick={disconnect}>Unlink</button>
            </div>
          ) : (
            <details className="text-xs text-[var(--color-muted)]">
              <summary className="cursor-pointer">How do I get a webhook link?</summary>
              <ol className="list-decimal ml-5 mt-1 space-y-0.5">
                <li>In Discord, open the channel's settings (the gear next to its name).</li>
                <li>Go to Integrations, then Webhooks, then New Webhook.</li>
                <li>Press Copy Webhook URL and paste it below.</li>
              </ol>
              <p className="mt-1">You need permission to manage webhooks in that server.</p>
            </details>
          )}
          <div className="flex gap-2 flex-wrap">
            <input className="j-input flex-1 min-w-[14rem]" type="password" autoComplete="off" spellCheck={false} value={link} onChange={(e) => setLink(e.target.value)}
              placeholder={status.connected ? "Paste a new link to replace it" : "https://discord.com/api/webhooks/…"} aria-label="Discord webhook link" />
            <button type="button" className="j-btn" disabled={busy || !link.trim()} onClick={connect}>{status.connected ? "Replace" : "Link Discord"}</button>
          </div>
          {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
          <fieldset className="space-y-1" disabled={!status.connected || busy}>
            <legend className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-1">Post automatically</legend>
            {TOGGLES.map((t) => (
              <label key={t.key} className={`flex items-center gap-2 text-sm ${status.connected ? "" : "opacity-50"}`}>
                <input type="checkbox" checked={status[t.key]} onChange={(e) => void save(null, { ...status, [t.key]: e.target.checked })} />
                <span><GlyphLabel text={t.label} /></span>
                <span className="text-xs text-[var(--color-muted)]">· {t.help}</span>
              </label>
            ))}
          </fieldset>
          {status.connected && (
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]" htmlFor={`discord-msg-${campaignId}`}>Post a message</label>
              <textarea id={`discord-msg-${campaignId}`} className="j-input min-h-[70px]" maxLength={CUSTOM_MAX} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Bring your dice Friday, we start at 8!" />
              <div className="flex justify-between items-center">
                <span className="text-[10px] text-[var(--color-muted)]">{message.length}/{CUSTOM_MAX}</span>
                <button type="button" className="j-btn !py-1" disabled={busy || !message.trim()} onClick={() => void send("custom")}>Post to Discord</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
