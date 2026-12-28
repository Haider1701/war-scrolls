import { describe, expect, it } from "vitest";
import { buildNpcMessages, cleanLine, cleanReply, groupThreads, npcChatError, npcSystemPrompt, type NpcBrief } from "./livingNpcs";

const brief: NpcBrief = {
  message_id: "m1",
  message: "Where does the north road go?",
  npc: { name: "Old Bram", role: "the miller", public_bio: "Runs the mill.", personality: "Grumpy but kind", voice: "Short sentences", knows: "The north road floods in spring." },
  speaker_name: "Aria",
  journal: ["The party saved the mill.", "  "],
  history: [
    { speaker: "player", body: "Hello Bram" },
    { speaker: "npc", body: "Hmph. Hello." },
    { speaker: "dm", body: "Bram winks." },
  ],
  used: 3,
  limit: 30,
};

describe("living NPCs", () => {
  it("tells the AI who it is and what it may share, never more", () => {
    const p = npcSystemPrompt(brief);
    expect(p).toContain("You are Old Bram, the miller");
    expect(p).toContain("talking with Aria");
    expect(p).toContain("The north road floods in spring.");
    expect(p).toContain("- The party saved the mill.");
    expect(p).toContain("at most 80 words");
  });
  it("ignores a secrets field even if one is passed by mistake", () => {
    const leaky = { ...brief, npc: { ...brief.npc, secrets: "HE-IS-THE-CULT-LEADER" } } as NpcBrief;
    expect(npcSystemPrompt(leaky)).not.toContain("HE-IS-THE-CULT-LEADER");
    expect(JSON.stringify(buildNpcMessages(leaky))).not.toContain("HE-IS-THE-CULT-LEADER");
  });
  it("leaves out empty parts of the brief", () => {
    const p = npcSystemPrompt({ ...brief, npc: { ...brief.npc, role: "", knows: "", voice: "" }, journal: [] });
    expect(p).toContain("You are Old Bram, a character");
    expect(p).not.toContain("How you speak");
    expect(p).not.toContain("willing to share");
    expect(p).not.toContain("Recent events");
  });
  it("puts the conversation in order, DM lines as the NPC's", () => {
    const msgs = buildNpcMessages(brief);
    expect(msgs.map((m) => m.role)).toEqual(["system", "user", "assistant", "assistant", "user"]);
    expect(msgs[msgs.length - 1].content).toBe("Where does the north road go?");
  });
  it("keeps only the last ten lines", () => {
    const history = Array.from({ length: 14 }, (_, i) => ({ speaker: "player" as const, body: `line ${i}` }));
    const msgs = buildNpcMessages({ ...brief, history });
    expect(msgs).toHaveLength(12);
    expect(msgs[1].content).toBe("line 4");
  });
  it("cleans what players type", () => {
    expect(cleanLine("  hi \n there  ")).toBe("hi there");
    expect(cleanLine(42)).toBe("");
    expect(cleanLine("x".repeat(600))).toHaveLength(500);
  });
  it("tidies the AI's reply", () => {
    expect(cleanReply("Old Bram: Hmph. North.", "Old Bram")).toBe("Hmph. North.");
    expect(cleanReply("**old bram**: Go away.", "Old Bram")).toBe("Go away.");
    expect(cleanReply("\"Hmph.\"", "Old Bram")).toBe("Hmph.");
    expect(cleanReply("   ", "Old Bram")).toBe("");
    expect(cleanReply(null, "Old Bram")).toBe("");
    const long = "Words go on. ".repeat(200);
    const out = cleanReply(long, "Old Bram", 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.endsWith(".")).toBe(true);
  });
  it("turns database codes into plain words", () => {
    expect(npcChatError("npc_user_limit").status).toBe(429);
    expect(npcChatError("npc_closed").error).toContain("DM can open");
    expect(npcChatError("npc_missing").status).toBe(404);
    expect(npcChatError("something else").status).toBe(503);
    expect(npcChatError(undefined).status).toBe(503);
  });
  it("groups conversations, newest first", () => {
    const rows = [
      { npc_id: "n1", player_user_id: "p1", created_at: "2026-01-01" },
      { npc_id: "n1", player_user_id: "p2", created_at: "2026-01-03" },
      { npc_id: "n1", player_user_id: "p1", created_at: "2026-01-02" },
    ];
    const g = groupThreads(rows);
    expect(g.map((t) => t.key.playerId)).toEqual(["p2", "p1"]);
    expect(g[1].lines.map((l) => l.created_at)).toEqual(["2026-01-01", "2026-01-02"]);
  });
});
