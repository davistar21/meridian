import { describe, expect, it } from "vitest";
import { getMessages, LOCALES } from "./index";

describe("messages", () => {
  it("every language returns a complete set, falling back to English", () => {
    for (const locale of LOCALES) {
      const m = getMessages(locale);
      expect(m.capture.sendReport.length).toBeGreaterThan(0);
      expect(m.enrol.privacy.length).toBeGreaterThan(0);
    }
  });

  it("the observer app's visible name stays neutral", () => {
    expect(getMessages("en").capture.appName).toBe("Notes");
  });
});

describe("Pidgin", () => {
  it("replaces lists whole and keeps the neutral app name", () => {
    const m = getMessages("pcm");
    expect(Array.isArray(m.capture.welcome.points)).toBe(true);
    expect(m.capture.welcome.points).toHaveLength(3);
    expect(m.capture.appName).toBe("Notes");
    expect(m.capture.describe.title).toBe("Wetin happen?");
  });

  it("uses the same placeholders as English", () => {
    const en = getMessages("en").capture.home;
    const pcm = getMessages("pcm").capture.home;
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
    expect(holes(pcm.waiting)).toEqual(holes(en.waiting));
    expect(holes(pcm.report)).toEqual(holes(en.report));
  });
});
