import { describe, expect, it } from "vitest";
import { cleanPartyLabel, minimapView, movedAgo, partySpot } from "./partyMap";

describe("partySpot", () => {
  it("is null with no map or no marker", () => {
    expect(partySpot(null)).toBeNull();
    expect(
      partySpot({ party_x: null, party_y: null, party_label: "", party_moved_at: null }),
    ).toBeNull();
    expect(partySpot({ party_x: 10, party_y: null })).toBeNull();
  });
  it("reads and clamps the spot", () => {
    expect(
      partySpot({ party_x: 120, party_y: -5, party_label: "  Waterdeep ", party_moved_at: null }),
    ).toEqual({ x: 100, y: 0, label: "Waterdeep", movedAt: null });
  });
});

describe("cleanPartyLabel", () => {
  it("trims, squashes spaces and stops at 80", () => {
    expect(cleanPartyLabel("  Near   the  coast ")).toBe("Near the coast");
    expect(cleanPartyLabel("x".repeat(200))).toHaveLength(80);
  });
});

describe("minimapView", () => {
  const box = { boxW: 200, boxH: 150 };
  it("fits the whole map in world view", () => {
    const v = minimapView({
      ...box,
      imageW: 2000,
      imageH: 1000,
      spot: { x: 50, y: 50 },
      zoom: "world",
    });
    expect(v.imgW).toBe(200);
    expect(v.imgH).toBe(100);
    expect(v.left).toBe(0);
    expect(v.top).toBe(25);
    expect(v.markerX).toBe(100);
    expect(v.markerY).toBe(75);
  });
  it("zooms in and centres on the party in region view", () => {
    const v = minimapView({
      ...box,
      imageW: 2000,
      imageH: 1000,
      spot: { x: 50, y: 50 },
      zoom: "region",
    });
    expect(v.imgW).toBeGreaterThan(200 * 2);
    expect(v.markerX).toBeCloseTo(100);
    expect(v.markerY).toBeCloseTo(75);
  });
  it("never shows past the map's edge", () => {
    const v = minimapView({
      ...box,
      imageW: 2000,
      imageH: 1000,
      spot: { x: 0, y: 100 },
      zoom: "region",
    });
    expect(v.left).toBe(0);
    expect(v.top).toBeCloseTo(150 - v.imgH);
    expect(v.markerX).toBeCloseTo(0);
    expect(v.markerY).toBeCloseTo(150);
  });
  it("shows the whole map when there's no marker", () => {
    const v = minimapView({ ...box, imageW: 0, imageH: 0, spot: null, zoom: "region" });
    expect(v.imgW).toBeLessThanOrEqual(200);
    expect(v.imgH).toBeLessThanOrEqual(150);
    expect(v.markerX).toBeNull();
  });
});

describe("movedAgo", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  it("reads like a person", () => {
    expect(movedAgo(null, now)).toBe("");
    expect(movedAgo("2026-12-16T11:59:50Z", now)).toBe("just now");
    expect(movedAgo("2026-12-16T11:55:00Z", now)).toBe("5 min ago");
    expect(movedAgo("2026-12-16T09:00:00Z", now)).toBe("3 h ago");
    expect(movedAgo("2026-12-13T12:00:00Z", now)).toBe("3 days ago");
  });
});
