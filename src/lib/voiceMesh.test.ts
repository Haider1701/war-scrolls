import { describe, expect, it } from "vitest";
import { DEFAULT_ICE, iceServersFromEnv } from "./voiceMesh";

describe("voice relay settings", () => {
  it("uses STUN only when no TURN relay is set", () => {
    expect(iceServersFromEnv({})).toEqual(DEFAULT_ICE);
    expect(iceServersFromEnv({ VITE_TURN_URL: "https://not-a-turn" })).toEqual(DEFAULT_ICE);
  });
  it("adds the TURN relay from the build settings", () => {
    const ice = iceServersFromEnv({ VITE_TURN_URL: "turn:relay.example:3478, turns:relay.example:5349", VITE_TURN_USERNAME: "u", VITE_TURN_CREDENTIAL: "p" });
    expect(ice).toHaveLength(DEFAULT_ICE.length + 1);
    expect(ice[ice.length - 1]).toEqual({ urls: ["turn:relay.example:3478", "turns:relay.example:5349"], username: "u", credential: "p" });
  });
});
