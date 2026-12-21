import { describe, expect, it } from "vitest";
import {
  cleanWebhookUrl,
  customMessage,
  discordTime,
  handoutMessage,
  isDiscordEvent,
  oneLine,
  pickedMessage,
  pollMessage,
  recapMessage,
  testMessage,
} from "./discord";

const GOOD = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_-ABCD";

describe("webhook link", () => {
  it("accepts Discord webhook links and strips extras", () => {
    expect(cleanWebhookUrl(`  ${GOOD}?wait=true `)).toBe(GOOD);
    expect(cleanWebhookUrl(GOOD.replace("discord.com", "canary.discord.com"))).not.toBeNull();
  });
  it("refuses anything else", () => {
    expect(cleanWebhookUrl(GOOD.replace("https", "http"))).toBeNull();
    expect(cleanWebhookUrl(GOOD.replace("discord.com", "discord.com.evil.io"))).toBeNull();
    expect(
      cleanWebhookUrl("https://evil.io/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz"),
    ).toBeNull();
    expect(cleanWebhookUrl("")).toBeNull();
  });
});

describe("messages", () => {
  it("shows times in each reader's zone", () => {
    expect(discordTime("2026-12-20T15:00:00Z")).toBe("<t:1797778800:F>");
    expect(discordTime("not a date")).toBe("not a date");
  });
  it("keeps one-line text from pinging everyone", () => {
    expect(oneLine("hi\n@everyone  and @here", 100)).toBe("hi @​everyone and @​here");
  });
  it("lists poll times", () => {
    const m = pollMessage("Crooked Moon", {
      title: "Session 4",
      note: null,
      options: ["2026-12-20T15:00:00Z", "2026-12-21T15:00:00Z"],
    });
    expect(m).toContain("**Crooked Moon**: new date poll, *Session 4*");
    expect(m).toContain("1. <t:1797778800:F>");
    expect(m).toContain("2. <t:1797865200:F>");
  });
  it("announces the picked time", () => {
    expect(pickedMessage("CM", { title: "S4", chosen_at: "2026-12-20T15:00:00Z" })).toBe(
      "🗓️ **CM**: next session is <t:1797778800:F> (<t:1797778800:R>). *S4*",
    );
  });
  it("fits a long recap in one Discord message", () => {
    const m = recapMessage("CM", { content: "x".repeat(5000) });
    expect(m.length).toBeLessThanOrEqual(2000);
    expect(m.endsWith("…")).toBe(true);
  });
  it("sends only a handout's title", () => {
    expect(handoutMessage("CM", { title: "The letter" })).toBe(
      "📨 **CM**: a new handout, *The letter*, is waiting in Ember Chronicle.",
    );
  });
  it("writes test and custom posts", () => {
    expect(testMessage("CM")).toMatch(/connected/);
    expect(customMessage("CM", "See you Friday!")).toBe("📣 **CM**\nSee you Friday!");
    expect(customMessage("CM", "y".repeat(3000)).length).toBeLessThanOrEqual(2000);
  });
  it("knows the events", () => {
    expect(isDiscordEvent("recap")).toBe(true);
    expect(isDiscordEvent("delete")).toBe(false);
  });
});
