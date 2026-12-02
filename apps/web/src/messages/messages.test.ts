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
