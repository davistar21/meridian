import { describe, expect, it } from "vitest";
import { generateStaffCredentials } from "./credentials";
import { base32Decode } from "./totp";

describe("generateStaffCredentials", () => {
  it("generates a strong password, a 20-byte TOTP secret and an otpauth URL", () => {
    const credentials = generateStaffCredentials("new.staff@demo.meridian");
    expect(credentials.password.length).toBeGreaterThanOrEqual(16);
    expect(credentials.totpSecret).toMatch(/^[A-Z2-7]+$/);
    expect(base32Decode(credentials.totpSecret)).toHaveLength(20);
    expect(credentials.otpauthUrl.startsWith("otpauth://totp/")).toBe(true);
    expect(credentials.otpauthUrl).toContain(`secret=${credentials.totpSecret}`);
    expect(credentials.otpauthUrl).toContain("issuer=Meridian");
  });

  it("does not repeat itself", () => {
    const first = generateStaffCredentials("a@demo.meridian");
    const second = generateStaffCredentials("a@demo.meridian");
    expect(first.password).not.toBe(second.password);
    expect(first.totpSecret).not.toBe(second.totpSecret);
  });
});
