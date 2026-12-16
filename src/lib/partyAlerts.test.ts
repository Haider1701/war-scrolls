import { describe, expect, it } from "vitest";
import { partyAlerts, type AlertRow } from "./partyAlerts";

const row = (o: Partial<AlertRow> = {}): AlertRow => ({
  membership_id: "m1",
  player_user_id: "u1",
  name: "Bram",
  hp_current: 10,
  death_save_successes: 0,
  death_save_failures: 0,
  ...o,
});

describe("party alerts", () => {
  it("says nothing on first load", () => {
    expect(partyAlerts(null, [row({ hp_current: 0 })])).toEqual([]);
  });
  it("warns when someone drops to 0 and when they get up", () => {
    expect(partyAlerts([row()], [row({ hp_current: 0 })])[0].text).toContain("Bram is down");
    expect(partyAlerts([row({ hp_current: 0 })], [row({ hp_current: 3 })])[0].tone).toBe("good");
  });
  it("reports failed saves, stable and death", () => {
    const down = row({ hp_current: 0, death_save_failures: 1 });
    expect(partyAlerts([down], [{ ...down, death_save_failures: 2 }])[0].text).toContain("2/3");
    expect(
      partyAlerts([{ ...down, death_save_failures: 2 }], [{ ...down, death_save_failures: 3 }])[0]
        .text,
    ).toContain("third death save");
    expect(
      partyAlerts([{ ...down, death_save_successes: 2 }], [{ ...down, death_save_successes: 3 }])[0]
        .text,
    ).toContain("stable");
  });
  it("skips your own character and unchanged rows", () => {
    expect(partyAlerts([row()], [row({ hp_current: 0 })], "u1")).toEqual([]);
    expect(partyAlerts([row()], [row({ hp_current: 4 })])).toEqual([]);
  });
});
