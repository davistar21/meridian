import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, totpCode, verifyTotp } from "./totp";

/** RFC 6238 test secret: the ASCII bytes of "12345678901234567890". */
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("base32Decode", () => {
  it("decodes the RFC 4648 example", () => {
    expect(base32Decode("JBSWY3DPEHPK3PXP").toString("hex")).toBe("48656c6c6f21deadbeef");
  });

  it("ignores whitespace and padding", () => {
    expect(base32Decode("jbsw y3dp ehpk 3pxp====").toString("hex")).toBe("48656c6c6f21deadbeef");
  });

  it("rejects characters outside the alphabet", () => {
    expect(() => base32Decode("JBSWY3DP!")).toThrow("Invalid base32 secret");
  });

  it("round-trips through base32Encode", () => {
    const bytes = Buffer.from("48656c6c6f21deadbeef", "hex");
    expect(base32Encode(bytes)).toBe("JBSWY3DPEHPK3PXP");
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
  });
});

describe("totpCode", () => {
  it.each([
    [59, "94287082"],
    [1_111_111_109, "07081804"],
    [1_111_111_111, "14050471"],
    [1_234_567_890, "89005924"],
    [2_000_000_000, "69279037"],
    [20_000_000_000, "65353130"],
  ])("matches RFC 6238 at T=%i", (seconds, expected) => {
    expect(totpCode(RFC_SECRET, seconds * 1000, 30, 8)).toBe(expected);
  });

  it("produces six digits by default", () => {
    expect(totpCode(RFC_SECRET, 59_000)).toMatch(/^\d{6}$/);
  });
});

describe("verifyTotp", () => {
  const now = 1_700_000_000_000;

  it("accepts the current code", () => {
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now), now)).toBe(true);
  });

  it("accepts one step either side for clock drift", () => {
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now - 30_000), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now + 30_000), now)).toBe(true);
  });

  it("rejects a code two steps away", () => {
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, now - 90_000), now)).toBe(false);
  });

  it("rejects malformed input instead of throwing", () => {
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBe(false);
    expect(verifyTotp("not base32!", "123456", now)).toBe(false);
  });
});
