import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { useToast } from "./Toast";
import { friendlyError } from "@/lib/friendlyError";
import { playerWithCharacter } from "@/lib/playerName";
import { CircleCheckIcon, CircleXIcon } from "lucide-react";

const db = supabase as any;

type Notif = {
  id: string; gm_user_id: string; from_user_id: string;
  from_character_id: string | null; spell_id: string | null;
  message: string; is_read: boolean; created_at: string;
};
type SpellRow = { id: string; name: string; spell_level: number; school: string; description: string; is_homebrew: boolean; gm_approved: boolean; gm_denied: boolean; character_id: string };

export function GmNotifications({ userId }: { userId: string }) {
  const [isGm, setIsGm] = useState(false);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [spells, setSpells] = useState<Record<string, SpellRow>>({});
  const [chars, setChars] = useState<Record<string, string>>({});
  const [players, setPlayers] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    (async () => {
      const { data } = await db.from("user_preferences").select("is_gm").eq("user_id", userId).maybeSingle();
      setIsGm(!!data?.is_gm);
    })();
  }, [userId]);

  async function loadNotifs() {
    const { data } = await db.from("gm_notifications").select("*").eq("gm_user_id", userId).order("created_at", { ascending: false }).limit(50);
    const list: Notif[] = data ?? [];
    setNotifs(list);
    const spellIds = list.map((n) => n.spell_id).filter(Boolean) as string[];
    const charIds = list.map((n) => n.from_character_id).filter(Boolean) as string[];
    const playerIds = Array.from(new Set(list.map((n) => n.from_user_id).filter(Boolean)));
    if (playerIds.length) {
      const { data: profs } = await db.from("user_profiles").select("user_id,display_name").in("user_id", playerIds);
      const pmap: Record<string, string> = {};
      (profs ?? []).forEach((p: any) => (pmap[p.user_id] = p.display_name));
      setPlayers(pmap);
    }
    if (spellIds.length) {
      const { data: sp } = await db.from("spells").select("*").in("id", spellIds);
      const map: Record<string, SpellRow> = {};
      (sp ?? []).forEach((s: SpellRow) => (map[s.id] = s));
      setSpells(map);
    }
    if (charIds.length) {
      const { data: ch } = await db.from("characters").select("id,name").in("id", charIds);
      const cmap: Record<string, string> = {};
      (ch ?? []).forEach((c: any) => (cmap[c.id] = c.name || "Unnamed"));
      setChars(cmap);
    }
  }

  useEffect(() => {
    if (!isGm) return;
    loadNotifs();
    const ch = supabase
      .channel("gm-notifs-" + userId + "-" + crypto.randomUUID())
      .on("postgres_changes", { event: "*", schema: "public", table: "gm_notifications", filter: `gm_user_id=eq.${userId}` }, () => loadNotifs())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGm, userId]);

  async function approve(n: Notif) {
    if (!n.spell_id) return;
    const { error } = await db.rpc("review_homebrew", { _spell_id: n.spell_id, _approve: true });
    if (error) { toast(friendlyError(error, "update that request")); return; }
    await db.from("gm_notifications").update({ is_read: true }).eq("id", n.id);
    loadNotifs();
  }
  async function deny(n: Notif) {
    if (!n.spell_id) return;
    const { error } = await db.rpc("review_homebrew", { _spell_id: n.spell_id, _approve: false });
    if (error) { toast(friendlyError(error, "update that request")); return; }
    await db.from("gm_notifications").update({ is_read: true }).eq("id", n.id);
    loadNotifs();
  }

  if (!isGm) return null;
  const unread = notifs.filter((n) => !n.is_read).length;

  return (
    <div className="relative">
      <button className="j-menu-item" onClick={() => setOpen((o) => !o)} aria-current={open ? "true" : undefined} aria-expanded={open} title="Homebrew requests">
        <span>Homebrew Requests</span>
        {unread > 0 && <span className="j-menu-count">{unread}</span>}
      </button>
      {open && (
        <div className="mt-2 w-full max-h-[440px] overflow-y-auto j-page p-3 shadow-xl" style={{ borderRadius: 12 }}>
          <div className="pl-2">
            <div className="j-h text-lg mb-2">Homebrew Requests</div>
            {notifs.length === 0 && <div className="text-[var(--color-muted)] italic text-sm py-4 text-center">Nothing pending.</div>}
            {notifs.map((n) => {
              const sp = n.spell_id ? spells[n.spell_id] : undefined;
              const chName = n.from_character_id ? chars[n.from_character_id] : "";
              const from = playerWithCharacter(players[n.from_user_id], chName);
              const status = sp?.gm_approved ? "approved" : sp?.gm_denied ? "denied" : "pending";
              return (
                <div key={n.id} className="j-card mb-2 text-sm">
                  <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">{from} · {new Date(n.created_at).toLocaleString()}</div>
                  {sp ? (
                    <>
                      <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)" }}>{sp.name} <span className="text-xs text-[var(--color-muted)]">(Lv {sp.spell_level} {sp.school})</span></div>
                      <div className="text-xs mt-1 max-h-24 overflow-y-auto">{sp.description}</div>
                      {status === "pending" ? (
                        <div className="flex gap-2 mt-2">
                          <button className="j-btn flex-1" onClick={() => approve(n)}>Approve</button>
                          <button className="j-btn j-btn-ghost flex-1" onClick={() => deny(n)}>Deny</button>
                        </div>
                      ) : (
                        <div className={`text-xs italic mt-2 ${status === "approved" ? "text-[var(--color-ally)]" : "text-[var(--color-blood)]"}`}>
                          {status === "approved" ? <><CircleCheckIcon aria-hidden="true" className="j-ico" /> Approved</> : <><CircleXIcon aria-hidden="true" className="j-ico" /> Denied</>}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="italic text-[var(--color-muted)]">Spell no longer exists.</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
