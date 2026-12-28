import { JoinWithCodeCard } from "@/components/codm/JoinWithCodeCard";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import type { Campaign, CampaignMember, Character, MembershipView } from "@/lib/types";
import { clearPendingJoin, peekPendingJoin } from "@/lib/pendingJoin";
import { createCampaign as createCampaignRow, makeJoinCode, notifyDmChanged } from "@/lib/dmAccess";
import { cleanPlayerName, PLAYER_NAME_MAX } from "@/lib/playerName";
import { BookOpenIcon, CastleIcon, CheckIcon, ClipboardIcon, EyeIcon, LockIcon, PlusIcon, RotateCwIcon, XIcon } from "lucide-react";

const db = supabase as any;


export function CampaignsPanel({
  userId,
  characters,
  activeCharacterId,
}: {
  userId: string;
  characters: Character[];
  activeCharacterId: string;
}) {
  const [dmCampaigns, setDmCampaigns] = useState<Campaign[]>([]);
  const [memberships, setMemberships] = useState<MembershipView[]>([]);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [joinPreview, setJoinPreview] = useState<{ code: string; name: string; description: string | null; dmName: string } | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  /** The name the DM sees for this player; asked for on every join. */
  const [myName, setMyName] = useState("");
  /** Character to bring when joining; "" joins with no character yet. */
  const [joinCharacterId, setJoinCharacterId] = useState("");
  const [sharePrompt, setSharePrompt] = useState<{ membershipId: string; campaignName: string; dmName: string } | null>(null);


  const playerCharacters = characters.filter((c) => c.character_type === "player");

  const refresh = useCallback(async () => {
    // DM's own campaigns
    const { data: mine } = await db.from("campaigns").select("*").eq("dm_user_id", userId).order("created_at", { ascending: false });
    setDmCampaigns((mine ?? []) as Campaign[]);

    // Memberships as player (joined with campaign + dm profile)
    const { data: mems } = await db.from("campaign_members").select("*").eq("player_user_id", userId);
    const list = (mems ?? []) as CampaignMember[];
    if (list.length === 0) { setMemberships([]); return; }
    const campaignIds = list.map((m) => m.campaign_id);
    const { data: camps } = await db.from("campaigns").select("*").in("id", campaignIds);
    const campMap = new Map<string, Campaign>((camps ?? []).map((c: Campaign) => [c.id, c]));
    const dmIds = Array.from(new Set((camps ?? []).map((c: Campaign) => c.dm_user_id)));
    const { data: profiles } = await db.from("user_profiles").select("user_id,display_name").in("user_id", dmIds);
    const profileMap = new Map<string, string>((profiles ?? []).map((p: any) => [p.user_id, p.display_name]));
    setMemberships(list.flatMap((m) => {
      const c = campMap.get(m.campaign_id);
      if (!c) return [];
      return [{ membership: m, campaign: c, dm_display_name: profileMap.get(c.dm_user_id) ?? "Unknown DM" }];
    }));
  }, [userId]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await db.from("user_profiles").select("display_name").eq("user_id", userId).maybeSingle();
      if (alive) setMyName(cleanPlayerName(data?.display_name));
    })();
    return () => { alive = false; };
  }, [userId]);

  async function createCampaign() {
    if (!newName.trim() || creating) return;
    setCreating(true);
    setCreateMsg(null);
    const { error } = await createCampaignRow(userId, newName, newDesc);
    setCreating(false);
    if (error) { setCreateMsg({ ok: false, text: error }); return; }
    setNewName(""); setNewDesc("");
    setCreateMsg({ ok: true, text: "Campaign created. Switch to Dungeon Master in the top bar to run it." });
    await refresh();
  }

  async function copyJoinCode(code: string) {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied((c) => (c === code ? null : c)), 1400);
    } catch { /* clipboard blocked: the code stays on screen to copy by hand */ }
  }

  async function deleteCampaign(id: string) {
    if (!confirm("Delete this campaign? All player memberships will be removed.")) return;
    await db.from("campaigns").delete().eq("id", id);
    notifyDmChanged();
    await refresh();
  }

  async function regenCode(id: string) {
    for (let i = 0; i < 5; i++) {
      const { error } = await db.from("campaigns").update({ join_code: makeJoinCode() }).eq("id", id);
      if (!error) break;
    }
    await refresh();
  }

  async function lookupCode(codeArg?: string) {
    setJoinError(null); setJoinPreview(null);
    const code = (codeArg ?? joinCode).trim().toUpperCase();
    if (!code) return;
    // Campaigns are only readable by their DM and members, so look the code up through a function.
    const { data, error } = await db.rpc("preview_campaign", { _code: code });
    if (error) { setJoinError(error.message); return; }
    const camp = Array.isArray(data) ? data[0] : data;
    if (!camp) { setJoinError("No campaign with that code."); return; }
    if (camp.is_own) { setJoinError("That's your own campaign."); return; }
    if (camp.already_member) { setJoinError("You already joined this campaign."); return; }
    setJoinPreview({ code, name: camp.name, description: camp.description ?? null, dmName: camp.dm_display_name ?? "Unknown DM" });
    setJoinCharacterId(playerCharacters.find((c) => c.id === activeCharacterId)?.id ?? playerCharacters[0]?.id ?? "");
  }

  // Opened from an invite link: fill in the code and show the preview.
  const joinRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const code = peekPendingJoin();
    if (!code) return;
    clearPendingJoin();
    setJoinCode(code);
    joinRef.current?.scrollIntoView({ block: "center" });
    void lookupCode(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirmJoin() {
    if (!joinPreview) return;
    const name = cleanPlayerName(myName);
    if (!name) { setJoinError("Type your name so the DM knows who is joining."); return; }
    setJoining(true); setJoinError(null);
    // The DM sees this name first, before any character name.
    const { error: nameError } = await db.from("user_profiles").upsert({ user_id: userId, display_name: name }, { onConflict: "user_id" });
    if (nameError) { setJoining(false); setJoinError("Couldn't save your name. Try again."); return; }
    setMyName(name);
    const characterId = playerCharacters.some((c) => c.id === joinCharacterId) ? joinCharacterId : null;
    // join_campaign checks the code and that the character is yours.
    const { data: membershipId, error } = await db.rpc("join_campaign", {
      _code: joinPreview.code,
      _character_id: characterId,
    });
    setJoining(false);
    if (error) {
      setJoinError(String(error.message).includes("duplicate") ? "You already joined this campaign." : error.message);
      return;
    }
    // A wrong code comes back as no membership (the database counts wrong codes).
    if (!membershipId) { setJoinError("No campaign with that code."); return; }
    const preview = joinPreview;
    setJoinCode(""); setJoinPreview(null);
    await refresh();
    setSharePrompt({ membershipId: String(membershipId), campaignName: preview.name, dmName: preview.dmName });
  }

  async function setMembershipCharacter(id: string, characterId: string | null) {
    await db.from("campaign_members").update({ character_id: characterId }).eq("id", id);
    await refresh();
  }

  async function setShareSheet(id: string, value: boolean) {
    await db.from("campaign_members").update({ share_sheet_with_dm: value }).eq("id", id);
    await refresh();
  }

  async function resolveSharePrompt(share: boolean) {
    if (!sharePrompt) return;
    await setShareSheet(sharePrompt.membershipId, share);
    setSharePrompt(null);
  }

  async function leaveCampaign(id: string, campaignName: string) {
    if (!confirm(`Leave "${campaignName}"?\n\nYour character leaves the party, its map token and the table. To come back you'll need the campaign's join code again.`)) return;
    await db.from("campaign_members").delete().eq("id", id);
    await refresh();
  }


  return (
    <div className="space-y-4">
      {/* JOIN */}
      <div ref={joinRef}>
        <div className="text-xs text-[var(--color-muted)] mb-1">Join a campaign</div>
        <div className="flex gap-2">
          <input aria-label="Enter code"
            className="j-input flex-1 uppercase tracking-widest"
            placeholder="Enter code"
            value={joinCode}
            maxLength={12}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
          />
          <button className="j-btn j-btn-ghost" onClick={() => lookupCode()}>Preview</button>
        </div>
        {joinError && <div className="text-xs text-[var(--color-blood)] italic mt-1">{joinError}</div>}
        {joinPreview && (
          <div className="j-card mt-2">
            <div className="j-glow-text">Join <b>{joinPreview.name}</b>?</div>
            <div className="text-xs text-[var(--color-muted)]">DM: {joinPreview.dmName}</div>
            {joinPreview.description && (
              <div className="text-xs italic mt-1">{joinPreview.description}</div>
            )}
            <label className="block mt-2">
              <span className="text-[11px] text-[var(--color-muted)]">Your name (the DM sees this first)</span>
              <input className="j-input w-full text-sm mt-0.5" value={myName} maxLength={PLAYER_NAME_MAX}
                placeholder="e.g. Haider" onChange={(e) => setMyName(e.target.value)} />
            </label>
            <label className="block mt-2">
              <span className="text-[11px] text-[var(--color-muted)]">Character to bring (optional)</span>
              <select className="j-input w-full text-xs mt-0.5" value={joinCharacterId} onChange={(e) => setJoinCharacterId(e.target.value)}>
                <option value="">No character yet</option>
                {playerCharacters.map((c) => <option key={c.id} value={c.id}>{c.name || "Unnamed"}</option>)}
              </select>
              <span className="text-[10px] text-[var(--color-muted)]">You can change it after joining.</span>
            </label>
            <div className="flex gap-2 mt-2">
              <button className="j-btn" disabled={joining || !cleanPlayerName(myName)} onClick={confirmJoin}>
                {joining ? "Joining…" : "Confirm Join"}
              </button>
              <button className="j-btn j-btn-ghost" onClick={() => { setJoinPreview(null); setJoinCode(""); }}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {/* CO-DM OR WATCH */}
      <JoinWithCodeCard userId={userId} />

      {/* MY MEMBERSHIPS */}
      {memberships.length > 0 && (
        <div>
          <div className="text-xs text-[var(--color-muted)] mb-1">Campaigns you're in</div>
          <div className="space-y-2">
            {memberships.map((mv) => (
              <div key={mv.membership.id} className="j-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="j-glow-text truncate"><BookOpenIcon aria-hidden="true" className="j-ico" /> {mv.campaign.name}</div>
                    <div className="text-[11px] text-[var(--color-muted)]">DM: {mv.dm_display_name}</div>
                  </div>
                  <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" onClick={() => leaveCampaign(mv.membership.id, mv.campaign.name)} aria-label={`Leave ${mv.campaign.name}`}>Leave</button>
                </div>
                {playerCharacters.length > 0 && (
                  <div className="mt-2 flex items-center gap-2">
                    <label className="text-[11px] text-[var(--color-muted)]">Sharing:</label>
                    <select aria-label="Character you share with this campaign"
                      className="j-input flex-1 text-xs"
                      value={mv.membership.character_id ?? ""}
                      onChange={(e) => setMembershipCharacter(mv.membership.id, e.target.value || null)}
                    >
                      <option value="">— none —</option>
                      {playerCharacters.map((c) => (
                        <option key={c.id} value={c.id}>{c.name || "Unnamed"}</option>
                      ))}
                    </select>
                  </div>
                )}
                <label className="mt-2 flex items-center gap-2 text-[11px] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={!!mv.membership.share_sheet_with_dm}
                    onChange={(e) => setShareSheet(mv.membership.id, e.target.checked)}
                  />
                  <span className={mv.membership.share_sheet_with_dm ? "text-[var(--color-ember)]" : "text-[var(--color-muted)]"}>
                    {mv.membership.share_sheet_with_dm ? <><EyeIcon aria-hidden="true" className="j-ico" /> DM can view this character sheet</> : <><LockIcon aria-hidden="true" className="j-ico" /> Sheet hidden from DM</>}
                  </span>
                </label>
              </div>

            ))}
          </div>
        </div>
      )}

      {/* DM SECTION */}
      <div>
        <div className="text-xs text-[var(--color-muted)] mb-1">Campaigns you run (DM)</div>
        <div className="j-card space-y-2">
          <input aria-label="Campaign name" className="j-input w-full" placeholder="Campaign name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <input aria-label="Short description (optional)" className="j-input w-full" placeholder="Short description (optional)" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          <button className="j-btn w-full" disabled={creating || !newName.trim()} onClick={createCampaign}>
            {creating ? "Creating…" : <><PlusIcon aria-hidden="true" className="j-ico" /> Create Campaign</>}
          </button>
          {createMsg && (
            <p className={`text-xs ${createMsg.ok ? "text-[var(--color-ally)]" : "text-[var(--color-blood)]"}`} role={createMsg.ok ? "status" : "alert"}>
              {createMsg.text}
            </p>
          )}
        </div>
        {dmCampaigns.length > 0 && (
          <div className="space-y-2 mt-2">
            {dmCampaigns.map((c) => (
              <div key={c.id} className="j-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="j-glow-text truncate"><CastleIcon aria-hidden="true" className="j-ico" /> {c.name}</div>
                    {c.description && <div className="text-[11px] italic text-[var(--color-muted)]">{c.description}</div>}
                  </div>
                  <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs j-icon-btn" onClick={() => deleteCampaign(c.id)} aria-label={`Delete campaign ${c.name}`} title="Delete campaign"><XIcon aria-hidden="true" className="j-ico" /></button>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <div className="text-[11px] text-[var(--color-muted)]">Join code:</div>
                  <code className="j-glow-text tracking-widest">{c.join_code}</code>
                  <button
                    className="j-btn j-btn-ghost !py-1 !px-2 text-xs"
                    onClick={() => copyJoinCode(c.join_code)}
                    title="Copy join code"
                    aria-label={`Copy join code ${c.join_code}`}
                  >{copied === c.join_code ? <CheckIcon aria-hidden="true" className="j-ico" /> : <ClipboardIcon aria-hidden="true" className="j-ico" />}</button>
                  <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" onClick={() => regenCode(c.id)} title="Make a new join code" aria-label="Make a new join code"><RotateCwIcon aria-hidden="true" className="j-ico" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {sharePrompt && (
        <div className="fixed inset-0 z-[110] bg-black/70 flex items-center justify-center p-4 j-fade" onClick={() => resolveSharePrompt(false)}>
          <div className="j-page p-5 pl-8 sm:p-6 sm:pl-10 max-w-md w-full max-h-[90vh] overflow-y-auto relative" onClick={(e) => e.stopPropagation()}>
            <div className="j-spine" />
            <h3 className="j-h text-xl">Share your character sheet?</h3>
            <p className="text-sm text-[var(--color-muted)] mt-2">
              You've joined <b className="j-glow-text">{sharePrompt.campaignName}</b>. Would you like <b>{sharePrompt.dmName}</b> (your DM) to view your character sheet?
            </p>
            <p className="text-[11px] italic text-[var(--color-muted)] mt-2">
              You can change this anytime from the campaign card.
            </p>
            <div className="flex gap-2 mt-4 justify-end">
              <button className="j-btn j-btn-ghost" onClick={() => resolveSharePrompt(false)}><LockIcon aria-hidden="true" className="j-ico" /> Keep Private</button>
              <button className="j-btn" onClick={() => resolveSharePrompt(true)}><EyeIcon aria-hidden="true" className="j-ico" /> Share Sheet</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

}
