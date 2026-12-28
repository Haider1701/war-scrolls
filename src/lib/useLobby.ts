import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { supabase } from "@/lib/db";
import { isNotSetUp } from "@/lib/dbReady";
import { friendlyError } from "@/lib/friendlyError";
import {
  bucketMessages,
  channelKey,
  GENERAL,
  mergeMessages,
  onlineIds,
  sortChannels,
  voiceMembers,
  type LobbyChannel,
  type LobbyMessage,
  type LobbyPerson,
  type LobbyPresence,
  type LobbyReaction,
} from "@/lib/chatLobby";
import {
  MAX_ROOM,
  iceServersFromEnv,
  micErrorMessage,
  VoiceMesh,
  type Signal,
  type SignalKind,
  type SignalTransport,
} from "@/lib/voiceMesh";

const db = supabase as any;
const BEAT_MS = 20_000;

/** Setup notes for a voice room, carried by the voice_signals table. */
export function dbVoiceTransport(
  campaignId: string,
  channelId: string,
  me: string,
): SignalTransport {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    send(to: string, kind: SignalKind, payload: any) {
      // One at a time, so an offer is always stored before its network routes.
      const next = queue.then(() =>
        db
          .from("voice_signals")
          .insert({ campaign_id: campaignId, channel_id: channelId, to_user: to, kind, payload }),
      );
      queue = next.catch(() => {});
      return next.then((r: any) => {
        if (r?.error) throw r.error;
      });
    },
    listen(onSignal: (s: Signal) => void) {
      let alive = true;
      let lastId = 0;
      const seen = new Set<number>();
      const take = (row: any) => {
        if (!alive || !row || row.to_user !== me || row.channel_id !== channelId) return;
        const id = Number(row.id);
        if (seen.has(id) || id <= baseline) return;
        seen.add(id);
        // Forget only notes far behind the newest one. Clearing everything let the poll,
        // which looks a little behind the newest note, play old offers and byes again.
        if (seen.size > 2000) for (const old of seen) if (old < lastId - 500) seen.delete(old);
        lastId = Math.max(lastId, id);
        onSignal({ from: row.from_user, kind: row.kind, payload: row.payload });
      };
      let baseline = 0;
      const ready = db
        .from("voice_signals")
        .select("id")
        .eq("to_user", me)
        .order("id", { ascending: false })
        .limit(1)
        .then(({ data }: any) => {
          baseline = Number(data?.[0]?.id ?? 0);
          lastId = baseline;
        });
      const ch = supabase
        .channel(`voice-${channelId}-${me}-${Math.random().toString(36).slice(2)}`)
        .on(
          "postgres_changes" as any,
          { event: "INSERT", schema: "public", table: "voice_signals", filter: `to_user=eq.${me}` },
          (p: any) => void ready.then(() => take(p.new)),
        )
        .subscribe();
      // Live updates can be slow to start or drop on phones: look every few seconds too.
      const poll = async () => {
        await ready;
        if (!alive) return;
        const { data } = await db
          .from("voice_signals")
          .select("*")
          .eq("to_user", me)
          .eq("channel_id", channelId)
          // Look a little behind the newest note seen: notes can be stored out of order.
          .gt("id", Math.max(baseline, lastId - 40))
          .order("id", { ascending: true })
          .limit(100);
        (data ?? []).forEach(take);
      };
      const timer = window.setInterval(() => void poll(), 2500);
      void poll();
      return () => {
        alive = false;
        window.clearInterval(timer);
        void supabase.removeChannel(ch);
      };
    },
  };
}

/** Channels, messages and reactions of one campaign's lobby, kept live. */
export function useLobbyData(campaignId: string, userId: string) {
  const [channels, setChannels] = useState<LobbyChannel[]>([]);
  const [people, setPeople] = useState<LobbyPerson[]>([]);
  const [messages, setMessages] = useState<Map<string, LobbyMessage[]>>(new Map());
  const [reactions, setReactions] = useState<Map<string, LobbyReaction[]>>(new Map());
  const [older, setOlder] = useState<Record<string, boolean>>({});
  const [state, setState] = useState<"loading" | "ready" | "off" | "error">("loading");
  const peopleRef = useRef(people);
  peopleRef.current = people;

  const loadPeople = useCallback(async () => {
    const { data } = await db.rpc("campaign_chat_people", { _campaign_id: campaignId });
    if (data) setPeople(data as LobbyPerson[]);
  }, [campaignId]);

  const loadReactions = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const { data } = await db
      .from("campaign_chat_reactions")
      .select("*")
      .in("message_id", ids.slice(-400));
    if (!data) return;
    setReactions((cur) => {
      const next = new Map(cur);
      for (const id of ids) next.delete(id);
      for (const r of data as LobbyReaction[])
        next.set(r.message_id, [...(next.get(r.message_id) ?? []), r]);
      return next;
    });
  }, []);

  const load = useCallback(async () => {
    const [c, p, m] = await Promise.all([
      db.from("campaign_chat_channels").select("*").eq("campaign_id", campaignId),
      db.rpc("campaign_chat_people", { _campaign_id: campaignId }),
      db
        .from("campaign_chat_messages")
        .select("*")
        .eq("campaign_id", campaignId)
        .order("created_at", { ascending: false })
        .limit(400),
    ]);
    const err = c.error || p.error || m.error;
    if (err) {
      setState(isNotSetUp(err) ? "off" : "error");
      return;
    }
    setChannels(sortChannels((c.data ?? []) as LobbyChannel[]));
    setPeople((p.data ?? []) as LobbyPerson[]);
    const rows = (m.data ?? []) as LobbyMessage[];
    setMessages(bucketMessages(rows));
    setState("ready");
    void loadReactions(rows.map((r) => r.id));
  }, [campaignId, loadReactions]);

  useEffect(() => {
    setState("loading");
    setMessages(new Map());
    setReactions(new Map());
    void load();
  }, [load]);

  useEffect(() => {
    const put = (row: LobbyMessage) =>
      setMessages((cur) => {
        const k = channelKey(row.channel_id);
        const next = new Map(cur);
        next.set(k, mergeMessages(cur.get(k) ?? [], [row]));
        return next;
      });
    const drop = (id: string) =>
      setMessages((cur) => {
        const next = new Map(cur);
        for (const [k, v] of cur)
          if (v.some((m) => m.id === id))
            next.set(
              k,
              v.filter((m) => m.id !== id),
            );
        return next;
      });
    const ch = supabase
      .channel(`lobby-${campaignId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "campaign_chat_messages",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (p: any) => {
          if (p.eventType === "DELETE") {
            if (p.old?.id) drop(p.old.id);
            return;
          }
          const row = p.new as LobbyMessage;
          if (!row?.id) return;
          put(row);
          if (!peopleRef.current.some((x) => x.user_id === row.sender_id)) void loadPeople();
        },
      )
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "campaign_chat_reactions",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (p: any) => {
          const r = (p.eventType === "DELETE" ? p.old : p.new) as LobbyReaction;
          if (!r?.message_id) return;
          setReactions((cur) => {
            const next = new Map(cur);
            const list = (cur.get(r.message_id) ?? []).filter(
              (x) => !(x.user_id === r.user_id && x.emoji === r.emoji),
            );
            next.set(r.message_id, p.eventType === "DELETE" ? list : [...list, r]);
            return next;
          });
        },
      )
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "campaign_chat_channels",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => {
          void db
            .from("campaign_chat_channels")
            .select("*")
            .eq("campaign_id", campaignId)
            .then(({ data }: any) => data && setChannels(sortChannels(data)));
        },
      )
      .subscribe();
    // Catch up now and then in case live updates dropped (phones in the background).
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => {
      window.clearInterval(t);
      void supabase.removeChannel(ch);
    };
  }, [campaignId, load, loadPeople]);

  const loadOlder = useCallback(
    async (key: string) => {
      const list = messages.get(key) ?? [];
      const oldest = list[0]?.created_at;
      let q = db.from("campaign_chat_messages").select("*").eq("campaign_id", campaignId);
      q = key === GENERAL ? q.is("channel_id", null) : q.eq("channel_id", key);
      if (oldest) q = q.lt("created_at", oldest);
      const { data, error } = await q.order("created_at", { ascending: false }).limit(100);
      if (error) return;
      const rows = (data ?? []) as LobbyMessage[];
      setOlder((o) => ({ ...o, [key]: rows.length < 100 }));
      setMessages((cur) => {
        const next = new Map(cur);
        next.set(key, mergeMessages(rows, cur.get(key) ?? [], 2000));
        return next;
      });
      void loadReactions(rows.map((r) => r.id));
    },
    [campaignId, messages, loadReactions],
  );

  async function send(key: string, body: string, replyTo: string | null) {
    const { data, error } = await db
      .from("campaign_chat_messages")
      .insert({
        campaign_id: campaignId,
        body,
        channel_id: key === GENERAL ? null : key,
        reply_to: replyTo,
      })
      .select()
      .single();
    if (error) return friendlyError(error, "send the message");
    if (data) {
      setMessages((cur) => {
        const next = new Map(cur);
        next.set(key, mergeMessages(cur.get(key) ?? [], [data as LobbyMessage]));
        return next;
      });
    }
    return null;
  }

  async function edit(id: string, body: string) {
    const { data, error } = await db.rpc("edit_chat_message", { _message_id: id, _body: body });
    if (error) return friendlyError(error, "edit the message");
    const row = data as LobbyMessage;
    if (row?.id)
      setMessages((cur) => {
        const k = channelKey(row.channel_id);
        const next = new Map(cur);
        next.set(k, mergeMessages(cur.get(k) ?? [], [row]));
        return next;
      });
    return null;
  }

  async function remove(id: string) {
    const { error } = await db.from("campaign_chat_messages").delete().eq("id", id);
    if (error) return friendlyError(error, "delete the message");
    setMessages((cur) => {
      const next = new Map(cur);
      for (const [k, v] of cur)
        next.set(
          k,
          v.filter((m) => m.id !== id),
        );
      return next;
    });
    return null;
  }

  async function toggleReaction(messageId: string, emoji: string) {
    const mine = (reactions.get(messageId) ?? []).some(
      (r) => r.user_id === userId && r.emoji === emoji,
    );
    // Show it at once; the live update or the next load puts it right if it fails.
    setReactions((cur) => {
      const next = new Map(cur);
      const list = (cur.get(messageId) ?? []).filter(
        (r) => !(r.user_id === userId && r.emoji === emoji),
      );
      next.set(
        messageId,
        mine
          ? list
          : [
              ...list,
              {
                message_id: messageId,
                user_id: userId,
                emoji,
                campaign_id: campaignId,
                created_at: new Date().toISOString(),
              },
            ],
      );
      return next;
    });
    const { error } = mine
      ? await db
          .from("campaign_chat_reactions")
          .delete()
          .eq("message_id", messageId)
          .eq("user_id", userId)
          .eq("emoji", emoji)
      : await db
          .from("campaign_chat_reactions")
          .insert({ message_id: messageId, emoji, campaign_id: campaignId });
    if (error) {
      void loadReactions([messageId]);
      return friendlyError(error, "react");
    }
    return null;
  }

  async function addChannel(name: string, kind: "text" | "voice", dmOnly: boolean) {
    const { error } = await db.from("campaign_chat_channels").insert({
      campaign_id: campaignId,
      name,
      kind,
      dm_only_post: dmOnly,
      position: 10 + channels.length,
    });
    if (error)
      return /duplicate|unique/i.test(error.message ?? "")
        ? "There's already a channel with that name."
        : friendlyError(error, "add the channel");
    const { data } = await db
      .from("campaign_chat_channels")
      .select("*")
      .eq("campaign_id", campaignId);
    if (data) setChannels(sortChannels(data));
    return null;
  }

  async function updateChannel(
    id: string,
    patch: Partial<Pick<LobbyChannel, "dm_only_post" | "topic" | "name">>,
  ) {
    const { error } = await db.from("campaign_chat_channels").update(patch).eq("id", id);
    if (error) return friendlyError(error, "change the channel");
    setChannels((cur) => sortChannels(cur.map((c) => (c.id === id ? { ...c, ...patch } : c))));
    return null;
  }

  async function removeChannel(id: string) {
    const { error } = await db.from("campaign_chat_channels").delete().eq("id", id);
    if (error) return friendlyError(error, "remove the channel");
    setChannels((cur) => cur.filter((c) => c.id !== id));
    return null;
  }

  return {
    state,
    channels,
    people,
    messages,
    reactions,
    olderDone: older,
    reload: load,
    loadOlder,
    send,
    edit,
    remove,
    toggleReaction,
    addChannel,
    updateChannel,
    removeChannel,
  };
}

export type LobbyData = ReturnType<typeof useLobbyData>;

/** Who's online, typing, and the voice room this person is in. */
export function useLobbyPresence(campaignId: string, userId: string) {
  const [rows, setRows] = useState<LobbyPresence[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const meshRef = useRef<VoiceMesh | null>(null);
  // Each join gets a number. Leaving, closing or switching campaign moves the number on,
  // so a join still waiting on the mic prompt knows to hang up when the prompt is answered.
  const joinGenRef = useRef(0);
  const typingRef = useRef<{ key: string | null; sent: number }>({ key: null, sent: 0 });
  const stateRef = useRef({ voiceId, muted: false, deafened: false });
  // Before the lobby's database update is in, stay quiet instead of asking every few seconds.
  const offRef = useRef(false);

  const beat = useCallback(
    async (typing: string | null = typingRef.current.key) => {
      if (offRef.current) return;
      const s = stateRef.current;
      await db.rpc("chat_presence", {
        _campaign_id: campaignId,
        _voice: s.voiceId,
        _muted: s.muted,
        _deafened: s.deafened,
        _typing: typing,
        _leave: false,
      });
    },
    [campaignId],
  );

  const loadRows = useCallback(async () => {
    if (offRef.current) return;
    const { data, error } = await db
      .from("campaign_presence")
      .select("*")
      .eq("campaign_id", campaignId);
    if (error && isNotSetUp(error)) offRef.current = true;
    if (data) setRows(data as LobbyPresence[]);
    setNow(Date.now());
  }, [campaignId]);

  useEffect(() => {
    void beat().then(loadRows);
    const ch = supabase
      .channel(`presence-${campaignId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "campaign_presence",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (p: any) => {
          const row = p.new as LobbyPresence;
          if (!row?.user_id) return;
          setRows((cur) => [...cur.filter((x) => x.user_id !== row.user_id), row]);
          setNow(Date.now());
        },
      )
      .subscribe();
    const t1 = window.setInterval(() => {
      if (document.visibilityState === "visible" || stateRef.current.voiceId) void beat();
    }, BEAT_MS);
    const t2 = window.setInterval(() => void loadRows(), 15_000);
    const t3 = window.setInterval(() => setNow(Date.now()), 3_000);
    return () => {
      window.clearInterval(t1);
      window.clearInterval(t2);
      window.clearInterval(t3);
      void supabase.removeChannel(ch);
    };
  }, [campaignId, beat, loadRows]);

  // Leaving the page or the campaign: hang up and show as away.
  useEffect(() => {
    const bye = () => {
      joinGenRef.current++;
      void meshRef.current?.leave();
      meshRef.current = null;
      void db.rpc("chat_presence", { _campaign_id: campaignId, _leave: true });
    };
    // A page brought back from the browser's back/forward cache was hung up when it was
    // hidden: show it as out of voice, not "in voice" with no call.
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      stateRef.current = { voiceId: null, muted: false, deafened: false };
      setVoiceId(null);
      setJoining(false);
    };
    window.addEventListener("pagehide", bye);
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("pagehide", bye);
      window.removeEventListener("pageshow", back);
      bye();
      stateRef.current = { voiceId: null, muted: false, deafened: false };
      setVoiceId(null);
      setJoining(false);
    };
  }, [campaignId]);

  const online = useMemo(() => onlineIds(rows, now), [rows, now]);

  // Keep the call matched to who presence says is in the room.
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !voiceId) return;
    mesh.setRoster(voiceMembers(rows, voiceId, now).map((p) => p.user_id));
  }, [rows, now, voiceId]);

  async function joinVoice(channelId: string) {
    if (joining) return;
    setError(null);
    if (voiceMembers(rows, channelId).filter((p) => p.user_id !== userId).length >= MAX_ROOM - 1) {
      setError(`This voice room is full (${MAX_ROOM} people). Try another room.`);
      return;
    }
    if (meshRef.current) await leaveVoice();
    setJoining(true);
    const gen = ++joinGenRef.current;
    const mesh = new VoiceMesh({
      me: userId,
      transport: dbVoiceTransport(campaignId, channelId, userId),
      onChange: bump,
      iceServers: iceServersFromEnv(import.meta.env as unknown as Record<string, string | undefined>),
    });
    try {
      await mesh.join();
    } catch (e) {
      if (gen !== joinGenRef.current) return; // left while the mic prompt was up
      setJoining(false);
      setError(micErrorMessage(e));
      return;
    }
    if (gen !== joinGenRef.current) {
      // The player left, closed the page or switched campaign while the mic prompt was
      // up: hang up straight away so the mic isn't live with nobody watching.
      await mesh.leave();
      return;
    }
    meshRef.current = mesh;
    stateRef.current = { voiceId: channelId, muted: false, deafened: false };
    setVoiceId(channelId);
    setJoining(false);
    await beat();
    await loadRows();
  }

  async function leaveVoice() {
    joinGenRef.current++;
    setJoining(false);
    const mesh = meshRef.current;
    meshRef.current = null;
    stateRef.current = { voiceId: null, muted: false, deafened: false };
    setVoiceId(null);
    await mesh?.leave();
    await beat();
    void loadRows();
  }

  function toggleMute() {
    const m = meshRef.current;
    if (!m) return;
    m.setMuted(!m.muted);
    stateRef.current = { ...stateRef.current, muted: m.muted };
    void beat();
  }

  // Deafening also mutes; un-deafening puts the mic back the way it was before.
  const mutedBeforeDeafen = useRef(false);
  function toggleDeafen() {
    const m = meshRef.current;
    if (!m) return;
    if (!m.deafened) mutedBeforeDeafen.current = m.muted;
    m.setDeafened(!m.deafened);
    if (!m.deafened) m.setMuted(mutedBeforeDeafen.current);
    stateRef.current = { ...stateRef.current, muted: m.muted, deafened: m.deafened };
    void beat();
  }

  /** Tells others you're typing (at most every 3 seconds), or that you stopped. */
  const setTyping = useCallback(
    (key: string | null) => {
      const cur = typingRef.current;
      const t = Date.now();
      if (key === cur.key && (key === null || t - cur.sent < 3000)) return;
      typingRef.current = { key, sent: t };
      void beat(key);
    },
    [beat],
  );

  const mesh = meshRef.current;
  return {
    rows,
    now,
    online,
    setTyping,
    voice: {
      channelId: voiceId,
      joining,
      error,
      clearError: () => setError(null),
      muted: mesh?.muted ?? false,
      deafened: mesh?.deafened ?? false,
      selfSpeaking: mesh?.selfSpeaking ?? false,
      peers: mesh?.view() ?? [],
      join: joinVoice,
      leave: leaveVoice,
      toggleMute,
      toggleDeafen,
    },
  };
}

export type LobbyPresenceState = ReturnType<typeof useLobbyPresence>;
