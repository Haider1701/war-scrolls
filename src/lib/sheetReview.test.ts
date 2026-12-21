import { describe, expect, it } from "vitest";
import { buildFixPatch, friendlyReviewError, reviewBadge } from "./sheetReview";

describe("reviewBadge", () => {
  it("shows each state", () => {
    expect(reviewBadge(null).label).toBe("Not reviewed");
    expect(reviewBadge({ status: "approved", changed: false })).toEqual({
      label: "Approved",
      tone: "good",
    });
    expect(reviewBadge({ status: "approved", changed: true }).label).toBe("Changed since approved");
    expect(reviewBadge({ status: "changes", changed: false }).label).toBe("Changes asked");
  });
});

describe("buildFixPatch", () => {
  const before = {
    class_level: "Fighter 1",
    class_level_2: null,
    race: "Human",
    background: "",
    hp_max: 12,
    armor_class: 16,
    speed: 30,
    strength: 15,
    wisdom: 10,
  };

  it("keeps only what changed", () => {
    expect(
      buildFixPatch(before, {
        class_level: "Fighter 1",
        race: "Dwarf",
        hp_max: "12",
        armor_class: "18",
      }),
    ).toEqual({ race: "Dwarf", armor_class: 18 });
  });

  it("clamps and rounds numbers and skips blanks", () => {
    expect(
      buildFixPatch(before, { strength: "40", wisdom: "", speed: "-5", hp_max: "13.6" }),
    ).toEqual({ strength: 30, speed: 0, hp_max: 14 });
  });

  it("lets the DM clear the second class", () => {
    expect(buildFixPatch({ ...before, class_level_2: "Rogue 1" }, { class_level_2: "" })).toEqual({
      class_level_2: "",
    });
  });

  it("ignores text that isn't a number", () => {
    expect(buildFixPatch(before, { armor_class: "abc" })).toEqual({});
  });
});

describe("friendlyReviewError", () => {
  it("explains a missing database change", () => {
    expect(friendlyReviewError("Could not find the function public.dm_review_sheet")).toMatch(
      /switched on/,
    );
  });
  it("explains an unshared sheet", () => {
    expect(friendlyReviewError("This player has not shared their sheet with you")).toMatch(
      /shared/,
    );
  });
});
