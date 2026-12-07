import { describe, expect, it } from "vitest";
import { fill, formatDistance, formatTime, needsReview } from "./format";

describe("incident formatting", () => {
  it("needs review without a review, or with new reports since", () => {
    expect(needsReview({ latestReview: null })).toBe(true);
    const review = {
      at: "2026-12-05T08:00:00.000Z",
      byUserId: "u",
      credible: true,
      correctedType: null,
      outcome: "record" as const,
      escalatedTo: null,
      comment: null,
    };
    expect(needsReview({ latestReview: review, reportsSinceReview: 0 })).toBe(false);
    expect(needsReview({ latestReview: review, reportsSinceReview: 2 })).toBe(true);
  });

  it("fills message slots", () => {
    expect(fill("{n} new since review", { n: 3 })).toBe("3 new since review");
  });

  it("shows Lagos time and readable distances", () => {
    expect(formatTime("2026-12-05T08:30:00.000Z")).toBe("09:30");
    expect(formatDistance(40.4)).toBe("40 m");
    expect(formatDistance(3100)).toBe("3.1 km");
  });
});
