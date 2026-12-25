import { useCallback, useEffect, useState } from "react";
import {
  codeTimeLeft,
  loadCodes,
  loadHelpers,
  removeHelper,
  setCode,
  type CampaignCodes,
  type CodeKind,
  type Helper,
} from "@/lib/coDm";
import { CheckIcon, ClipboardIcon, HandshakeIcon, PlusIcon, RotateCwIcon, UserIcon } from "lucide-react";

/**
 * Main DM only: invite a co-DM (a one-use code that works for 7 days) or let people
 * watch the game (a spectator code), and see or remove who joined that way.
 */
export function CampaignHelpersCard({ campaignId }: { campaignId: string }) {
  const [codes, setCodes] = useState<CampaignCodes | null>(null);
  const [helpers, setHelpers] = useState<Helper[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [c, h] = await Promise.all([loadCodes(campaignId), loadHelpers(campaignId)]);
    setCodes(c.codes);
    setHelpers(h.helpers);
    const e = c.error ?? h.error;
    if (e) setError(e);
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);

  async function change(kind: CodeKind, on: boolean) {
    setBusy(kind);
    setError("");
    const e = await setCode(campaignId, kind, on);
    setBusy(null);
    if (e) setError(e);
    void load();
  }

  async function remove(h: Helper) {
    const what = h.role === "co_dm" ? "co-DM" : "spectator";
    if (!window.confirm(`Remove ${h.display_name} as ${what}?`)) return;
    setError("");
    const e = await removeHelper(campaignId, h);
    if (e) setError(e);
    void load();
  }

  async function copy(code: string) {
    try { await navigator.clipboard.writeText(code); } catch { /* the code is on screen anyway */ }
    setCopied(code);
    window.setTimeout(() => setCopied((c) => (c === code ? null : c)), 1500);
  }

  const coDmLeft = codeTimeLeft(codes?.co_dm_code_until ?? null);
  const coDmCode = codes?.co_dm_code && coDmLeft ? codes.co_dm_code : null;
  const coDms = helpers.filter((h) => h.role === "co_dm");
  const watchers = helpers.filter((h) => h.role === "spectator");

  return (
    <section className="j-card space-y-4" aria-label="Co-DMs and spectators">
      <h3 className="j-h text-lg"><HandshakeIcon aria-hidden="true" className="j-ico" /> Co-DMs and spectators</h3>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}

      <div className="space-y-2">
        <div className="text-sm">
          <b>Co-DM</b>
          <span className="text-[var(--color-muted)]"> helps you run this campaign: maps, combat, quests, handouts, lore, loot and chat. Settings, invites, Discord, AI tools and players' private sheets stay with you. Up to 3.</span>
        </div>
        <CodeRow
          code={coDmCode}
          note={coDmCode ? `Works once, for ${coDmLeft}.` : "No co-DM code right now."}
          copied={copied}
          busy={busy === "co_dm"}
          onMake={() => void change("co_dm", true)}
          onOff={() => void change("co_dm", false)}
          onCopy={(c) => void copy(c)}
        />
        <HelperList people={coDms} empty="No co-DMs yet." onRemove={(h) => void remove(h)} />
      </div>

      <div className="space-y-2 border-t border-[rgba(255,106,0,.15)] pt-3">
        <div className="text-sm">
          <b>Spectators</b>
          <span className="text-[var(--color-muted)]"> watch the shared battle map, the turn order and the party's health (Healthy, Bloodied, Down). They see no numbers, notes or chat, and can't touch anything.</span>
        </div>
        <CodeRow
          code={codes?.spectate_code ?? null}
          note={codes?.spectate_code ? "Anyone with this code can watch until you turn it off." : "No watch code right now."}
          copied={copied}
          busy={busy === "spectate"}
          onMake={() => void change("spectate", true)}
          onOff={() => void change("spectate", false)}
          onCopy={(c) => void copy(c)}
        />
        <HelperList people={watchers} empty="Nobody is watching." onRemove={(h) => void remove(h)} />
      </div>
    </section>
  );
}

function CodeRow({ code, note, copied, busy, onMake, onOff, onCopy }: {
  code: string | null; note: string; copied: string | null; busy: boolean;
  onMake: () => void; onOff: () => void; onCopy: (c: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {code && <code className="tracking-widest text-base px-2 py-1 rounded" style={{ background: "rgba(255,106,0,0.1)" }}>{code}</code>}
      {code && <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" onClick={() => onCopy(code)}>{copied === code ? <><CheckIcon aria-hidden="true" className="j-ico" /> Copied</> : <><ClipboardIcon aria-hidden="true" className="j-ico" /> Copy</>}</button>}
      <button className="j-btn !py-1 !px-2 text-xs" disabled={busy} onClick={onMake}>{code ? <><RotateCwIcon aria-hidden="true" className="j-ico" /> New code</> : <><PlusIcon aria-hidden="true" className="j-ico" /> Make a code</>}</button>
      {code && <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" disabled={busy} onClick={onOff}>Turn off</button>}
      <span className="text-xs text-[var(--color-muted)] w-full">{note}</span>
    </div>
  );
}

function HelperList({ people, empty, onRemove }: { people: Helper[]; empty: string; onRemove: (h: Helper) => void }) {
  if (people.length === 0) return <p className="text-xs italic text-[var(--color-muted)]">{empty}</p>;
  return (
    <ul className="space-y-1">
      {people.map((h) => (
        <li key={h.user_id} className="flex items-center gap-2 text-sm">
          <span className="flex-1 truncate"><UserIcon aria-hidden="true" className="j-ico" /> {h.display_name}</span>
          <span className="text-[10px] text-[var(--color-muted)]">since {new Date(h.added_at).toLocaleDateString()}</span>
          <button className="j-btn j-btn-ghost !py-0.5 !px-2 text-xs" aria-label={`Remove ${h.display_name}`} onClick={() => onRemove(h)}>Remove</button>
        </li>
      ))}
    </ul>
  );
}
