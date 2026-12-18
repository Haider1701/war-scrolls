/**
 * iPhone and iPad mute sounds made with the Web Audio API when the ring/silent switch
 * is on silent, so the soundboard looked broken there. Asking the browser for a
 * "playback" audio session (Safari 16.4+) lets table sounds play like music does.
 *
 * A "playback" session ends a microphone, so while a voice call is on it goes back to
 * "auto" (the call's own session already ignores the silent switch), and back to
 * "playback" once the call ends.
 */

type AudioSessionLike = { type: string };

let callsOn = 0;
let wantsPlayback = false;

function session(): AudioSessionLike | null {
  if (typeof navigator === "undefined") return null;
  const s = (navigator as unknown as { audioSession?: AudioSessionLike }).audioSession;
  return s && typeof s.type === "string" ? s : null;
}

function setType(type: string) {
  const s = session();
  if (!s) return;
  try {
    s.type = type;
  } catch {
    /* older browsers: keep the default */
  }
}

/** Call when table sounds start on this device. */
export function preferPlaybackSession() {
  wantsPlayback = true;
  const s = session();
  if (s && callsOn === 0 && s.type === "auto") setType("playback");
}

/** Call before a voice call turns the microphone on, and with false when it ends. */
export function voiceCallActive(on: boolean) {
  callsOn = Math.max(0, callsOn + (on ? 1 : -1));
  const s = session();
  if (!s) return;
  if (callsOn > 0 && s.type === "playback") setType("auto");
  else if (callsOn === 0 && wantsPlayback && s.type === "auto") setType("playback");
}

/** A new AudioContext (null when the browser has none), set up to play past the silent switch. */
export function newAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  preferPlaybackSession();
  return new AC();
}

/** For tests. */
export function resetAudioSessionForTests() {
  callsOn = 0;
  wantsPlayback = false;
}
