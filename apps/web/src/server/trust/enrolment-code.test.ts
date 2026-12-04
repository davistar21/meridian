import { describe, expect, it } from "vitest";
import { hashEnrolmentCode, newEnrolmentCode, normaliseEnrolmentCode } from "./service";

describe("enrolment codes", () => {
  it("are 12 unambiguous characters in three groups", () => {
    for (let i = 0; i < 200; i++) {
      expect(newEnrolmentCode()).toMatch(
        /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/,
      );
    }
    expect(new Set(Array.from({ length: 200 }, newEnrolmentCode)).size).toBe(200);
  });

  it("forgive case, spacing and look-alike letters when typed", async () => {
    expect(normaliseEnrolmentCode(" k7q4-mxd0 1abc ")).toBe("K7Q4MXD01ABC");
    expect(normaliseEnrolmentCode("K7Q4-MXDO-IABC")).toBe("K7Q4MXD01ABC");
    expect(await hashEnrolmentCode("k7q4 mxdo lab c")).toBe(
      await hashEnrolmentCode("K7Q4-MXD0-1ABC"),
    );
  });
});
