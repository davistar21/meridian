import { describe, expect, it } from "vitest";
import { electionWindow, isWithin } from "./window";

const defaults = { opens: "06:00", closes: "23:59", closesDaysAfter: 1, lateSubmissionDays: 7 };

describe("election window", () => {
  it("defaults to 06:00 on the day until 23:59 the next day, Nigeria time", () => {
    const w = electionWindow("2027-01-16", defaults);
    expect(w.start.toISOString()).toBe("2027-01-16T05:00:00.000Z");
    expect(w.end.toISOString()).toBe("2027-01-17T22:59:59.999Z");
    expect(w.submitUntil.toISOString()).toBe("2027-01-24T22:59:59.999Z");
  });

  it("follows the settings", () => {
    const w = electionWindow("2027-01-16", {
      opens: "07:30",
      closes: "20:00",
      closesDaysAfter: 0,
      lateSubmissionDays: 0,
    });
    expect(w.start.toISOString()).toBe("2027-01-16T06:30:00.000Z");
    expect(w.end.toISOString()).toBe("2027-01-16T19:00:59.999Z");
    expect(w.submitUntil).toEqual(w.end);
  });

  it("includes both edges", () => {
    const w = electionWindow("2027-01-16", defaults);
    expect(isWithin(w.start, w.start, w.end)).toBe(true);
    expect(isWithin(w.end, w.start, w.end)).toBe(true);
    expect(isWithin(new Date(w.start.getTime() - 1), w.start, w.end)).toBe(false);
    expect(isWithin(new Date(w.end.getTime() + 1), w.start, w.end)).toBe(false);
  });

  it("refuses a malformed date", () => {
    expect(() => electionWindow("16/01/2027", defaults)).toThrow();
  });
});
