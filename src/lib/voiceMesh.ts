/**
 * Voice rooms: every person in a room keeps a direct (peer-to-peer) audio link
 * with every other person. The server only carries the short setup notes
 * ("offer", "answer", network routes) through a transport, so no audio passes
 * through anyone else's computer and no paid service is needed.
 *
 * Limits of this design, on purpose:
 *  - Only public STUN servers are used unless the app is built with a TURN relay
 *    (see iceServersFromEnv). Without one, two people behind strict
 *    networks (some offices, some mobile carriers) may fail to connect. They
 *    show as "can't connect" and the rest of the room still works.
 *  - Each person sends their voice to everyone, so a room is capped at
 *    MAX_ROOM people (fine for a D&D table, not for a big crowd).
 */

import { voiceCallActive } from "./audioSession";

export const MAX_ROOM = 8;

export const DEFAULT_ICE: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

/**
 * The STUN servers, plus a TURN relay when the app is built with one
 * (VITE_TURN_URL, VITE_TURN_USERNAME, VITE_TURN_CREDENTIAL). A relay lets people
 * behind strict networks (mobile carriers, campus Wi-Fi) still hear each other.
 */
export function iceServersFromEnv(env: Record<string, string | undefined>): RTCIceServer[] {
  const urls = (env["VITE_TURN_URL"] ?? "").split(",").map((u) => u.trim()).filter((u) => /^turns?:/i.test(u));
  if (!urls.length) return DEFAULT_ICE;
  return [...DEFAULT_ICE, { urls, username: env["VITE_TURN_USERNAME"] ?? "", credential: env["VITE_TURN_CREDENTIAL"] ?? "" }];
}

/** A peer that gave up is tried again after this long, when the roster still has them. */
export const REDIAL_AFTER_MS = 30_000;

export type SignalKind = "hello" | "offer" | "answer" | "ice" | "bye";
export type Signal = { from: string; kind: SignalKind; payload: any };

/** How setup notes travel between browsers (the database in the app, memory in tests). */
export interface SignalTransport {
  send(to: string, kind: SignalKind, payload: any): Promise<void>;
  /** Start listening. Returns a function that stops listening. */
  listen(onSignal: (s: Signal) => void): () => void;
}

export type PeerState = "connecting" | "connected" | "failed" | "closed";
export type PeerView = { userId: string; state: PeerState; speaking: boolean };

type Peer = {
  userId: string;
  pc: RTCPeerConnection;
  /** The other side's session id: notes from an older session are ignored. */
  remoteSid: string | null;
  pendingIce: RTCIceCandidateInit[];
  audio: HTMLAudioElement | null;
  stream: MediaStream | null;
  state: PeerState;
  speaking: boolean;
  retries: number;
  retryTimer: number | null;
  makingOffer: boolean;
  createdAt: number;
};

type Options = {
  me: string;
  transport: SignalTransport;
  iceServers?: RTCIceServer[];
  /** Asks for the microphone. Tests pass a fake one. */
  getMedia?: () => Promise<MediaStream>;
  /** Called whenever anything people can see changes. */
  onChange?: () => void;
  /** Where hidden <audio> players go. Defaults to document.body. */
  audioParent?: HTMLElement;
};

const newSid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

/** The person with the smaller id starts the call, so two offers never cross. */
/** A call description as plain data, so any note service can carry it. */
export function plainSdp(d: RTCSessionDescription | RTCSessionDescriptionInit | null | undefined) {
  return d ? { type: d.type, sdp: d.sdp ?? "" } : null;
}

export function isCaller(me: string, other: string) {
  return me < other;
}

/** A clear message for the microphone errors people actually meet. */
export function micErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Your browser blocked the microphone. Allow it for this site (the lock icon next to the address), then join again.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No microphone was found on this device.";
  if (name === "NotReadableError")
    return "Another app is using your microphone. Close it and join again.";
  if (typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia)
    return "This browser can't do voice calls. Try Chrome, Edge, Firefox or Safari.";
  return "The microphone didn't start. Try joining again.";
}

export class VoiceMesh {
  readonly me: string;
  readonly sid = newSid();
  private transport: SignalTransport;
  private ice: RTCIceServer[];
  private getMedia: () => Promise<MediaStream>;
  private onChange: () => void;
  private audioParent: HTMLElement | null;
  private peers = new Map<string, Peer>();
  private local: MediaStream | null = null;
  private stopListening: (() => void) | null = null;
  private meters = new Map<string, { analyser: AnalyserNode; source: MediaStreamAudioSourceNode; data: Uint8Array<ArrayBuffer> }>();
  /** When each peer last gave up, so a later roster can dial them again. */
  private gaveUpAt = new Map<string, number>();
  private audioCtx: AudioContext | null = null;
  private meterTimer: number | null = null;
  private roster = new Set<string>();
  /** Network routes that arrived before their offer (notes can overtake each other). */
  private earlyIce = new Map<string, RTCIceCandidateInit[]>();
  muted = false;
  deafened = false;
  selfSpeaking = false;
  joined = false;
  closed = false;

  constructor(o: Options) {
    this.me = o.me;
    this.transport = o.transport;
    this.ice = o.iceServers ?? DEFAULT_ICE;
    this.getMedia =
      o.getMedia ??
      (() =>
        navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        }));
    this.onChange = o.onChange ?? (() => {});
    this.audioParent = o.audioParent ?? (typeof document !== "undefined" ? document.body : null);
  }

  /** Turns on the microphone and starts listening for setup notes. Throws on a mic error. */
  async join() {
    if (this.joined || this.closed) return;
    // The microphone needs the call's own audio session (see audioSession.ts).
    voiceCallActive(true);
    try {
      this.local = await this.getMedia();
    } catch (e) {
      voiceCallActive(false);
      throw e;
    }
    if (this.closed) {
      this.local.getTracks().forEach((t) => t.stop());
      voiceCallActive(false);
      return;
    }
    this.applyMute();
    this.joined = true;
    this.stopListening = this.transport.listen((s) => void this.onSignal(s));
    this.watchLevel(this.me, this.local);
    this.meterTimer = window.setInterval(() => this.readMeters(), 150);
    this.onChange();
  }

  /**
   * Who else is in the room now (from presence). New people get a call, people
   * who left are hung up. The caller rule decides which side dials.
   */
  setRoster(userIds: string[]) {
    if (!this.joined || this.closed) return;
    const next = new Set(userIds.filter((u) => u && u !== this.me).slice(0, MAX_ROOM - 1));
    this.roster = next;
    for (const id of next) {
      const existing = this.peers.get(id);
      // A peer that gave up after its retries gets a fresh call once in a while, as long
      // as they are still in the room (networks change: Wi-Fi to mobile and back).
      const gaveUp = this.gaveUpAt.get(id);
      if (existing && existing.state === "failed" && !existing.retryTimer
          && gaveUp !== undefined && Date.now() - gaveUp >= REDIAL_AFTER_MS) {
        this.gaveUpAt.delete(id);
        this.hangUp(id, false);
      }
      if (this.peers.has(id)) continue;
      if (isCaller(this.me, id)) void this.call(id);
      // The other side dials. Say hello so they know to (re)dial us even if
      // their roster is behind ours.
      else void this.transport.send(id, "hello", { sid: this.sid }).catch(() => {});
    }
    for (const id of [...this.peers.keys()]) if (!next.has(id)) this.hangUp(id, false);
    this.onChange();
  }

  view(): PeerView[] {
    return [...this.peers.values()].map((p) => ({
      userId: p.userId,
      state: p.state,
      speaking: p.speaking,
    }));
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyMute();
    this.onChange();
  }

  setDeafened(d: boolean) {
    this.deafened = d;
    for (const p of this.peers.values()) if (p.audio) p.audio.muted = d;
    // Deafen also mutes, like Discord.
    if (d && !this.muted) this.setMuted(true);
    this.onChange();
  }

  /** Hangs up on everyone, stops the microphone and stops listening. */
  async leave() {
    if (this.closed) return;
    this.closed = true;
    if (this.joined) voiceCallActive(false);
    const ids = [...this.peers.keys()];
    await Promise.all(
      ids.map((id) => this.transport.send(id, "bye", { sid: this.sid }).catch(() => {})),
    );
    for (const id of ids) this.hangUp(id, false);
    this.stopListening?.();
    this.stopListening = null;
    if (this.meterTimer) window.clearInterval(this.meterTimer);
    this.meterTimer = null;
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = null;
    for (const id of [...this.meters.keys()]) this.dropMeter(id);
    void this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.joined = false;
    this.onChange();
  }

  // ------------------------------------------------------------------ inside

  private applyMute() {
    this.local?.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
  }

  private makePeer(userId: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const peer: Peer = {
      userId,
      pc,
      remoteSid: null,
      pendingIce: [],
      audio: null,
      stream: null,
      state: "connecting",
      speaking: false,
      retries: 0,
      retryTimer: null,
      makingOffer: false,
      createdAt: Date.now(),
    };
    this.local?.getTracks().forEach((t) => pc.addTrack(t, this.local!));
    pc.onicecandidate = (e) => {
      if (e.candidate)
        void this.transport
          .send(userId, "ice", { sid: this.sid, c: e.candidate.toJSON() })
          .catch(() => {});
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      peer.stream = stream;
      if (!peer.audio && this.audioParent) {
        const a = document.createElement("audio");
        a.autoplay = true;
        a.setAttribute("playsinline", "");
        a.dataset.voicePeer = userId;
        a.style.display = "none";
        this.audioParent.appendChild(a);
        peer.audio = a;
      }
      if (peer.audio) {
        peer.audio.srcObject = stream;
        peer.audio.muted = this.deafened;
        void peer.audio.play().catch(() => {});
      }
      this.watchLevel(userId, stream);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") {
        peer.state = "connected";
        this.gaveUpAt.delete(peer.userId);
        peer.retries = 0;
      } else if (s === "failed") {
        peer.state = "failed";
        this.scheduleRetry(peer);
      } else if (s === "disconnected") {
        // Often comes back by itself; try again if it doesn't.
        this.scheduleRetry(peer, 5000);
      } else if (s === "closed") peer.state = "closed";
      this.onChange();
    };
    this.peers.set(userId, peer);
    return peer;
  }

  private scheduleRetry(peer: Peer, delay = 1500) {
    if (this.closed || peer.retryTimer) return;
    // The other side dials. Note when this link failed, so a later roster can say hello again.
    if (!isCaller(this.me, peer.userId)) {
      if (peer.state === "failed" && !this.gaveUpAt.has(peer.userId)) this.gaveUpAt.set(peer.userId, Date.now());
      return;
    }
    if (peer.retries >= 4) {
      peer.state = "failed";
      this.gaveUpAt.set(peer.userId, Date.now());
      return;
    }
    peer.retryTimer = window.setTimeout(() => {
      peer.retryTimer = null;
      if (this.closed || this.peers.get(peer.userId) !== peer) return;
      if (peer.pc.connectionState === "connected") return;
      const retries = peer.retries + 1;
      this.hangUp(peer.userId, false);
      if (this.roster.has(peer.userId)) void this.call(peer.userId, retries);
    }, delay);
  }

  private async call(userId: string, retries = 0) {
    if (this.closed) return;
    const peer = this.makePeer(userId);
    peer.retries = retries;
    try {
      peer.makingOffer = true;
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      await this.transport.send(userId, "offer", {
        sid: this.sid,
        sdp: plainSdp(peer.pc.localDescription),
      });
    } catch {
      peer.state = "failed";
      this.scheduleRetry(peer);
    } finally {
      peer.makingOffer = false;
    }
    this.onChange();
  }

  private hangUp(userId: string, notify: boolean) {
    const p = this.peers.get(userId);
    if (!p) return;
    if (p.retryTimer) window.clearTimeout(p.retryTimer);
    if (notify) void this.transport.send(userId, "bye", { sid: this.sid }).catch(() => {});
    try {
      p.pc.close();
    } catch {
      /* already closed */
    }
    if (p.audio) {
      p.audio.srcObject = null;
      p.audio.remove();
    }
    this.dropMeter(userId);
    this.peers.delete(userId);
  }

  private async onSignal(s: Signal) {
    if (this.closed || !s || s.from === this.me) return;
    const sid = s.payload?.sid as string | undefined;
    if (!sid) return;
    let peer = this.peers.get(s.from);

    if (s.kind === "hello") {
      // They want us to dial (we are the caller). Redial if we have nothing that works.
      if (!isCaller(this.me, s.from)) return;
      if (peer && peer.state === "connected" && peer.remoteSid === sid) return;
      // A call is already on its way: give it a few seconds before dialling again.
      if (peer && peer.state === "connecting" && Date.now() - peer.createdAt < 6000) return;
      if (peer) this.hangUp(s.from, false);
      this.roster.add(s.from);
      void this.call(s.from);
      return;
    }

    if (s.kind === "bye") {
      if (peer && (peer.remoteSid === null || peer.remoteSid === sid)) this.hangUp(s.from, false);
      this.onChange();
      return;
    }

    if (s.kind === "offer") {
      // A fresh offer from them: start over with this session.
      if (peer) this.hangUp(s.from, false);
      if (this.peers.size >= MAX_ROOM - 1) return;
      peer = this.makePeer(s.from);
      peer.remoteSid = sid;
      const early = this.earlyIce.get(`${s.from}|${sid}`);
      if (early) peer.pendingIce.push(...early);
      this.earlyIce.delete(`${s.from}|${sid}`);
      try {
        await peer.pc.setRemoteDescription(s.payload.sdp);
        await this.flushIce(peer);
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        await this.transport.send(s.from, "answer", {
          sid: this.sid,
          to: sid,
          sdp: plainSdp(peer.pc.localDescription),
        });
      } catch {
        peer.state = "failed";
      }
      this.onChange();
      return;
    }

    if (!peer) {
      if (s.kind === "ice" && s.payload.c) {
        const key = `${s.from}|${sid}`;
        const list = this.earlyIce.get(key) ?? [];
        if (list.length < 50) list.push(s.payload.c);
        this.earlyIce.set(key, list);
        if (this.earlyIce.size > 30) this.earlyIce.delete(this.earlyIce.keys().next().value!);
      }
      return;
    }

    if (s.kind === "answer") {
      if (peer.pc.signalingState !== "have-local-offer") return;
      if (s.payload.to && s.payload.to !== this.sid) return;
      peer.remoteSid = sid;
      try {
        await peer.pc.setRemoteDescription(s.payload.sdp);
        await this.flushIce(peer);
      } catch {
        peer.state = "failed";
        this.scheduleRetry(peer);
      }
      return;
    }

    if (s.kind === "ice") {
      const c = s.payload.c as RTCIceCandidateInit | undefined;
      if (peer.remoteSid && peer.remoteSid !== sid) {
        // Routes for a newer offer that hasn't arrived yet.
        if (c)
          this.earlyIce.set(
            `${s.from}|${sid}`,
            [...(this.earlyIce.get(`${s.from}|${sid}`) ?? []), c].slice(0, 50),
          );
        return;
      }
      if (!c) return;
      if (!peer.pc.remoteDescription) peer.pendingIce.push(c);
      else await peer.pc.addIceCandidate(c).catch(() => {});
    }
  }

  private async flushIce(peer: Peer) {
    const list = peer.pendingIce.splice(0);
    for (const c of list) await peer.pc.addIceCandidate(c).catch(() => {});
  }

  /** Unplugs a level meter's audio nodes, so a hung-up peer's audio isn't kept alive. */
  private dropMeter(id: string) {
    const m = this.meters.get(id);
    if (!m) return;
    try { m.source.disconnect(); m.analyser.disconnect(); } catch { /* already unplugged */ }
    this.meters.delete(id);
  }

  private watchLevel(id: string, stream: MediaStream) {
    try {
      const Ctx = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!Ctx) return;
      this.audioCtx ??= new Ctx();
      const src = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      this.dropMeter(id);
      this.meters.set(id, { analyser, source: src, data: new Uint8Array(new ArrayBuffer(analyser.fftSize)) });
      if (this.audioCtx.state === "suspended") void this.audioCtx.resume().catch(() => {});
    } catch {
      /* no level meter: the call still works */
    }
  }

  private readMeters() {
    let changed = false;
    for (const [id, m] of this.meters) {
      m.analyser.getByteTimeDomainData(m.data);
      let sum = 0;
      for (const v of m.data) sum += (v - 128) * (v - 128);
      const rms = Math.sqrt(sum / m.data.length) / 128;
      const talking = rms > 0.04;
      if (id === this.me) {
        const s = talking && !this.muted;
        if (s !== this.selfSpeaking) {
          this.selfSpeaking = s;
          changed = true;
        }
      } else {
        const p = this.peers.get(id);
        if (p && p.speaking !== talking) {
          p.speaking = talking;
          changed = true;
        }
      }
    }
    if (changed) this.onChange();
  }
}
